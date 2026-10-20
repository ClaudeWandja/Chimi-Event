import { Injectable, type OnModuleInit } from '@nestjs/common';
import { addDays, formatPhone, QUOTE_STATUS_LABELS, todayInTimeZone } from '@chimi/shared';
import { fromDbDate, toDbDate } from '../../common/dates.js';
import { Errors } from '../../common/errors/errors.js';
import { type PaginationQueryDto, skipTake, toPage } from '../../common/pagination.js';
import type { Prisma, QuoteStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { quoteSentMail } from '../notifications/templates.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  computeDocumentTotals,
  type DocumentLine,
  lineRows,
  lineWarnings,
  linesFromBookingItems,
  readTaxLines,
} from './document-lines.js';
import type { UpdateQuoteDto } from './documents.dto.js';
import { NumberingService } from './numbering.service.js';
import { PdfService } from './pdf.service.js';

interface Actor {
  adminId: string;
  ipAddress?: string | null;
}

const quoteInclude = {
  lines: { orderBy: { sortOrder: 'asc' } },
  bookingRequest: { include: { customer: true } },
} satisfies Prisma.QuoteInclude;

type QuoteWithRelations = Prisma.QuoteGetPayload<{ include: typeof quoteInclude }>;

@Injectable()
export class QuotesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly pdf: PdfService,
  ) {}

  onModuleInit(): void {
    // Le PDF joint au courriel est généré au moment de l'envoi.
    this.notifications.registerAttachmentProvider('quotePdf', async (id) => ({
      filename: `${(await this.prisma.quote.findUniqueOrThrow({ where: { id } })).number}.pdf`,
      content: await this.renderPdf(id),
      contentType: 'application/pdf',
    }));
  }

  /** Crée un devis brouillon prérempli avec les prestations de la demande. */
  async createFromRequest(bookingRequestId: string, actor: Actor) {
    const request = await this.prisma.bookingRequest.findUnique({
      where: { id: bookingRequestId },
      include: { items: true },
    });
    if (!request) throw Errors.notFound('Cette demande');
    if (request.status === 'REFUSED' || request.status === 'CANCELLED') {
      throw Errors.conflict(
        'REQUEST_CLOSED',
        'On ne peut pas préparer de devis pour une demande refusée ou annulée.',
      );
    }
    const id = await this.prisma.$transaction(async (tx) => {
      const settings = await this.settings.get(tx);
      const today = await this.settings.today(tx);
      const taxes = await this.settings.getActiveTaxes(tx);
      const lines = linesFromBookingItems(request.items);
      const { totals, taxLines } = computeDocumentTotals(lines, 'NONE', 0, taxes);
      const quote = await tx.quote.create({
        data: {
          number: await this.numbering.next(tx, 'QUOTE', Number(today.slice(0, 4))),
          bookingRequestId,
          validUntil: toDbDate(addDays(today, settings.quoteValidityDays)),
          currency: request.currency,
          taxLines,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          terms: settings.quoteTerms,
          createdById: actor.adminId,
          lines: { create: lineRows(lines, totals.lineTotals) },
        },
      });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'quote.create',
          entityType: 'Quote',
          entityId: quote.id,
          details: { number: quote.number, reference: request.reference },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return quote.id;
    });
    return this.get(id);
  }

  async list(query: PaginationQueryDto & { status?: QuoteStatus; bookingRequestId?: string }) {
    const where: Prisma.QuoteWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.bookingRequestId ? { bookingRequestId: query.bookingRequestId } : {}),
    };
    const today = await this.settings.today();
    const [rows, total] = await Promise.all([
      this.prisma.quote.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          bookingRequest: { select: { reference: true, customer: { select: { fullName: true } } } },
        },
        ...skipTake(query),
      }),
      this.prisma.quote.count({ where }),
    ]);
    return toPage(
      rows.map((quote) => ({
        id: quote.id,
        number: quote.number,
        status: quote.status,
        statusLabel: QUOTE_STATUS_LABELS[quote.status],
        isExpired: this.isExpired(quote, today),
        total: quote.total,
        currency: quote.currency,
        validUntil: fromDbDate(quote.validUntil),
        reference: quote.bookingRequest.reference,
        customerName: quote.bookingRequest.customer.fullName,
        createdAt: quote.createdAt.toISOString(),
      })),
      total,
      query,
    );
  }

  async get(id: string) {
    const quote = await this.findOrThrow(id);
    return this.toView(quote, await this.settings.today());
  }

  async update(id: string, dto: UpdateQuoteDto, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const quote = await tx.quote.findUnique({
        where: { id },
        include: { lines: { orderBy: { sortOrder: 'asc' } } },
      });
      if (!quote) throw Errors.notFound('Ce devis');
      if (quote.status !== 'DRAFT') {
        throw Errors.conflict(
          'QUOTE_LOCKED',
          'Ce devis a déjà été envoyé au client et ne peut plus être modifié. Créez une copie pour proposer une nouvelle version.',
        );
      }
      const lines: DocumentLine[] = dto.lines ?? quote.lines;
      const discountType = dto.discountType ?? quote.discountType;
      const discountValue =
        discountType === 'NONE' ? 0 : (dto.discountValue ?? quote.discountValue);
      // Un brouillon suit les taxes actuellement en vigueur.
      const taxes = await this.settings.getActiveTaxes(tx);
      const { totals, taxLines } = computeDocumentTotals(lines, discountType, discountValue, taxes);
      if (dto.lines) await tx.quoteLine.deleteMany({ where: { quoteId: id } });
      await tx.quote.update({
        where: { id },
        data: {
          discountType,
          discountValue,
          taxLines,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          ...(dto.validUntil ? { validUntil: toDbDate(dto.validUntil) } : {}),
          ...(dto.terms !== undefined ? { terms: dto.terms } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(dto.lines ? { lines: { create: lineRows(lines, totals.lineTotals) } } : {}),
        },
      });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'quote.update',
          entityType: 'Quote',
          entityId: id,
          details: { number: quote.number, fields: Object.keys(dto), total: totals.total },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Envoie le devis au client par courriel, PDF joint. Il n'est ensuite plus modifiable. */
  async send(id: string, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const quote = await tx.quote.findUnique({ where: { id }, include: quoteInclude });
      if (!quote) throw Errors.notFound('Ce devis');
      if (quote.status !== 'DRAFT' && quote.status !== 'SENT') {
        throw Errors.conflict(
          'QUOTE_CLOSED',
          `Ce devis est « ${QUOTE_STATUS_LABELS[quote.status]} » : il ne peut plus être envoyé.`,
        );
      }
      const email = quote.bookingRequest.customer.email;
      if (!email)
        throw Errors.badRequest(
          'NO_EMAIL',
          'Ce client n’a pas d’adresse e-mail : remettez-lui le devis en PDF.',
        );
      if (quote.total <= 0)
        throw Errors.badRequest(
          'EMPTY_QUOTE',
          'Le total du devis est de 0 $ : complétez les prix avant de l’envoyer.',
        );
      const today = await this.settings.today(tx);
      if (this.isExpired(quote, today)) {
        throw Errors.conflict(
          'QUOTE_EXPIRED',
          'Ce devis a expiré : créez une copie avec une nouvelle date de validité.',
        );
      }
      const settings = await this.settings.get(tx);
      await tx.quote.update({ where: { id }, data: { status: 'SENT', sentAt: new Date() } });
      await this.notifications.enqueue(tx, {
        type: 'QUOTE_SENT',
        recipient: email,
        mail: quoteSentMail(
          { name: settings.businessName, phone: settings.phone, email: settings.email },
          {
            customerName: quote.bookingRequest.customer.fullName,
            reference: quote.bookingRequest.reference,
            quoteNumber: quote.number,
            total: quote.total,
            currency: quote.currency,
            validUntil: fromDbDate(quote.validUntil),
          },
        ),
        bookingRequestId: quote.bookingRequestId,
        attachments: { quotePdf: quote.id },
      });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'quote.send',
          entityType: 'Quote',
          entityId: id,
          details: { number: quote.number, recipient: email },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Réponse du client (souvent donnée par téléphone). */
  async respond(id: string, decision: 'ACCEPTED' | 'DECLINED', actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const quote = await tx.quote.findUnique({ where: { id } });
      if (!quote) throw Errors.notFound('Ce devis');
      if (quote.status !== 'DRAFT' && quote.status !== 'SENT') {
        throw Errors.conflict(
          'QUOTE_CLOSED',
          `Ce devis est déjà « ${QUOTE_STATUS_LABELS[quote.status]} ».`,
        );
      }
      if (decision === 'ACCEPTED' && this.isExpired(quote, await this.settings.today(tx))) {
        throw Errors.conflict(
          'QUOTE_EXPIRED',
          'Ce devis a expiré : créez une copie avec une nouvelle date de validité avant de l’accepter.',
        );
      }
      await tx.quote.update({ where: { id }, data: { status: decision, respondedAt: new Date() } });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: decision === 'ACCEPTED' ? 'quote.accept' : 'quote.decline',
          entityType: 'Quote',
          entityId: id,
          details: { number: quote.number },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Nouvelle version d'un devis (brouillon, nouvelle validité) : l'original reste inchangé. */
  async duplicate(id: string, actor: Actor) {
    const source = await this.findOrThrow(id);
    const newId = await this.prisma.$transaction(async (tx) => {
      const settings = await this.settings.get(tx);
      const today = await this.settings.today(tx);
      const taxes = await this.settings.getActiveTaxes(tx);
      const { totals, taxLines } = computeDocumentTotals(
        source.lines,
        source.discountType,
        source.discountValue,
        taxes,
      );
      const copy = await tx.quote.create({
        data: {
          number: await this.numbering.next(tx, 'QUOTE', Number(today.slice(0, 4))),
          bookingRequestId: source.bookingRequestId,
          validUntil: toDbDate(addDays(today, settings.quoteValidityDays)),
          currency: source.currency,
          discountType: source.discountType,
          discountValue: source.discountValue,
          taxLines,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          terms: source.terms,
          notes: source.notes,
          createdById: actor.adminId,
          lines: { create: lineRows(source.lines, totals.lineTotals) },
        },
      });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'quote.duplicate',
          entityType: 'Quote',
          entityId: copy.id,
          details: { from: source.number, number: copy.number },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return copy.id;
    });
    return this.get(newId);
  }

  async remove(id: string, actor: Actor): Promise<void> {
    const quote = await this.prisma.quote.findUnique({
      where: { id },
      include: { _count: { select: { invoices: true } } },
    });
    if (!quote) throw Errors.notFound('Ce devis');
    if (quote.status !== 'DRAFT') {
      throw Errors.conflict(
        'QUOTE_LOCKED',
        'Seul un devis brouillon (jamais envoyé) peut être supprimé.',
      );
    }
    await this.prisma.quote.delete({ where: { id } });
    await this.audit.log({
      adminId: actor.adminId,
      action: 'quote.delete',
      entityType: 'Quote',
      entityId: id,
      details: { number: quote.number },
      ipAddress: actor.ipAddress,
    });
  }

  async renderPdf(id: string): Promise<Buffer> {
    const quote = await this.findOrThrow(id);
    const settings = await this.settings.get();
    const customer = quote.bookingRequest.customer;
    return this.pdf.render({
      kind: 'QUOTE',
      number: quote.number,
      isDraft: false,
      issueDate: todayInTimeZone(settings.timezone, quote.createdAt),
      secondaryDate: fromDbDate(quote.validUntil),
      reference: quote.bookingRequest.reference,
      seller: {
        name: settings.legalName ?? settings.businessName,
        lines: [settings.addressLines, settings.phone, settings.email, settings.legalIdentifiers]
          .filter((v): v is string => Boolean(v))
          .flatMap((v) => v.split('\n')),
      },
      customer: {
        name: customer.fullName,
        lines: [
          customer.organization,
          customer.email,
          customer.phoneNormalized ? formatPhone(customer.phoneNormalized) : customer.phone,
        ].filter((v): v is string => Boolean(v)),
      },
      currency: quote.currency,
      lines: quote.lines,
      subtotal: quote.subtotal,
      discountTotal: quote.discountTotal,
      taxLines: readTaxLines(quote.taxLines),
      total: quote.total,
      notes: quote.notes,
      terms: quote.terms,
      footer: settings.invoiceFooter,
    });
  }

  private async findOrThrow(id: string): Promise<QuoteWithRelations> {
    const quote = await this.prisma.quote.findUnique({ where: { id }, include: quoteInclude });
    if (!quote) throw Errors.notFound('Ce devis');
    return quote;
  }

  private isExpired(quote: { status: QuoteStatus; validUntil: Date }, today: string): boolean {
    return (
      (quote.status === 'DRAFT' || quote.status === 'SENT') && fromDbDate(quote.validUntil) < today
    );
  }

  private toView(quote: QuoteWithRelations, today: string) {
    return {
      id: quote.id,
      number: quote.number,
      status: quote.status,
      statusLabel: QUOTE_STATUS_LABELS[quote.status],
      isExpired: this.isExpired(quote, today),
      isEditable: quote.status === 'DRAFT',
      bookingRequest: {
        id: quote.bookingRequestId,
        reference: quote.bookingRequest.reference,
        status: quote.bookingRequest.status,
      },
      customer: {
        id: quote.bookingRequest.customer.id,
        fullName: quote.bookingRequest.customer.fullName,
        email: quote.bookingRequest.customer.email,
      },
      validUntil: fromDbDate(quote.validUntil),
      currency: quote.currency,
      lines: quote.lines.map((line) => ({
        id: line.id,
        offeringId: line.offeringId,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      })),
      discountType: quote.discountType,
      discountValue: quote.discountValue,
      subtotal: quote.subtotal,
      discountTotal: quote.discountTotal,
      taxLines: readTaxLines(quote.taxLines),
      taxTotal: quote.taxTotal,
      total: quote.total,
      terms: quote.terms,
      notes: quote.notes,
      warnings: lineWarnings(quote.lines),
      sentAt: quote.sentAt?.toISOString() ?? null,
      respondedAt: quote.respondedAt?.toISOString() ?? null,
      createdAt: quote.createdAt.toISOString(),
    };
  }
}
