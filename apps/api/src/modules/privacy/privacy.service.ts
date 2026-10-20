import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { toDayNumber } from '@chimi/shared';
import { fromDbDate, toDbDate } from '../../common/dates.js';
import { Errors } from '../../common/errors/errors.js';
import type { EnvironmentVariables } from '../../config/env.js';
import type { BookingStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Db } from '../../prisma/prisma.types.js';
import { AuditService } from '../audit/audit.service.js';
import { SettingsService } from '../settings/settings.service.js';

/** Seules les demandes clôturées peuvent être anonymisées. */
const CLOSED: BookingStatus[] = ['REFUSED', 'CANCELLED', 'COMPLETED'];
const DAY_MS = 86_400_000;

export const ANONYMIZED_NAME = 'Client anonymisé';

/** Date limite : on conserve les demandes dont l'événement est plus récent que « aujourd'hui − N mois ». */
export function retentionCutoff(today: string, months: number): string {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

interface Actor {
  adminId: string | null;
  ipAddress?: string | null;
}

/**
 * Protection des renseignements personnels (Loi 25, Québec).
 *
 * - Les demandes clôturées depuis plus longtemps que la durée de conservation (paramètre
 *   « dataRetentionMonths ») perdent leurs renseignements personnels : lieu précis, messages,
 *   notes ; leurs courriels sont supprimés.
 * - Un client dont toutes les demandes sont anonymisées est anonymisé à son tour.
 * - Les FACTURES émises sont conservées telles quelles : la loi fiscale impose de les garder
 *   (6 ans au Québec). Elles restent la seule trace nominative.
 * - Un client peut aussi être anonymisé sur demande (droit à l'effacement), s'il n'a plus
 *   de demande en cours.
 */
@Injectable()
export class PrivacyService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Confidentialité');
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    if (this.config.get('PRIVACY_AUTO_ANONYMIZE', { infer: true }) === 'false') return;
    // Une fois par jour (et une première fois une minute après le démarrage).
    const run = () =>
      void this.anonymizeExpired({ adminId: null }).catch((error: unknown) =>
        this.logger.error('Échec de l’anonymisation automatique', error as Error),
      );
    setTimeout(run, 60_000).unref();
    this.timer = setInterval(run, DAY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async cutoff(): Promise<{ months: number; cutoffDate: string }> {
    const settings = await this.settings.get();
    const today = await this.settings.today();
    return {
      months: settings.dataRetentionMonths,
      cutoffDate: retentionCutoff(today, settings.dataRetentionMonths),
    };
  }

  private eligibleWhere(cutoffDate: string) {
    return {
      status: { in: CLOSED },
      anonymizedAt: null,
      eventEndDate: { lt: toDbDate(cutoffDate) },
    };
  }

  /** Ce que ferait l'anonymisation maintenant (affiché avant de lancer). */
  async preview() {
    const { months, cutoffDate } = await this.cutoff();
    const [requests, alreadyAnonymized, customersAnonymized] = await Promise.all([
      this.prisma.bookingRequest.count({ where: this.eligibleWhere(cutoffDate) }),
      this.prisma.bookingRequest.count({ where: { anonymizedAt: { not: null } } }),
      this.prisma.customer.count({ where: { anonymizedAt: { not: null } } }),
    ]);
    return {
      retentionMonths: months,
      cutoffDate,
      eligibleRequests: requests,
      alreadyAnonymizedRequests: alreadyAnonymized,
      anonymizedCustomers: customersAnonymized,
      automatic: this.config.get('PRIVACY_AUTO_ANONYMIZE', { infer: true }) !== 'false',
    };
  }

  /** Anonymise toutes les demandes dont la durée de conservation est dépassée. */
  async anonymizeExpired(actor: Actor) {
    const { cutoffDate } = await this.cutoff();
    const requests = await this.prisma.bookingRequest.findMany({
      where: this.eligibleWhere(cutoffDate),
      select: { id: true, customerId: true },
      take: 1000,
    });
    if (requests.length === 0) return { anonymizedRequests: 0, anonymizedCustomers: 0, cutoffDate };

    const result = await this.prisma.$transaction(
      async (tx) => {
        await this.scrubRequests(
          tx,
          requests.map((r) => r.id),
        );
        const customers = await this.anonymizeCustomersIfDone(tx, [
          ...new Set(requests.map((r) => r.customerId)),
        ]);
        await this.audit.log(
          {
            adminId: actor.adminId,
            action: 'privacy.anonymize_expired',
            entityType: 'BookingRequest',
            details: {
              anonymizedRequests: requests.length,
              anonymizedCustomers: customers,
              cutoffDate,
            },
            ipAddress: actor.ipAddress,
          },
          tx,
        );
        return { anonymizedRequests: requests.length, anonymizedCustomers: customers, cutoffDate };
      },
      { timeout: 60_000 },
    );
    this.logger.log(
      `Anonymisation : ${result.anonymizedRequests} demande(s), ${result.anonymizedCustomers} client(s).`,
    );
    return result;
  }

  /** Droit à l'effacement : anonymise un client et toutes ses demandes clôturées. */
  async anonymizeCustomer(customerId: string, actor: Actor) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: { bookingRequests: { select: { id: true, status: true, eventEndDate: true } } },
    });
    if (!customer) throw Errors.notFound('Ce client');
    if (customer.anonymizedAt)
      throw Errors.conflict('ALREADY_ANONYMIZED', 'Ce client est déjà anonymisé.');

    const today = await this.settings.today();
    const active = customer.bookingRequests.filter(
      (r) =>
        !CLOSED.includes(r.status) ||
        (r.status === 'COMPLETED' && toDayNumber(fromDbDate(r.eventEndDate)) > toDayNumber(today)),
    );
    if (active.length > 0) {
      throw Errors.conflict(
        'CUSTOMER_HAS_ACTIVE_REQUESTS',
        `Ce client a encore ${active.length} demande${active.length > 1 ? 's' : ''} en cours. Refusez-les, annulez-les ou attendez la fin de l’événement avant d’effacer ses données.`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await this.scrubRequests(
        tx,
        customer.bookingRequests.map((r) => r.id),
      );
      await this.scrubCustomer(tx, customerId);
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'privacy.anonymize_customer',
          entityType: 'Customer',
          entityId: customerId,
          details: { requests: customer.bookingRequests.length },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
    });
    return { anonymizedRequests: customer.bookingRequests.length };
  }

  private async scrubRequests(tx: Db, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const now = new Date();
    await tx.bookingRequest.updateMany({
      where: { id: { in: ids } },
      data: {
        venueName: null,
        venueAddress: null,
        customerMessage: null,
        internalNotes: null,
        anonymizedAt: now,
      },
    });
    await tx.bookingItem.updateMany({
      where: { bookingRequestId: { in: ids } },
      data: { notes: null },
    });
    await tx.contactLog.updateMany({
      where: { bookingRequestId: { in: ids } },
      data: { note: null },
    });
    await tx.statusChange.updateMany({
      where: { bookingRequestId: { in: ids } },
      data: { note: null },
    });
    // Les courriels contiennent noms et adresses : ils sont supprimés.
    await tx.notificationOutbox.deleteMany({ where: { bookingRequestId: { in: ids } } });
  }

  private async anonymizeCustomersIfDone(tx: Db, customerIds: string[]): Promise<number> {
    let count = 0;
    for (const customerId of customerIds) {
      const remaining = await tx.bookingRequest.count({
        where: { customerId, anonymizedAt: null },
      });
      const customer = await tx.customer.findUnique({
        where: { id: customerId },
        select: { anonymizedAt: true },
      });
      if (remaining === 0 && !customer?.anonymizedAt) {
        await this.scrubCustomer(tx, customerId);
        count += 1;
      }
    }
    return count;
  }

  private async scrubCustomer(tx: Db, customerId: string): Promise<void> {
    await tx.customer.update({
      where: { id: customerId },
      data: {
        fullName: ANONYMIZED_NAME,
        email: null,
        emailNormalized: null,
        phone: null,
        phoneNormalized: null,
        organization: null,
        internalNotes: null,
        anonymizedAt: new Date(),
      },
    });
  }
}
