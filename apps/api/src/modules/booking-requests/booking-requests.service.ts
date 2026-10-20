import { HttpStatus, Injectable } from '@nestjs/common';
import {
  addDays,
  BOOKING_STATUS_INFO,
  BOOKING_TRANSITIONS,
  estimateRequest,
  formatPhone,
  inclusiveDayCount,
  maskEmail,
  normalizeEmail,
  normalizePhone,
} from '@chimi/shared';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { fromDbDate, toDbDate } from '../../common/dates.js';
import { ApiError } from '../../common/errors/api-error.js';
import { Errors } from '../../common/errors/errors.js';
import type { RequestMeta } from '../../common/http.js';
import { Links } from '../../common/links.js';
import { skipTake, toPage } from '../../common/pagination.js';
import type { EnvironmentVariables } from '../../config/env.js';
import { type Offering, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Db } from '../../prisma/prisma.types.js';
import { AuditService } from '../audit/audit.service.js';
import { hashToken } from '../auth/session.service.js';
import { AvailabilityService, OPEN_STATUSES } from '../availability/availability.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  bookingReceivedMail,
  newRequestAdminMail,
  type RequestSummary,
  statusChangedMail,
} from '../notifications/templates.js';
import { SettingsService } from '../settings/settings.service.js';
import { checkTransition, CUSTOMER_NEXT_STEP, generateReference } from './booking-rules.js';
import type {
  BookingRequestQueryDto,
  ChangeStatusDto,
  ContactLogDto,
  CreateBookingRequestDto,
  EventDetailsDto,
  RequestItemDto,
  UpdateBookingRequestDto,
} from './booking-requests.dto.js';

/** Durée maximale d'un événement (au-delà : contacter l'entreprise). */
export const MAX_EVENT_DAYS = 31;
/** Horizon de réservation. */
export const MAX_DAYS_AHEAD = 730;

interface Actor {
  adminId: string;
  ipAddress?: string | null;
}

const detailInclude = {
  customer: true,
  items: {
    include: {
      offering: { select: { id: true, name: true, type: true, isActive: true, slug: true } },
    },
  },
  statusChanges: { orderBy: { createdAt: 'asc' }, include: { admin: { select: { name: true } } } },
  contactLogs: { orderBy: { createdAt: 'desc' }, include: { admin: { select: { name: true } } } },
  quotes: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      number: true,
      status: true,
      total: true,
      validUntil: true,
      createdAt: true,
    },
  },
  invoices: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      number: true,
      kind: true,
      status: true,
      total: true,
      amountPaid: true,
      issueDate: true,
    },
  },
  notifications: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      type: true,
      subject: true,
      status: true,
      sentAt: true,
      createdAt: true,
      lastError: true,
    },
  },
} satisfies Prisma.BookingRequestInclude;

