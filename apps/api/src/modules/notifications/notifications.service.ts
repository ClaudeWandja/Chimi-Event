import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Errors } from '../../common/errors/errors.js';
import { type PaginationQueryDto, skipTake, toPage } from '../../common/pagination.js';
import type { EnvironmentVariables } from '../../config/env.js';
import type { NotificationOutbox, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Db } from '../../prisma/prisma.types.js';
import { MAIL_TRANSPORT, type MailTransport, type OutgoingMail } from './mail-transport.js';
import type { RenderedMail } from './templates.js';

/** Au-delà, l'envoi est abandonné et signalé dans l'administration. */
export const MAX_ATTEMPTS = 8;
const WORKER_INTERVAL_MS = 15_000;
/** Délai de réservation d'un message en cours d'envoi (évite un double envoi). */
const LEASE_MS = 5 * 60_000;

export type AttachmentProvider = (
  id: string,
) => Promise<{ filename: string; content: Buffer; contentType: string }>;

export interface EnqueueInput {
  type: string;
  recipient: string;
  mail: RenderedMail;
  bookingRequestId?: string | null;
  attachments?: Record<string, string>;
}

/** Délai avant nouvelle tentative : 1, 2, 4, 8… minutes (plafonné à 2 h). */
export function retryDelayMs(attempts: number): number {
  return Math.min(2 ** Math.max(0, attempts - 1) * 60_000, 2 * 60 * 60_000);
}

@Injectable()
export class NotificationsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Notifications');
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private readonly attachmentProviders = new Map<string, AttachmentProvider>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport,
  ) {}

  onApplicationBootstrap(): void {
    const disabled =
      this.config.get('NOTIFICATIONS_WORKER', { infer: true }) === 'false' ||
      this.config.get('NODE_ENV', { infer: true }) === 'test';
    if (disabled) return;
    this.timer = setInterval(() => void this.processDue(), WORKER_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Pièces jointes générées au moment de l'envoi (ex. PDF du devis). */
  registerAttachmentProvider(kind: string, provider: AttachmentProvider): void {
    this.attachmentProviders.set(kind, provider);
  }

  /**
   * Met un courriel en file d'attente. À appeler DANS la transaction de l'action métier :
   * le message n'existe que si l'action a réussi, et son envoi ne peut pas la faire échouer.
   */
  async enqueue(db: Db, input: EnqueueInput): Promise<void> {
    await db.notificationOutbox.create({
      data: {
        type: input.type,
        recipient: input.recipient,
        subject: input.mail.subject,
        textBody: input.mail.text,
        htmlBody: input.mail.html,
        bookingRequestId: input.bookingRequestId ?? null,
        attachments: input.attachments ?? undefined,
      },
    });
  }

  /** Envoie les messages en attente. Sûr en cas d'instances multiples (SKIP LOCKED). */
  async processDue(limit = 20): Promise<{ sent: number; failed: number }> {
    if (this.running) return { sent: 0, failed: 0 };
    this.running = true;
    try {
      const claimed = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "NotificationOutbox"
          WHERE "status" = 'PENDING' AND "nextAttemptAt" <= NOW()
          ORDER BY "createdAt"
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED`;
        if (rows.length === 0) return [];
        const ids = rows.map((row) => row.id);
        await tx.notificationOutbox.updateMany({
          where: { id: { in: ids } },
          data: { attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + LEASE_MS) },
        });
        return tx.notificationOutbox.findMany({ where: { id: { in: ids } } });
      });

      let sent = 0;
      let failed = 0;
      for (const message of claimed) {
        if (await this.deliver(message)) sent += 1;
        else failed += 1;
      }
      return { sent, failed };
    } catch (error) {
      this.logger.error('Échec du traitement de la file des courriels', error as Error);
      return { sent: 0, failed: 0 };
    } finally {
      this.running = false;
    }
  }

  private async deliver(message: NotificationOutbox): Promise<boolean> {
    try {
      const mail: OutgoingMail = {
        to: message.recipient,
        subject: message.subject,
        text: message.textBody,
        html: message.htmlBody,
        attachments: await this.resolveAttachments(message.attachments),
      };
      await this.transport.send(mail);
      await this.prisma.notificationOutbox.update({
        where: { id: message.id },
        data: { status: 'SENT', sentAt: new Date(), lastError: null },
      });
      return true;
    } catch (error) {
      const giveUp = message.attempts >= MAX_ATTEMPTS;
      const reason = error instanceof Error ? error.message : String(error);
      await this.prisma.notificationOutbox.update({
        where: { id: message.id },
        data: {
          status: giveUp ? 'FAILED' : 'PENDING',
          lastError: reason.slice(0, 500),
          nextAttemptAt: new Date(Date.now() + retryDelayMs(message.attempts)),
        },
      });
      this.logger.warn(
        `Courriel ${message.id} (${message.type}) non envoyé, tentative ${message.attempts} : ${reason}`,
      );
      return false;
    }
  }

  private async resolveAttachments(value: Prisma.JsonValue | null) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const attachments = [];
    for (const [kind, id] of Object.entries(value)) {
      const provider = this.attachmentProviders.get(kind);
      if (!provider || typeof id !== 'string') {
        throw new Error(`Pièce jointe impossible à générer (${kind}).`);
      }
      attachments.push(await provider(id));
    }
    return attachments;
  }

  // ───────────── Administration ─────────────

  async list(query: PaginationQueryDto & { status?: 'PENDING' | 'SENT' | 'FAILED' }) {
    const where: Prisma.NotificationOutboxWhereInput = query.status ? { status: query.status } : {};
    const [rows, total] = await Promise.all([
      this.prisma.notificationOutbox.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: { bookingRequest: { select: { reference: true } } },
        ...skipTake(query),
      }),
      this.prisma.notificationOutbox.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        type: row.type,
        recipient: row.recipient,
        subject: row.subject,
        status: row.status,
        attempts: row.attempts,
        lastError: row.lastError,
        sentAt: row.sentAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        bookingReference: row.bookingRequest?.reference ?? null,
      })),
      total,
      query,
    );
  }

  /** Relance manuelle d'un envoi échoué. */
  async retry(id: string): Promise<void> {
    const message = await this.prisma.notificationOutbox.findUnique({ where: { id } });
    if (!message) throw Errors.notFound('Ce courriel');
    if (message.status === 'SENT') {
      throw Errors.conflict('ALREADY_SENT', 'Ce courriel a déjà été envoyé.');
    }
    await this.prisma.notificationOutbox.update({
      where: { id },
      data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date() },
    });
  }
}
