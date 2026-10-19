import { HttpStatus, Injectable } from '@nestjs/common';
import {
  addDays,
  formatMoney,
  formatPhone,
  INVOICE_KIND_LABELS,
  INVOICE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '@chimi/shared';
import { fromDbDate, fromDbDateOrNull, toDbDate } from '../../common/dates.js';
import { ApiError } from '../../common/errors/api-error.js';
import { Errors } from '../../common/errors/errors.js';
import { type PaginationQueryDto, skipTake, toPage } from '../../common/pagination.js';
import type { InvoiceStatus, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Db } from '../../prisma/prisma.types.js';
import { AuditService } from '../audit/audit.service.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  computeDocumentTotals,
  type DocumentLine,
  lineRows,
  lineWarnings,
  linesFromBookingItems,
  readTaxLines,
} from './document-lines.js';
import type { RecordPaymentDto, UpdateDocumentDto } from './documents.dto.js';
import { NumberingService } from './numbering.service.js';
import { PdfService } from './pdf.service.js';

interface Actor {
  adminId: string;
  ipAddress?: string | null;
}

const invoiceInclude = {
  lines: { orderBy: { sortOrder: 'asc' } },
  bookingRequest: { include: { customer: true } },
  payments: { orderBy: { receivedAt: 'asc' } },
  correctsInvoice: { select: { id: true, number: true } },
  creditNote: { select: { id: true, number: true } },
  quote: { select: { id: true, number: true } },
} satisfies Prisma.InvoiceInclude;

type InvoiceWithRelations = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;

interface SellerSnapshot {
  name: string;
  legalName: string | null;
  addressLines: string | null;
  phone: string | null;
  email: string | null;
  legalIdentifiers: string | null;
}

interface CustomerSnapshot {
  fullName: string;
  organization: string | null;
  email: string | null;
  phone: string | null;
}

const LOCKED_MESSAGE =
  'Une facture émise ne peut plus être modifiée. Pour la corriger, créez un avoir (qui l’annule) puis une nouvelle facture.';

