import { Injectable } from '@nestjs/common';
import { addDays, BOOKING_STATUS_INFO, formatPhone } from '@chimi/shared';
import { fromDbDate, startOfDayInTimeZone, toDbDate } from '../../common/dates.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AvailabilityService, OPEN_STATUSES } from '../availability/availability.service.js';
import { SettingsService } from '../settings/settings.service.js';

/** Au-delà de ce délai sans réponse, on suggère de relancer le client. */
const FOLLOW_UP_AFTER_DAYS = 3;
const MONTH_NAMES = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const requestCard = {
  id: true,
  reference: true,
  status: true,
  eventType: true,
  eventStartDate: true,
  eventEndDate: true,
  venueCity: true,
  submittedAt: true,
  statusChangedAt: true,
  customer: { select: { fullName: true, phone: true, phoneNormalized: true } },
} satisfies Prisma.BookingRequestSelect;

type RequestCard = Prisma.BookingRequestGetPayload<{ select: typeof requestCard }>;

function card(request: RequestCard) {
  return {
    id: request.id,
    reference: request.reference,
    status: request.status,
    statusLabel: BOOKING_STATUS_INFO[request.status].label,
    customerName: request.customer.fullName,
    customerPhone: request.customer.phoneNormalized
      ? formatPhone(request.customer.phoneNormalized)
      : request.customer.phone,
    customerPhoneHref: request.customer.phoneNormalized
      ? `tel:${request.customer.phoneNormalized}`
      : null,
    eventType: request.eventType,
    eventStartDate: fromDbDate(request.eventStartDate),
    eventEndDate: fromDbDate(request.eventEndDate),
    venueCity: request.venueCity,
    submittedAt: request.submittedAt.toISOString(),
    statusChangedAt: request.statusChangedAt.toISOString(),
  };
}