type RequestWithDetails = Prisma.BookingRequestGetPayload<{ include: typeof detailInclude }>;

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class BookingRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly availability: AvailabilityService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly links: Links,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  // ═════════════════════════ Site public ═════════════════════════

  /**
   * Enregistre une demande envoyée par un client (sans compte).
   * La demande est TOUJOURS créée « En attente de validation » : jamais une réservation confirmée.
   */
  async createPublic(dto: CreateBookingRequestDto, _meta: RequestMeta) {
    if (dto.website) {
      // Champ invisible rempli : envoi automatisé (robot).
      throw Errors.badRequest(
        'REQUEST_REJECTED',
        'Votre demande n’a pas pu être envoyée. Réessayez, ou contactez-nous par téléphone.',
      );
    }
    if (!normalizePhone(dto.customer.phone)) {
      throw Errors.badRequest(
        'INVALID_PHONE',
        'Indiquez un numéro de téléphone valide (ex. 514 555-1234).',
      );
    }
    const settings = await this.settings.get();
    const today = await this.settings.today();
    this.validateEventDates(dto.event, today, { allowPast: false });
    const offerings = await this.loadOfferings(dto.items, { requireActive: true });
    const items = this.buildItems(dto.items, offerings, dto.event, new Map());
    const estimate = estimateRequest(
      items.map((item) => ({
        unitPrice: item.unitPriceSnapshot,
        pricingUnit: item.pricingUnitSnapshot,
        quantity: item.quantity,
        startDate: dto.event.startDate,
        endDate: dto.event.endDate,
      })),
    );
    const token = randomBytes(32).toString('base64url');

    // La référence est tirée au hasard : en cas (très improbable) de doublon, on réessaie.
    for (let attempt = 0; ; attempt += 1) {
      try {
        const request = await this.prisma.$transaction(async (tx) => {
          const customer = await this.customers.findOrCreate(tx, dto.customer);
          const created = await tx.bookingRequest.create({
            data: {
              reference: generateReference(),
              trackingTokenHash: hashToken(token),
              customerId: customer.id,
              status: 'PENDING_REVIEW',
              eventType: dto.event.type,
              eventStartDate: toDbDate(dto.event.startDate),
              eventEndDate: toDbDate(dto.event.endDate),
              venueName: dto.event.venueName ?? null,
              venueAddress: dto.event.venueAddress ?? null,
              venueCity: dto.event.venueCity,
              guestCount: dto.event.guestCount ?? null,
              customerMessage: dto.message ?? null,
              estimatedTotal: estimate.total,
              currency: settings.currency,
              consentAt: new Date(),
              items: { create: items },
              statusChanges: { create: { fromStatus: null, toStatus: 'PENDING_REVIEW' } },
            },
            include: { items: true, customer: true },
          });

          const summary = this.summary(created);
          const business = this.business(settings);
          if (customer.email) {
            await this.notifications.enqueue(tx, {
              type: 'BOOKING_RECEIVED',
              recipient: customer.email,
              mail: bookingReceivedMail(business, summary, this.links.tracking(token)),
              bookingRequestId: created.id,
            });
          }
          const adminRecipient =
            settings.notifyEmail ?? this.config.get('ADMIN_NOTIFY_EMAIL', { infer: true });
          if (adminRecipient) {
            await this.notifications.enqueue(tx, {
              type: 'BOOKING_NEW_ADMIN',
              recipient: adminRecipient,
              mail: newRequestAdminMail(
                business,
                {
                  ...summary,
                  customerPhone: customer.phoneNormalized
                    ? formatPhone(customer.phoneNormalized)
                    : customer.phone,
                },
                this.links.adminBookingRequest(created.id),
              ),
              bookingRequestId: created.id,
            });
          }
          return created;
        });

        return {
          reference: request.reference,
          /** Jeton secret du lien de suivi : affiché une seule fois au client et envoyé par courriel. */
          trackingToken: token,
          status: request.status,
          statusLabel: BOOKING_STATUS_INFO[request.status].label,
          estimatedTotal: estimate.total,
          hasItemsOnQuote: estimate.hasItemsOnQuote,
          currency: request.currency,
          nextStep: CUSTOMER_NEXT_STEP.PENDING_REVIEW,
        };
      } catch (error) {
        if (isUniqueViolation(error) && attempt < 3) continue;
        throw error;
      }
    }
  }

  /** Suivi par le lien secret reçu par courriel. */
  async trackByToken(token: string) {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw this.trackingNotFound();
    const request = await this.prisma.bookingRequest.findUnique({
      where: { trackingTokenHash: hashToken(token) },
      include: this.trackingInclude,
    });
    if (!request) throw this.trackingNotFound();
    return this.toTrackingView(request);
  }

  /** Suivi par référence + adresse e-mail (si le lien a été perdu). */
  async trackByReference(reference: string, email: string) {
    const request = await this.prisma.bookingRequest.findUnique({
      where: { reference },
      include: this.trackingInclude,
    });
    if (
      !request ||
      !request.customer.emailNormalized ||
      request.customer.emailNormalized !== normalizeEmail(email)
    ) {
      throw this.trackingNotFound();
    }
    return this.toTrackingView(request);
  }

  private readonly trackingInclude = {
    customer: true,
    items: { select: { nameSnapshot: true, quantity: true } },
    statusChanges: { orderBy: { createdAt: 'asc' }, select: { toStatus: true, createdAt: true } },
  } satisfies Prisma.BookingRequestInclude;

  private trackingNotFound() {
    // Même réponse dans tous les cas : impossible de savoir si une référence existe.
    return new ApiError(
      HttpStatus.NOT_FOUND,
      'TRACKING_NOT_FOUND',
      'Aucune demande ne correspond à ces informations. Vérifiez la référence et l’adresse e-mail, ou utilisez le lien reçu par courriel.',
    );
  }

  /**
   * Vue publique volontairement réduite : ni téléphone, ni adresse précise,
   * ni notes internes, ni montants internes.
   */
  private async toTrackingView(
    request: Prisma.BookingRequestGetPayload<{
      include: BookingRequestsService['trackingInclude'];
    }>,
  ) {
    const settings = await this.settings.get();
    const info = BOOKING_STATUS_INFO[request.status];
    return {
      reference: request.reference,
      status: request.status,
      statusLabel: info.label,
      statusDescription: info.description,
      nextStep: CUSTOMER_NEXT_STEP[request.status],
      submittedAt: request.submittedAt.toISOString(),
      statusChangedAt: request.statusChangedAt.toISOString(),
      event: {
        type: request.eventType,
        startDate: fromDbDate(request.eventStartDate),
        endDate: fromDbDate(request.eventEndDate),
        city: request.venueCity,
      },
      items: request.items.map((item) => ({ name: item.nameSnapshot, quantity: item.quantity })),
      history: request.statusChanges.map((change) => ({
        status: change.toStatus,
        label: BOOKING_STATUS_INFO[change.toStatus].label,
        date: change.createdAt.toISOString(),
      })),
      contact: {
        customerFirstName: request.customer.fullName.split(' ')[0] ?? '',
        maskedEmail: request.customer.email ? maskEmail(request.customer.email) : null,
      },
      business: { name: settings.businessName, phone: settings.phone, email: settings.email },
    };
  }

  // ═════════════════════════ Administration ═════════════════════════

  async list(query: BookingRequestQueryDto) {
    const q = query.q?.trim();
    const phone = q ? normalizePhone(q) : null;
    const where: Prisma.BookingRequestWhereInput = {
      ...(query.status?.length ? { status: { in: query.status } } : {}),
      ...(query.from ? { eventEndDate: { gte: toDbDate(query.from) } } : {}),
      ...(query.to ? { eventStartDate: { lte: toDbDate(query.to) } } : {}),
      ...(q
        ? {
            OR: [
              { reference: { contains: q.toUpperCase() } },
              { customer: { fullName: { contains: q, mode: 'insensitive' } } },
              { customer: { emailNormalized: { contains: q.toLowerCase() } } },
              ...(phone ? [{ customer: { phoneNormalized: phone } }] : []),
              { venueCity: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.BookingRequestOrderByWithRelationInput[] =
      query.sort === 'event'
        ? [{ eventStartDate: 'asc' }, { submittedAt: 'asc' }]
        : [{ submittedAt: 'desc' }];

    const [rows, total] = await Promise.all([
      this.prisma.bookingRequest.findMany({
        where,
        orderBy,
        include: {
          customer: { select: { id: true, fullName: true, phone: true, phoneNormalized: true } },
          items: { select: { pricingUnitSnapshot: true } },
          contactLogs: { select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 },
        },
        ...skipTake(query),
      }),
      this.prisma.bookingRequest.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        reference: row.reference,
        status: row.status,
        statusLabel: BOOKING_STATUS_INFO[row.status].label,
        customer: row.customer,
        eventType: row.eventType,
        eventStartDate: fromDbDate(row.eventStartDate),
        eventEndDate: fromDbDate(row.eventEndDate),
        venueCity: row.venueCity,
        guestCount: row.guestCount,
        itemCount: row.items.length,
        estimatedTotal: row.estimatedTotal,
        hasItemsOnQuote: row.items.some((item) => item.pricingUnitSnapshot === 'ON_QUOTE'),
        currency: row.currency,
        submittedAt: row.submittedAt.toISOString(),
        statusChangedAt: row.statusChangedAt.toISOString(),
        lastContactAt: row.contactLogs[0]?.createdAt.toISOString() ?? null,
      })),
      total,
      query,
    );
  }

  /** Fiche complète : tout ce qu'il faut pour traiter la demande sur une seule page. */
  async getDetail(id: string) {
    const request = await this.prisma.bookingRequest.findUnique({
      where: { id },
      include: detailInclude,
    });
    if (!request) throw Errors.notFound('Cette demande');
    const today = await this.settings.today();

    const evaluations = await this.availability.evaluate(
      this.prisma,
      request.items.map((item) => ({
        offeringId: item.offeringId,
        quantity: item.quantity,
        startDate: fromDbDate(item.startDate),
        endDate: fromDbDate(item.endDate),
      })),
      { excludeRequestId: request.id, today },
    );
    const duplicates = await this.customers.possibleDuplicates(request.customer);
    return this.toDetailView(request, evaluations, today, duplicates);
  }

  private toDetailView(
    request: RequestWithDetails,
    evaluations: Awaited<ReturnType<AvailabilityService['evaluate']>>,
    today: string,
    possibleDuplicates: Array<{ id: string; fullName: string; email: string | null }>,
  ) {
    const days = inclusiveDayCount(
      fromDbDate(request.eventStartDate),
      fromDbDate(request.eventEndDate),
    );
    const canConfirm = BOOKING_TRANSITIONS[request.status].includes('CONFIRMED');
    return {
      id: request.id,
      reference: request.reference,
      status: request.status,
      statusLabel: BOOKING_STATUS_INFO[request.status].label,
      statusDescription: BOOKING_STATUS_INFO[request.status].description,
      version: request.version,
      allowedTransitions: BOOKING_TRANSITIONS[request.status],
      customer: {
        id: request.customer.id,
        fullName: request.customer.fullName,
        email: request.customer.email,
        phone: request.customer.phone,
        phoneNormalized: request.customer.phoneNormalized,
        phoneDisplay: request.customer.phoneNormalized
          ? formatPhone(request.customer.phoneNormalized)
          : request.customer.phone,
        organization: request.customer.organization,
        internalNotes: request.customer.internalNotes,
        /** Autres fiches avec le même téléphone : à vérifier (même personne ?). */
        possibleDuplicates,
      },
      event: {
        type: request.eventType,
        startDate: fromDbDate(request.eventStartDate),
        endDate: fromDbDate(request.eventEndDate),
        days,
        venueName: request.venueName,
        venueAddress: request.venueAddress,
        venueCity: request.venueCity,
        guestCount: request.guestCount,
        isPast: fromDbDate(request.eventEndDate) < today,
      },
      customerMessage: request.customerMessage,
      internalNotes: request.internalNotes,
      estimatedTotal: request.estimatedTotal,
      currency: request.currency,
      items: request.items.map((item) => {
        const evaluation = evaluations.find((e) => e.offeringId === item.offeringId);
        return {
          id: item.id,
          offering: item.offering,
          name: item.nameSnapshot,
          type: item.typeSnapshot,
          quantity: item.quantity,
          unitPrice: item.unitPriceSnapshot,
          pricingUnit: item.pricingUnitSnapshot,
          startDate: fromDbDate(item.startDate),
          endDate: fromDbDate(item.endDate),
          notes: item.notes,
          availability: evaluation
            ? {
                sufficient: evaluation.sufficient,
                available: evaluation.available,
                capacity: evaluation.capacity,
                messages: evaluation.messages,
              }
            : null,
        };
      }),
      /** Vrai si toutes les lignes peuvent être confirmées en l'état (hors délai de commande, laissé à l'appréciation de l'équipe). */
      canBeConfirmed:
        canConfirm &&
        evaluations.every((e) => e.issues.every((issue) => issue.code === 'LEAD_TIME')),
      history: request.statusChanges.map((change) => ({
        id: change.id,
        fromStatus: change.fromStatus,
        toStatus: change.toStatus,
        toLabel: BOOKING_STATUS_INFO[change.toStatus].label,
        note: change.note,
        phoneConfirmed: change.phoneConfirmed,
        customerNotified: change.customerNotified,
        adminName: change.admin?.name ?? null,
        createdAt: change.createdAt.toISOString(),
      })),
      contacts: request.contactLogs.map((log) => ({
        id: log.id,
        channel: log.channel,
        outcome: log.outcome,
        note: log.note,
        adminName: log.admin?.name ?? null,
        createdAt: log.createdAt.toISOString(),
      })),
      quotes: request.quotes.map((quote) => ({
        ...quote,
        validUntil: fromDbDate(quote.validUntil),
        createdAt: quote.createdAt.toISOString(),
      })),
      invoices: request.invoices.map((invoice) => ({
        ...invoice,
        issueDate: invoice.issueDate ? fromDbDate(invoice.issueDate) : null,
      })),
      notifications: request.notifications.map((n) => ({
        ...n,
        sentAt: n.sentAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
      submittedAt: request.submittedAt.toISOString(),
      consentAt: request.consentAt.toISOString(),
      anonymizedAt: request.anonymizedAt?.toISOString() ?? null,
      statusChangedAt: request.statusChangedAt.toISOString(),
    };
  }

  /** Modification après échange avec le client (dates, lieu, prestations, notes). */
  async update(id: string, dto: UpdateBookingRequestDto, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const request = await this.lockAndLoad(tx, id, dto.version);
      const editingContent = dto.event !== undefined || dto.items !== undefined;
      if (editingContent && !(OPEN_STATUSES as readonly string[]).includes(request.status)) {
        throw Errors.conflict(
          'NOT_EDITABLE',
          request.status === 'CONFIRMED'
            ? 'Cette réservation est confirmée. Pour modifier les dates ou les prestations, passez-la d’abord « En attente de réponse du client » : le matériel sera libéré jusqu’à la nouvelle confirmation.'
            : `Une demande « ${BOOKING_STATUS_INFO[request.status].label} » ne peut plus être modifiée.`,
        );
      }

      const event: EventDetailsDto = dto.event ?? {
        type: request.eventType,
        startDate: fromDbDate(request.eventStartDate),
        endDate: fromDbDate(request.eventEndDate),
        venueName: request.venueName ?? undefined,
        venueAddress: request.venueAddress ?? undefined,
        venueCity: request.venueCity,
        guestCount: request.guestCount ?? undefined,
      };
      const datesChanged =
        event.startDate !== fromDbDate(request.eventStartDate) ||
        event.endDate !== fromDbDate(request.eventEndDate);
      if (dto.event) {
        const today = await this.settings.today(tx);
        this.validateEventDates(event, today, { allowPast: !datesChanged });
      }

      const data: Prisma.BookingRequestUpdateInput = {
        version: { increment: 1 },
        ...(dto.internalNotes !== undefined ? { internalNotes: dto.internalNotes } : {}),
        ...(dto.event
          ? {
              eventType: event.type,
              eventStartDate: toDbDate(event.startDate),
              eventEndDate: toDbDate(event.endDate),
              venueName: event.venueName ?? null,
              venueAddress: event.venueAddress ?? null,
              venueCity: event.venueCity,
              guestCount: event.guestCount ?? null,
            }
          : {}),
      };

      if (dto.items || datesChanged) {
        const requested: RequestItemDto[] =
          dto.items ??
          request.items.map((item) => ({
            offeringId: item.offeringId,
            quantity: item.quantity,
            notes: item.notes ?? undefined,
          }));
        // Les prestations déjà présentes gardent leur prix d'origine ; les nouvelles prennent le prix actuel.
        const previous = new Map(request.items.map((item) => [item.offeringId, item]));
        const offerings = await this.loadOfferings(requested, {
          requireActive: true,
          allowInactive: new Set(previous.keys()),
          db: tx,
        });
        const items = this.buildItems(requested, offerings, event, previous);
        const estimate = estimateRequest(
          items.map((item) => ({
            unitPrice: item.unitPriceSnapshot,
            pricingUnit: item.pricingUnitSnapshot,
            quantity: item.quantity,
            startDate: event.startDate,
            endDate: event.endDate,
          })),
        );
        await tx.bookingItem.deleteMany({ where: { bookingRequestId: id } });
        data.items = { create: items };
        data.estimatedTotal = estimate.total;
      }

      await tx.bookingRequest.update({ where: { id }, data });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'booking.update',
          entityType: 'BookingRequest',
          entityId: id,
          details: {
            reference: request.reference,
            fields: Object.keys(dto).filter((key) => key !== 'version'),
            ...(dto.items
              ? {
                  itemsBefore: request.items.map((i) => ({
                    name: i.nameSnapshot,
                    quantity: i.quantity,
                  })),
                  itemsAfter: dto.items.map((i) => ({
                    offeringId: i.offeringId,
                    quantity: i.quantity,
                  })),
                }
              : {}),
          },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
    });
    return this.getDetail(id);
  }

  /**
   * Changement de statut. Pour une confirmation :
   * 1. la demande est verrouillée et sa version vérifiée (pas de modification simultanée) ;
   * 2. les articles concernés sont verrouillés (les confirmations concurrentes attendent leur tour) ;
   * 3. la disponibilité est recalculée sur les réservations réellement confirmées ;
   * 4. la confirmation n'est enregistrée que si tout le stock nécessaire est libre.
   */
  async changeStatus(id: string, dto: ChangeStatusDto, actor: Actor) {
    await this.prisma.$transaction(
      async (tx) => {
        const request = await this.lockAndLoad(tx, id, dto.version);
        const today = await this.settings.today(tx);
        const violation = checkTransition({
          from: request.status,
          to: dto.toStatus,
          today,
          eventStartDate: fromDbDate(request.eventStartDate),
          eventEndDate: fromDbDate(request.eventEndDate),
          note: dto.note,
          phoneConfirmed: dto.phoneConfirmed,
        });
        if (violation) {
          const status = ['REASON_REQUIRED', 'PHONE_CONFIRMATION_REQUIRED'].includes(violation.code)
            ? HttpStatus.BAD_REQUEST
            : HttpStatus.CONFLICT;
          throw new ApiError(status, violation.code, violation.message);
        }

        if (dto.toStatus === 'CONFIRMED') {
          await this.availability.lockOfferings(
            tx,
            request.items.map((item) => item.offeringId),
          );
          const results = await this.availability.evaluate(
            tx,
            request.items.map((item) => ({
              offeringId: item.offeringId,
              quantity: item.quantity,
              startDate: fromDbDate(item.startDate),
              endDate: fromDbDate(item.endDate),
            })),
            { excludeRequestId: id, today },
          );
          // Le délai minimal de commande est une recommandation : l'équipe peut l'accepter après l'appel.
          const messages = results.flatMap((result) =>
            result.issues
              .map((issue, index) => ({ issue, message: result.messages[index]! }))
              .filter(({ issue }) => issue.code !== 'LEAD_TIME')
              .map(({ message }) => message),
          );
          if (messages.length > 0) {
            throw Errors.conflict(
              'AVAILABILITY_CONFLICT',
              `Impossible de confirmer cette réservation : ${messages[0]}${messages.length > 1 ? ` (et ${messages.length - 1} autre${messages.length > 2 ? 's' : ''} problème${messages.length > 2 ? 's' : ''})` : ''}`,
              messages,
            );
          }
        }

        const notify = (dto.notifyCustomer ?? true) && Boolean(request.customer.email);
        const now = new Date();
        await tx.bookingRequest.update({
          where: { id },
          data: {
            status: dto.toStatus,
            version: { increment: 1 },
            statusChangedAt: now,
            ...(dto.toStatus === 'CONFIRMED' ? { confirmedAt: now } : {}),
            statusChanges: {
              create: {
                fromStatus: request.status,
                toStatus: dto.toStatus,
                note: dto.note ?? null,
                phoneConfirmed: dto.phoneConfirmed ?? false,
                customerNotified: notify,
                adminId: actor.adminId,
              },
            },
          },
        });
        await this.audit.log(
          {
            adminId: actor.adminId,
            action: `booking.status.${dto.toStatus.toLowerCase()}`,
            entityType: 'BookingRequest',
            entityId: id,
            details: {
              reference: request.reference,
              from: request.status,
              to: dto.toStatus,
              note: dto.note ?? null,
            },
            ipAddress: actor.ipAddress,
          },
          tx,
        );
        if (notify && request.customer.email) {
          const settings = await this.settings.get(tx);
          await this.notifications.enqueue(tx, {
            type: 'BOOKING_STATUS_CHANGED',
            recipient: request.customer.email,
            mail: statusChangedMail(
              this.business(settings),
              this.summary(request),
              dto.toStatus,
              dto.note ?? null,
              this.links.trackingLookup(request.reference),
            ),
            bookingRequestId: id,
          });
        }
      },
      { timeout: 15_000 },
    );
    return this.getDetail(id);
  }

  async addContact(id: string, dto: ContactLogDto, actor: Actor) {
    const request = await this.prisma.bookingRequest.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!request) throw Errors.notFound('Cette demande');
    const log = await this.prisma.contactLog.create({
      data: {
        bookingRequestId: id,
        channel: dto.channel,
        outcome: dto.outcome,
        note: dto.note ?? null,
        adminId: actor.adminId,
      },
      include: { admin: { select: { name: true } } },
    });
    return {
      id: log.id,
      channel: log.channel,
      outcome: log.outcome,
      note: log.note,
      adminName: log.admin?.name ?? null,
      createdAt: log.createdAt.toISOString(),
    };
  }

  // ═════════════════════════ Outils internes ═════════════════════════

  /** Verrouille la demande (FOR UPDATE) puis vérifie qu'elle n'a pas changé depuis sa lecture. */
  private async lockAndLoad(tx: Db, id: string, expectedVersion: number) {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "BookingRequest" WHERE "id" = ${id} FOR UPDATE`;
    if (locked.length === 0) throw Errors.notFound('Cette demande');
    const request = await tx.bookingRequest.findUniqueOrThrow({
      where: { id },
      include: { items: true, customer: true },
    });
    if (request.version !== expectedVersion) throw Errors.staleVersion();
    return request;
  }

  private validateEventDates(
    event: EventDetailsDto,
    today: string,
    options: { allowPast: boolean },
  ): void {
    if (event.endDate < event.startDate) {
      throw Errors.badRequest(
        'INVALID_DATES',
        'La date de fin doit être identique ou postérieure à la date de début.',
      );
    }
    if (!options.allowPast && event.startDate < today) {
      throw Errors.badRequest(
        'DATE_IN_PAST',
        'La date de l’événement est déjà passée. Choisissez une date à venir.',
      );
    }
    if (inclusiveDayCount(event.startDate, event.endDate) > MAX_EVENT_DAYS) {
      throw Errors.badRequest(
        'EVENT_TOO_LONG',
        `Un événement ne peut pas dépasser ${MAX_EVENT_DAYS} jours. Pour une location plus longue, contactez-nous directement.`,
      );
    }
    if (event.startDate > addDays(today, MAX_DAYS_AHEAD)) {
      throw Errors.badRequest(
        'DATE_TOO_FAR',
        'Les réservations sont ouvertes jusqu’à deux ans à l’avance. Contactez-nous pour une date plus lointaine.',
      );
    }
  }

  private async loadOfferings(
    items: readonly RequestItemDto[],
    options: { requireActive: boolean; allowInactive?: Set<string>; db?: Db },
  ): Promise<Map<string, Offering>> {
    const ids = items.map((item) => item.offeringId);
    if (new Set(ids).size !== ids.length) {
      throw Errors.badRequest(
        'DUPLICATE_ITEMS',
        'Une même prestation apparaît deux fois : regroupez les quantités sur une seule ligne.',
      );
    }
    const offerings = await (options.db ?? this.prisma).offering.findMany({
      where: { id: { in: ids } },
      include: { category: { select: { isActive: true } } },
    });
    const byId = new Map(offerings.map((offering) => [offering.id, offering]));
    for (const item of items) {
      const offering = byId.get(item.offeringId);
      const visible = offering && offering.isActive && (offering.category?.isActive ?? true);
      if (
        !offering ||
        (options.requireActive && !visible && !options.allowInactive?.has(item.offeringId))
      ) {
        throw Errors.badRequest(
          'OFFERING_UNAVAILABLE',
          offering
            ? `« ${offering.name} » n’est plus proposé. Retirez-le de votre demande.`
            : 'Une des prestations choisies n’existe plus. Retirez-la de votre demande.',
        );
      }
      if (item.quantity < offering.minQuantity) {
        throw Errors.badRequest(
          'QUANTITY_TOO_LOW',
          `« ${offering.name} » : la quantité minimale est de ${offering.minQuantity}.`,
        );
      }
      if (
        offering.maxQuantityPerRequest !== null &&
        item.quantity > offering.maxQuantityPerRequest
      ) {
        throw Errors.badRequest(
          'QUANTITY_TOO_HIGH',
          `« ${offering.name} » : au maximum ${offering.maxQuantityPerRequest} par demande. Contactez-nous pour une plus grande quantité.`,
        );
      }
    }
    return byId;
  }

  private buildItems(
    items: readonly RequestItemDto[],
    offerings: Map<string, Offering>,
    event: EventDetailsDto,
    previous: Map<
      string,
      { unitPriceSnapshot: number | null; pricingUnitSnapshot: Offering['pricingUnit'] }
    >,
  ) {
    return items.map((item) => {
      const offering = offerings.get(item.offeringId)!;
      const before = previous.get(item.offeringId);
      return {
        offeringId: offering.id,
        quantity: item.quantity,
        unitPriceSnapshot: before ? before.unitPriceSnapshot : offering.priceAmount,
        pricingUnitSnapshot: before ? before.pricingUnitSnapshot : offering.pricingUnit,
        nameSnapshot: offering.name,
        typeSnapshot: offering.type,
        startDate: toDbDate(event.startDate),
        endDate: toDbDate(event.endDate),
        notes: item.notes ?? null,
      };
    });
  }

  private summary(request: {
    reference: string;
    eventType: string;
    eventStartDate: Date;
    eventEndDate: Date;
    venueCity: string;
    customer: { fullName: string };
    items: Array<{ nameSnapshot: string; quantity: number }>;
  }): RequestSummary {
    return {
      reference: request.reference,
      customerName: request.customer.fullName,
      eventType: request.eventType,
      eventStartDate: fromDbDate(request.eventStartDate),
      eventEndDate: fromDbDate(request.eventEndDate),
      venueCity: request.venueCity,
      items: request.items.map((item) => ({ name: item.nameSnapshot, quantity: item.quantity })),
    };
  }

  private business(settings: { businessName: string; phone: string | null; email: string | null }) {
    return { name: settings.businessName, phone: settings.phone, email: settings.email };
  }
}