/** Statut de paiement recalculé à partir des paiements confirmés. */
export function paymentStatus(total: number, amountPaid: number): InvoiceStatus {
  if (amountPaid <= 0) return 'ISSUED';
  return amountPaid >= total ? 'PAID' : 'PARTIALLY_PAID';
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly pdf: PdfService,
  ) {}

  /** Facture brouillon à partir d'un devis accepté, ou des prestations d'une réservation confirmée. */
  async createDraft(input: { bookingRequestId: string; quoteId?: string }, actor: Actor) {
    const id = await this.prisma.$transaction(async (tx) => {
      const request = await tx.bookingRequest.findUnique({
        where: { id: input.bookingRequestId },
        include: { items: true },
      });
      if (!request) throw Errors.notFound('Cette demande');

      let lines: DocumentLine[];
      let discountType: 'NONE' | 'PERCENT' | 'AMOUNT' = 'NONE';
      let discountValue = 0;
      let notes: string | null = null;
      if (input.quoteId) {
        const quote = await tx.quote.findUnique({
          where: { id: input.quoteId },
          include: { lines: { orderBy: { sortOrder: 'asc' } } },
        });
        if (!quote || quote.bookingRequestId !== request.id) throw Errors.notFound('Ce devis');
        if (quote.status !== 'ACCEPTED') {
          throw Errors.conflict(
            'QUOTE_NOT_ACCEPTED',
            'Seul un devis accepté par le client peut être facturé.',
          );
        }
        const alreadyInvoiced = await tx.invoice.count({
          where: { quoteId: quote.id, kind: 'INVOICE', status: { not: 'CANCELLED' } },
        });
        if (alreadyInvoiced > 0) {
          throw Errors.conflict(
            'QUOTE_ALREADY_INVOICED',
            `Le devis ${quote.number} a déjà été facturé.`,
          );
        }
        lines = quote.lines;
        discountType = quote.discountType;
        discountValue = quote.discountValue;
        notes = quote.notes;
      } else {
        if (request.status !== 'CONFIRMED' && request.status !== 'COMPLETED') {
          throw Errors.conflict(
            'REQUEST_NOT_CONFIRMED',
            'Une facture se prépare à partir d’un devis accepté ou d’une réservation confirmée.',
          );
        }
        lines = linesFromBookingItems(request.items);
      }

      const taxes = await this.settings.getActiveTaxes(tx);
      const { totals, taxLines } = computeDocumentTotals(lines, discountType, discountValue, taxes);
      const invoice = await tx.invoice.create({
        data: {
          kind: 'INVOICE',
          status: 'DRAFT',
          bookingRequestId: request.id,
          quoteId: input.quoteId ?? null,
          currency: request.currency,
          discountType,
          discountValue,
          taxLines,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          notes,
          createdById: actor.adminId,
          lines: {
            create: lineRows(lines, totals.lineTotals).map(({ offeringId: _o, ...line }) => line),
          },
        },
      });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'invoice.create_draft',
          entityType: 'Invoice',
          entityId: invoice.id,
          details: { reference: request.reference, quoteId: input.quoteId ?? null },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return invoice.id;
    });
    return this.get(id);
  }

  async list(query: PaginationQueryDto & { status?: InvoiceStatus; bookingRequestId?: string }) {
    const where: Prisma.InvoiceWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.bookingRequestId ? { bookingRequestId: query.bookingRequestId } : {}),
    };
    const today = await this.settings.today();
    const [rows, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        orderBy: [{ issueDate: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }],
        include: {
          bookingRequest: { select: { reference: true, customer: { select: { fullName: true } } } },
        },
        ...skipTake(query),
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return toPage(
      rows.map((invoice) => ({
        id: invoice.id,
        number: invoice.number,
        kind: invoice.kind,
        kindLabel: INVOICE_KIND_LABELS[invoice.kind],
        status: invoice.status,
        statusLabel: INVOICE_STATUS_LABELS[invoice.status],
        isOverdue: this.isOverdue(invoice, today),
        total: invoice.total,
        amountPaid: invoice.amountPaid,
        balance: invoice.kind === 'INVOICE' ? invoice.total - invoice.amountPaid : 0,
        currency: invoice.currency,
        issueDate: fromDbDateOrNull(invoice.issueDate),
        dueDate: fromDbDateOrNull(invoice.dueDate),
        reference: invoice.bookingRequest.reference,
        customerName: invoice.bookingRequest.customer.fullName,
      })),
      total,
      query,
    );
  }

  async get(id: string) {
    const invoice = await this.findOrThrow(this.prisma, id);
    return this.toView(invoice, await this.settings.today());
  }

  async update(id: string, dto: UpdateDocumentDto, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { id },
        include: { lines: { orderBy: { sortOrder: 'asc' } } },
      });
      if (!invoice) throw Errors.notFound('Cette facture');
      if (invoice.status !== 'DRAFT') throw Errors.conflict('INVOICE_IMMUTABLE', LOCKED_MESSAGE);
      const lines: DocumentLine[] = dto.lines ?? invoice.lines;
      const discountType = dto.discountType ?? invoice.discountType;
      const discountValue =
        discountType === 'NONE' ? 0 : (dto.discountValue ?? invoice.discountValue);
      const taxes = await this.settings.getActiveTaxes(tx);
      const { totals, taxLines } = computeDocumentTotals(lines, discountType, discountValue, taxes);
      if (dto.lines) await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
      await tx.invoice.update({
        where: { id },
        data: {
          discountType,
          discountValue,
          taxLines,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(dto.lines
            ? {
                lines: {
                  create: lineRows(lines, totals.lineTotals).map(
                    ({ offeringId: _o, ...line }) => line,
                  ),
                },
              }
            : {}),
        },
      });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'invoice.update_draft',
          entityType: 'Invoice',
          entityId: id,
          details: { fields: Object.keys(dto), total: totals.total },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async removeDraft(id: string, actor: Actor): Promise<void> {
    const invoice = await this.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw Errors.notFound('Cette facture');
    if (invoice.status !== 'DRAFT') throw Errors.conflict('INVOICE_IMMUTABLE', LOCKED_MESSAGE);
    await this.prisma.$transaction([
      this.prisma.invoiceLine.deleteMany({ where: { invoiceId: id } }),
      this.prisma.invoice.delete({ where: { id } }),
    ]);
    await this.audit.log({
      adminId: actor.adminId,
      action: 'invoice.delete_draft',
      entityType: 'Invoice',
      entityId: id,
      ipAddress: actor.ipAddress,
    });
  }

  /**
   * Émission : numéro définitif, date, coordonnées figées (vendeur, client, taxes).
   * À partir de là, la facture est protégée contre toute modification (API et base de données).
   */
  async issue(id: string, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT "id" FROM "Invoice" WHERE "id" = ${id} FOR UPDATE`;
      if (locked.length === 0) throw Errors.notFound('Cette facture');
      const invoice = await this.findOrThrow(tx, id);
      if (invoice.status !== 'DRAFT') {
        throw Errors.conflict(
          'ALREADY_ISSUED',
          `Cette facture est déjà émise (n° ${invoice.number}).`,
        );
      }
      if (invoice.lines.length === 0 || invoice.total <= 0) {
        throw Errors.badRequest(
          'EMPTY_INVOICE',
          'Le total de la facture est de 0 $ : complétez les lignes avant de l’émettre.',
        );
      }

      // Taxes et totaux recalculés au moment de l'émission, avec les numéros d'inscription en vigueur.
      const taxes = await this.settings.getActiveTaxes(tx);
      const missing = taxes.filter((tax) => tax.ratePerMillion > 0 && !tax.registrationNumber);
      if (missing.length > 0) {
        throw new ApiError(
          HttpStatus.BAD_REQUEST,
          'TAX_NUMBER_MISSING',
          `Renseignez votre numéro d’inscription ${missing.map((t) => t.label).join(' et ')} dans Paramètres › Taxes avant d’émettre une facture : il doit y figurer.`,
        );
      }
      const { totals, taxLines } = computeDocumentTotals(
        invoice.lines,
        invoice.discountType,
        invoice.discountValue,
        taxes,
      );
      const settings = await this.settings.get(tx);
      const today = await this.settings.today(tx);
      const customer = invoice.bookingRequest.customer;
      const number = await this.numbering.next(tx, 'INVOICE', Number(today.slice(0, 4)));

      await tx.invoice.update({
        where: { id },
        data: {
          number,
          status: 'ISSUED',
          issueDate: toDbDate(today),
          dueDate: toDbDate(addDays(today, settings.invoicePaymentTermsDays)),
          issuedAt: new Date(),
          taxLines,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          taxTotal: totals.taxTotal,
          total: totals.total,
          sellerSnapshot: this.sellerSnapshot(settings) as unknown as Prisma.InputJsonValue,
          customerSnapshot: {
            fullName: customer.fullName,
            organization: customer.organization,
            email: customer.email,
            phone: customer.phoneNormalized
              ? formatPhone(customer.phoneNormalized)
              : customer.phone,
          } satisfies CustomerSnapshot as unknown as Prisma.InputJsonValue,
        },
      });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'invoice.issue',
          entityType: 'Invoice',
          entityId: id,
          details: { number, total: totals.total },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /**
   * Avoir : annule intégralement une facture émise. Il reprend ses lignes et montants,
   * reçoit son propre numéro et la facture d'origine passe « Annulée ».
   */
  async createCreditNote(id: string, reason: string, actor: Actor) {
    const creditNoteId = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT "id" FROM "Invoice" WHERE "id" = ${id} FOR UPDATE`;
      if (locked.length === 0) throw Errors.notFound('Cette facture');
      const invoice = await this.findOrThrow(tx, id);
      if (invoice.kind !== 'INVOICE')
        throw Errors.conflict(
          'NOT_AN_INVOICE',
          'Un avoir ne peut pas être annulé par un autre avoir.',
        );
      if (invoice.status === 'DRAFT') {
        throw Errors.conflict(
          'DRAFT_INVOICE',
          'Cette facture est un brouillon : modifiez-la ou supprimez-la directement.',
        );
      }
      if (invoice.status === 'CANCELLED' || invoice.creditNote) {
        throw Errors.conflict(
          'ALREADY_CANCELLED',
          'Cette facture a déjà été annulée par un avoir.',
        );
      }
      const today = await this.settings.today(tx);
      const number = await this.numbering.next(tx, 'CREDIT_NOTE', Number(today.slice(0, 4)));
      const creditNote = await tx.invoice.create({
        data: {
          kind: 'CREDIT_NOTE',
          status: 'DRAFT',
          bookingRequestId: invoice.bookingRequestId,
          correctsInvoiceId: invoice.id,
          currency: invoice.currency,
          discountType: invoice.discountType,
          discountValue: invoice.discountValue,
          taxLines: invoice.taxLines as Prisma.InputJsonValue,
          subtotal: invoice.subtotal,
          discountTotal: invoice.discountTotal,
          taxTotal: invoice.taxTotal,
          total: invoice.total,
          notes: `Annulation de la facture ${invoice.number}. Motif : ${reason}`,
          createdById: actor.adminId,
          lines: {
            create: invoice.lines.map(
              ({ description, quantity, unitPrice, lineTotal, sortOrder }) => ({
                description,
                quantity,
                unitPrice,
                lineTotal,
                sortOrder,
              }),
            ),
          },
        },
      });
      // Émission immédiate de l'avoir (les lignes sont créées pendant qu'il est brouillon).
      await tx.invoice.update({
        where: { id: creditNote.id },
        data: {
          number,
          status: 'ISSUED',
          issueDate: toDbDate(today),
          issuedAt: new Date(),
          sellerSnapshot: invoice.sellerSnapshot as Prisma.InputJsonValue,
          customerSnapshot: invoice.customerSnapshot as Prisma.InputJsonValue,
        },
      });
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationNote: reason },
      });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'invoice.credit_note',
          entityType: 'Invoice',
          entityId: invoice.id,
          details: {
            invoice: invoice.number,
            creditNote: number,
            reason,
            amountAlreadyPaid: invoice.amountPaid,
          },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return creditNote.id;
    });
    return this.get(creditNoteId);
  }

  // ───────────── Paiements ─────────────

  /**
   * Enregistre un paiement reçu hors ligne (comptant, virement, Interac, chèque…).
   * L'administrateur atteste l'avoir reçu ; aucun numéro de carte n'est jamais saisi.
   */
  async recordPayment(invoiceId: string, dto: RecordPaymentDto, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT "id" FROM "Invoice" WHERE "id" = ${invoiceId} FOR UPDATE`;
      if (locked.length === 0) throw Errors.notFound('Cette facture');
      const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
      if (invoice.kind !== 'INVOICE' || !['ISSUED', 'PARTIALLY_PAID'].includes(invoice.status)) {
        throw Errors.conflict(
          'INVOICE_NOT_PAYABLE',
          invoice.status === 'PAID'
            ? 'Cette facture est déjà entièrement payée.'
            : 'On ne peut enregistrer un paiement que sur une facture émise et non annulée.',
        );
      }
      const balance = invoice.total - invoice.amountPaid;
      if (dto.amount > balance) {
        throw Errors.badRequest(
          'OVERPAYMENT',
          `Le montant dépasse le reste à payer (${formatMoney(balance, invoice.currency)}). Vérifiez la somme reçue.`,
        );
      }
      if (dto.receivedOn > (await this.settings.today(tx))) {
        throw Errors.badRequest(
          'FUTURE_PAYMENT',
          'La date de réception ne peut pas être dans le futur.',
        );
      }
      const payment = await tx.payment.create({
        data: {
          invoiceId,
          amount: dto.amount,
          method: dto.method,
          status: 'CONFIRMED',
          receivedAt: toDbDate(dto.receivedOn),
          note: dto.note ?? null,
          recordedById: actor.adminId,
        },
      });
      await this.refreshPaidAmount(tx, invoiceId);
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'payment.record',
          entityType: 'Invoice',
          entityId: invoiceId,
          details: { paymentId: payment.id, amount: dto.amount, method: dto.method },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
    });
    return this.get(invoiceId);
  }

  /** Annule un paiement saisi par erreur (il reste visible dans l'historique). */
  async cancelPayment(paymentId: string, reason: string, actor: Actor) {
    const invoiceId = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!payment) throw Errors.notFound('Ce paiement');
      await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${payment.invoiceId} FOR UPDATE`;
      if (payment.status !== 'CONFIRMED')
        throw Errors.conflict('PAYMENT_NOT_CANCELLABLE', 'Ce paiement est déjà annulé.');
      if (payment.method === 'PROVIDER') {
        throw Errors.conflict(
          'PROVIDER_PAYMENT',
          'Un paiement en ligne se rembourse depuis le prestataire de paiement.',
        );
      }
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: 'CANCELLED', cancellationNote: reason },
      });
      await this.refreshPaidAmount(tx, payment.invoiceId);
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'payment.cancel',
          entityType: 'Invoice',
          entityId: payment.invoiceId,
          details: { paymentId, amount: payment.amount, reason },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return payment.invoiceId;
    });
    return this.get(invoiceId);
  }

  private async refreshPaidAmount(tx: Db, invoiceId: string): Promise<void> {
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const { _sum } = await tx.payment.aggregate({
      where: { invoiceId, status: 'CONFIRMED' },
      _sum: { amount: true },
    });
    const amountPaid = _sum.amount ?? 0;
    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        amountPaid,
        // Une facture annulée le reste, même si un paiement est corrigé.
        ...(invoice.status === 'CANCELLED'
          ? {}
          : { status: paymentStatus(invoice.total, amountPaid) }),
      },
    });
  }

  // ───────────── PDF et vues ─────────────

  async renderPdf(id: string): Promise<Buffer> {
    const invoice = await this.findOrThrow(this.prisma, id);
    const settings = await this.settings.get();
    const seller =
      (invoice.sellerSnapshot as unknown as SellerSnapshot | null) ?? this.sellerSnapshot(settings);
    const customerSnapshot = invoice.customerSnapshot as unknown as CustomerSnapshot | null;
    const customer = customerSnapshot ?? {
      fullName: invoice.bookingRequest.customer.fullName,
      organization: invoice.bookingRequest.customer.organization,
      email: invoice.bookingRequest.customer.email,
      phone: invoice.bookingRequest.customer.phone,
    };
    return this.pdf.render({
      kind: invoice.kind,
      number: invoice.number,
      isDraft: invoice.status === 'DRAFT',
      issueDate: fromDbDateOrNull(invoice.issueDate),
      secondaryDate: invoice.kind === 'INVOICE' ? fromDbDateOrNull(invoice.dueDate) : null,
      reference: invoice.bookingRequest.reference,
      seller: {
        name: seller.legalName ?? seller.name,
        lines: [seller.addressLines, seller.phone, seller.email, seller.legalIdentifiers]
          .filter((v): v is string => Boolean(v))
          .flatMap((v) => v.split('\n')),
      },
      customer: {
        name: customer.fullName,
        lines: [customer.organization, customer.email, customer.phone].filter((v): v is string =>
          Boolean(v),
        ),
      },
      currency: invoice.currency,
      lines: invoice.lines,
      subtotal: invoice.subtotal,
      discountTotal: invoice.discountTotal,
      taxLines: readTaxLines(invoice.taxLines),
      total: invoice.total,
      amountPaid: invoice.amountPaid,
      notes: invoice.notes,
      terms: null,
      footer: settings.invoiceFooter,
      correctsNumber: invoice.correctsInvoice?.number ?? null,
    });
  }

  private sellerSnapshot(settings: {
    businessName: string;
    legalName: string | null;
    addressLines: string | null;
    phone: string | null;
    email: string | null;
    legalIdentifiers: string | null;
  }): SellerSnapshot {
    return {
      name: settings.businessName,
      legalName: settings.legalName,
      addressLines: settings.addressLines,
      phone: settings.phone,
      email: settings.email,
      legalIdentifiers: settings.legalIdentifiers,
    };
  }

  private async findOrThrow(db: Db, id: string): Promise<InvoiceWithRelations> {
    const invoice = await db.invoice.findUnique({ where: { id }, include: invoiceInclude });
    if (!invoice) throw Errors.notFound('Cette facture');
    return invoice;
  }

  private isOverdue(
    invoice: { kind: string; status: InvoiceStatus; dueDate: Date | null },
    today: string,
  ): boolean {
    return (
      invoice.kind === 'INVOICE' &&
      (invoice.status === 'ISSUED' || invoice.status === 'PARTIALLY_PAID') &&
      invoice.dueDate !== null &&
      fromDbDate(invoice.dueDate) < today
    );
  }

  private toView(invoice: InvoiceWithRelations, today: string) {
    return {
      id: invoice.id,
      number: invoice.number,
      kind: invoice.kind,
      kindLabel: INVOICE_KIND_LABELS[invoice.kind],
      status: invoice.status,
      statusLabel: INVOICE_STATUS_LABELS[invoice.status],
      isEditable: invoice.status === 'DRAFT',
      isOverdue: this.isOverdue(invoice, today),
      bookingRequest: {
        id: invoice.bookingRequestId,
        reference: invoice.bookingRequest.reference,
      },
      customer: {
        id: invoice.bookingRequest.customer.id,
        fullName: invoice.bookingRequest.customer.fullName,
      },
      quote: invoice.quote,
      correctsInvoice: invoice.correctsInvoice,
      creditNote: invoice.creditNote,
      issueDate: fromDbDateOrNull(invoice.issueDate),
      dueDate: fromDbDateOrNull(invoice.dueDate),
      currency: invoice.currency,
      lines: invoice.lines.map(({ id, description, quantity, unitPrice, lineTotal }) => ({
        id,
        description,
        quantity,
        unitPrice,
        lineTotal,
      })),
      discountType: invoice.discountType,
      discountValue: invoice.discountValue,
      subtotal: invoice.subtotal,
      discountTotal: invoice.discountTotal,
      taxLines: readTaxLines(invoice.taxLines),
      taxTotal: invoice.taxTotal,
      total: invoice.total,
      amountPaid: invoice.amountPaid,
      balance:
        invoice.kind === 'INVOICE' && invoice.status !== 'CANCELLED'
          ? invoice.total - invoice.amountPaid
          : 0,
      payments: invoice.payments.map((payment) => ({
        id: payment.id,
        amount: payment.amount,
        method: payment.method,
        methodLabel: PAYMENT_METHOD_LABELS[payment.method],
        status: payment.status,
        statusLabel: PAYMENT_STATUS_LABELS[payment.status],
        receivedOn: fromDbDate(payment.receivedAt),
        note: payment.note,
        cancellationNote: payment.cancellationNote,
      })),
      notes: invoice.notes,
      cancellationNote: invoice.cancellationNote,
      warnings: invoice.status === 'DRAFT' ? lineWarnings(invoice.lines) : [],
      createdAt: invoice.createdAt.toISOString(),
    };
  }
}