function monthLabel(month: string): string {
  const [year, m] = month.split('-');
  return `${MONTH_NAMES[Number(m) - 1]} ${year}`;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly availability: AvailabilityService,
  ) {}

  /** Réponses immédiates aux questions du quotidien : quoi faire aujourd'hui, qu'est-ce qui arrive. */
  async overview() {
    const settings = await this.settings.get();
    const today = await this.settings.today();
    const followUpBefore = new Date(Date.now() - FOLLOW_UP_AFTER_DAYS * 86_400_000);
    const inSevenDays = toDbDate(addDays(today, 7));
    const monthStart = `${today.slice(0, 8)}01`;

    const [
      pendingReview,
      toContact,
      awaitingCustomer,
      soonUnconfirmed,
      upcoming,
      quotesExpiring,
      overdueInvoices,
      failedEmails,
      counts,
    ] = await Promise.all([
      this.listByStatus('PENDING_REVIEW', { submittedAt: 'asc' }),
      this.listByStatus('TO_CONTACT', { statusChangedAt: 'asc' }),
      this.prisma.bookingRequest.findMany({
        where: { status: 'AWAITING_CUSTOMER', statusChangedAt: { lte: followUpBefore } },
        select: requestCard,
        orderBy: { statusChangedAt: 'asc' },
        take: 5,
      }),
      this.prisma.bookingRequest.findMany({
        where: {
          status: { in: [...OPEN_STATUSES] },
          eventStartDate: { gte: toDbDate(today), lte: inSevenDays },
        },
        select: requestCard,
        orderBy: { eventStartDate: 'asc' },
        take: 10,
      }),
      this.prisma.bookingRequest.findMany({
        where: {
          status: 'CONFIRMED',
          eventEndDate: { gte: toDbDate(today) },
          eventStartDate: { lte: toDbDate(addDays(today, 14)) },
        },
        select: { ...requestCard, items: { select: { nameSnapshot: true, quantity: true } } },
        orderBy: { eventStartDate: 'asc' },
        take: 20,
      }),
      this.prisma.quote.findMany({
        where: {
          status: 'SENT',
          validUntil: { gte: toDbDate(today), lte: toDbDate(addDays(today, 3)) },
        },
        select: {
          id: true,
          number: true,
          validUntil: true,
          total: true,
          bookingRequest: { select: { reference: true, customer: { select: { fullName: true } } } },
        },
        orderBy: { validUntil: 'asc' },
        take: 5,
      }),
      this.prisma.invoice.findMany({
        where: {
          kind: 'INVOICE',
          status: { in: ['ISSUED', 'PARTIALLY_PAID'] },
          dueDate: { lt: toDbDate(today) },
        },
        select: {
          id: true,
          number: true,
          dueDate: true,
          total: true,
          amountPaid: true,
          bookingRequest: { select: { customer: { select: { fullName: true } } } },
        },
        orderBy: { dueDate: 'asc' },
        take: 5,
      }),
      this.prisma.notificationOutbox.count({ where: { status: 'FAILED' } }),
      this.prisma.bookingRequest.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const countOf = (status: string) => counts.find((c) => c.status === status)?._count._all ?? 0;
    const conflicts = await this.availability.findConflicts();
    const [requestsThisMonth, confirmedThisMonth, revenueThisMonth, outstanding] =
      await Promise.all([
        this.prisma.bookingRequest.count({
          where: { submittedAt: { gte: startOfDayInTimeZone(monthStart, settings.timezone) } },
        }),
        this.prisma.bookingRequest.count({
          where: {
            confirmedAt: { gte: startOfDayInTimeZone(monthStart, settings.timezone) },
            status: { in: ['CONFIRMED', 'COMPLETED'] },
          },
        }),
        this.netRevenue(monthStart, today),
        this.prisma.invoice.aggregate({
          where: { kind: 'INVOICE', status: { in: ['ISSUED', 'PARTIALLY_PAID'] } },
          _sum: { total: true, amountPaid: true },
        }),
      ]);

    return {
      today,
      demoMode: settings.demoMode,
      currency: settings.currency,
      /** Actions prioritaires, dans l'ordre où les traiter. Seules les rubriques non vides sont utiles à afficher. */
      todo: [
        {
          kind: 'NEW_REQUESTS',
          title: 'Nouvelles demandes à examiner',
          hint: 'Vérifiez les disponibilités puis appelez le client.',
          count: countOf('PENDING_REVIEW'),
          items: pendingReview.map(card),
        },
        {
          kind: 'CALL_CUSTOMERS',
          title: 'Clients à appeler',
          hint: 'Confirmez les détails par téléphone avant de valider la réservation.',
          count: countOf('TO_CONTACT'),
          items: toContact.map(card),
        },
        {
          kind: 'FOLLOW_UP',
          title: `Sans réponse depuis plus de ${FOLLOW_UP_AFTER_DAYS} jours`,
          hint: 'Ces clients n’ont pas encore répondu : une relance est conseillée.',
          count: awaitingCustomer.length,
          items: awaitingCustomer.map(card),
        },
        {
          kind: 'EVENTS_SOON_UNCONFIRMED',
          title: 'Événements dans moins de 7 jours, pas encore confirmés',
          hint: 'À traiter en priorité : la date approche.',
          count: soonUnconfirmed.length,
          items: soonUnconfirmed.map(card),
        },
        {
          kind: 'AVAILABILITY_CONFLICTS',
          title: 'Conflits de disponibilité à résoudre',
          hint: 'Le stock ne suffit pas pour ces demandes ou réservations.',
          count: conflicts.length,
          items: conflicts.slice(0, 5),
        },
        {
          kind: 'QUOTES_EXPIRING',
          title: 'Devis qui expirent dans 3 jours ou moins',
          hint: 'Rappelez le client pour savoir s’il accepte le devis.',
          count: quotesExpiring.length,
          items: quotesExpiring.map((q) => ({
            id: q.id,
            number: q.number,
            validUntil: fromDbDate(q.validUntil),
            total: q.total,
            reference: q.bookingRequest.reference,
            customerName: q.bookingRequest.customer.fullName,
          })),
        },
        {
          kind: 'INVOICES_OVERDUE',
          title: 'Factures en retard de paiement',
          hint: 'La date d’échéance est dépassée.',
          count: overdueInvoices.length,
          items: overdueInvoices.map((i) => ({
            id: i.id,
            number: i.number,
            dueDate: i.dueDate ? fromDbDate(i.dueDate) : null,
            balance: i.total - i.amountPaid,
            customerName: i.bookingRequest.customer.fullName,
          })),
        },
        {
          kind: 'FAILED_EMAILS',
          title: 'Courriels non envoyés',
          hint: 'Vérifiez l’adresse du client ou les réglages du courriel, puis relancez l’envoi.',
          count: failedEmails,
          items: [],
        },
      ],
      upcomingEvents: upcoming.map((request) => ({
        ...card(request),
        items: request.items.map((item) => ({ name: item.nameSnapshot, quantity: item.quantity })),
      })),
      activity: {
        requestsThisMonth,
        confirmedThisMonth,
        revenueThisMonth,
        outstandingAmount: (outstanding._sum.total ?? 0) - (outstanding._sum.amountPaid ?? 0),
        openRequests: OPEN_STATUSES.reduce((sum, status) => sum + countOf(status), 0),
      },
    };
  }

  /** Statistiques mensuelles, en langage simple (périodes explicites). */
  async statistics(months: number) {
    const settings = await this.settings.get();
    const today = await this.settings.today();
    const firstMonth = this.shiftMonth(today.slice(0, 7), -(months - 1));
    const from = `${firstMonth}-01`;
    const tz = settings.timezone;

    const [requests, confirmed, revenue, top, byStatus] = await Promise.all([
      this.prisma.$queryRaw<Array<{ month: string; count: bigint }>>`
        SELECT to_char(date_trunc('month', "submittedAt" AT TIME ZONE ${tz}), 'YYYY-MM') AS month, COUNT(*) AS count
        FROM "BookingRequest"
        WHERE ("submittedAt" AT TIME ZONE ${tz})::date >= ${from}::date
        GROUP BY 1`,
      this.prisma.$queryRaw<Array<{ month: string; count: bigint }>>`
        SELECT to_char(date_trunc('month', "eventStartDate"), 'YYYY-MM') AS month, COUNT(*) AS count
        FROM "BookingRequest"
        WHERE "status" IN ('CONFIRMED', 'COMPLETED') AND "eventStartDate" >= ${from}::date
        GROUP BY 1`,
      this.prisma.$queryRaw<Array<{ month: string; amount: bigint }>>`
        SELECT to_char(date_trunc('month', "issueDate"), 'YYYY-MM') AS month,
               SUM(CASE WHEN "kind" = 'CREDIT_NOTE' THEN -"total" ELSE "total" END) AS amount
        FROM "Invoice"
        WHERE "status" <> 'DRAFT' AND "issueDate" >= ${from}::date
        GROUP BY 1`,
      this.prisma.$queryRaw<Array<{ name: string; quantity: bigint; bookings: bigint }>>`
        SELECT o."name" AS name, SUM(i."quantity") AS quantity, COUNT(DISTINCT i."bookingRequestId") AS bookings
        FROM "BookingItem" i
        JOIN "BookingRequest" r ON r."id" = i."bookingRequestId"
        JOIN "Offering" o ON o."id" = i."offeringId"
        WHERE r."status" IN ('CONFIRMED', 'COMPLETED') AND r."eventStartDate" >= ${from}::date
        GROUP BY o."id", o."name"
        ORDER BY bookings DESC, quantity DESC
        LIMIT 5`,
      this.prisma.bookingRequest.groupBy({
        by: ['status'],
        where: { submittedAt: { gte: startOfDayInTimeZone(from, tz) } },
        _count: { _all: true },
      }),
    ]);

    const monthsList = Array.from({ length: months }, (_, i) => this.shiftMonth(firstMonth, i));
    const valueFor = <T extends { month: string }>(rows: T[], month: string, key: keyof T) =>
      Number(rows.find((r) => r.month === month)?.[key] ?? 0);
    const received = byStatus.reduce((sum, row) => sum + row._count._all, 0);
    const won = byStatus
      .filter((r) => r.status === 'CONFIRMED' || r.status === 'COMPLETED')
      .reduce((s, r) => s + r._count._all, 0);
    const decided = byStatus
      .filter((r) => ['CONFIRMED', 'COMPLETED', 'REFUSED', 'CANCELLED'].includes(r.status))
      .reduce((s, r) => s + r._count._all, 0);

    return {
      period: {
        from,
        to: today,
        label: `de ${monthLabel(firstMonth)} à ${monthLabel(today.slice(0, 7))}`,
      },
      currency: settings.currency,
      monthly: monthsList.map((month) => ({
        month,
        label: monthLabel(month),
        requestsReceived: valueFor(requests, month, 'count'),
        /** Réservations confirmées, comptées au mois de l'événement. */
        eventsConfirmed: valueFor(confirmed, month, 'count'),
        /** Montant facturé (factures émises moins avoirs), taxes comprises. */
        invoicedAmount: valueFor(revenue, month, 'amount'),
      })),
      topOfferings: top.map((row) => ({
        name: row.name,
        quantity: Number(row.quantity),
        bookings: Number(row.bookings),
      })),
      requestsByStatus: byStatus.map((row) => ({
        status: row.status,
        label: BOOKING_STATUS_INFO[row.status].label,
        count: row._count._all,
      })),
      totals: {
        requestsReceived: received,
        requestsConfirmed: won,
        /** Part des demandes tranchées (confirmées, refusées ou annulées) qui ont abouti à une réservation. */
        confirmationRate: decided > 0 ? Math.round((won / decided) * 100) : null,
      },
    };
  }

  private listByStatus(
    status: 'PENDING_REVIEW' | 'TO_CONTACT',
    orderBy: Prisma.BookingRequestOrderByWithRelationInput,
  ) {
    return this.prisma.bookingRequest.findMany({
      where: { status },
      select: requestCard,
      orderBy,
      take: 5,
    });
  }

  private async netRevenue(from: string, to: string): Promise<number> {
    const rows = await this.prisma.invoice.groupBy({
      by: ['kind'],
      where: { status: { not: 'DRAFT' }, issueDate: { gte: toDbDate(from), lte: toDbDate(to) } },
      _sum: { total: true },
    });
    return rows.reduce(
      (sum, row) => sum + (row.kind === 'CREDIT_NOTE' ? -1 : 1) * (row._sum.total ?? 0),
      0,
    );
  }

  private shiftMonth(month: string, delta: number): string {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const index = y * 12 + (m - 1) + delta;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
  }
}
