import { Injectable } from '@nestjs/common';
import { addDays, fromDayNumber, toDayNumber } from '@chimi/shared';
import { fromDbDate, toDbDate } from '../../common/dates.js';
import { Errors } from '../../common/errors/errors.js';
import type { Offering } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Db } from '../../prisma/prisma.types.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  type Allocation,
  type AvailabilityResult,
  type Block,
  type CapacityProfile,
  dailyCommitment,
  describeIssue,
  evaluateDemand,
  PUBLIC_AVAILABILITY_LABELS,
  toPublicAvailability,
} from './availability.calculator.js';

/** Statuts des demandes encore ouvertes (pas encore confirmées ni clôturées). */
export const OPEN_STATUSES = ['PENDING_REVIEW', 'TO_CONTACT', 'AWAITING_CUSTOMER'] as const;

export interface DemandItem {
  offeringId: string;
  quantity: number;
  startDate: string;
  endDate: string;
}

export interface ItemAvailability extends AvailabilityResult {
  name: string;
  messages: string[];
}

export function toProfile(offering: Offering): CapacityProfile {
  const isRental = offering.type === 'RENTAL';
  return {
    offeringId: offering.id,
    name: offering.name,
    kind: offering.type,
    capacity: (isRental ? offering.stockQuantity : offering.dailyCapacity) ?? 0,
    bufferBeforeDays: isRental ? offering.turnaroundDays : offering.setupDays,
    bufferAfterDays: isRental ? offering.turnaroundDays : offering.teardownDays,
    leadTimeDays: offering.leadTimeDays,
    bookable: offering.isActive && (!isRental || offering.itemStatus === 'AVAILABLE'),
  };
}

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Verrouille les lignes du catalogue concernées jusqu'à la fin de la transaction.
   * Tri par identifiant : deux transactions verrouillent toujours dans le même ordre (pas d'interblocage).
   * Deux confirmations qui touchent les mêmes articles sont ainsi traitées l'une après l'autre.
   */
  async lockOfferings(tx: Db, offeringIds: readonly string[]): Promise<void> {
    const ids = [...new Set(offeringIds)].sort();
    if (ids.length === 0) return;
    await tx.$queryRaw`SELECT "id" FROM "Offering" WHERE "id" = ANY(${ids}::text[]) ORDER BY "id" FOR UPDATE`;
  }

  /**
   * Évalue chaque ligne d'une demande par rapport aux réservations CONFIRMÉES.
   * `excludeRequestId` : la demande examinée ne doit pas se compter elle-même.
   */
  async evaluate(
    db: Db,
    items: readonly DemandItem[],
    options: { excludeRequestId?: string; today?: string } = {},
  ): Promise<ItemAvailability[]> {
    if (items.length === 0) return [];
    const today = options.today ?? (await this.settings.today(db));
    const offerings = await db.offering.findMany({
      where: { id: { in: [...new Set(items.map((item) => item.offeringId))] } },
    });
    const byId = new Map(offerings.map((offering) => [offering.id, offering]));

    const profiles = offerings.map(toProfile);
    const maxBuffer = Math.max(
      0,
      ...profiles.map((p) => Math.max(p.bufferBeforeDays, p.bufferAfterDays)),
    );
    const windowStart = addDays(
      items.reduce(
        (min, item) => (item.startDate < min ? item.startDate : min),
        items[0]!.startDate,
      ),
      -2 * maxBuffer,
    );
    const windowEnd = addDays(
      items.reduce((max, item) => (item.endDate > max ? item.endDate : max), items[0]!.endDate),
      2 * maxBuffer,
    );

    // Requêtes successives (et non en parallèle) : `db` peut être une transaction,
    // qui n'utilise qu'une seule connexion.
    const allocations = await this.confirmedAllocations(
      db,
      [...byId.keys()],
      windowStart,
      windowEnd,
      options.excludeRequestId,
    );
    const blocks = await this.blocks(db, [...byId.keys()], windowStart, windowEnd);

    return items.map((item) => {
      const offering = byId.get(item.offeringId);
      if (!offering) throw Errors.notFound('Un des éléments demandés');
      const profile = toProfile(offering);
      const result = evaluateDemand(
        profile,
        item,
        allocations.get(item.offeringId) ?? [],
        blocks,
        today,
      );
      return {
        ...result,
        name: offering.name,
        messages: result.issues.map((issue) => describeIssue(offering.name, issue)),
      };
    });
  }

  /** Indication pour le site public : jamais de quantité exacte. */
  async publicCheck(items: readonly DemandItem[]) {
    const active = await this.prisma.offering.findMany({
      where: { id: { in: items.map((item) => item.offeringId) }, isActive: true },
      select: { id: true },
    });
    const activeIds = new Set(active.map((offering) => offering.id));
    const known = items.filter((item) => activeIds.has(item.offeringId));
    const results = await this.evaluate(this.prisma, known);
    return {
      notice:
        'Disponibilité indicative : votre réservation n’est confirmée qu’après un échange téléphonique avec notre équipe.',
      items: items.map((item) => {
        const result = results.find((r) => r.offeringId === item.offeringId);
        const status = result ? toPublicAvailability(result) : 'UNAVAILABLE';
        return { offeringId: item.offeringId, status, label: PUBLIC_AVAILABILITY_LABELS[status] };
      }),
    };
  }

  /** Calendrier d'un article : capacité, quantité confirmée et quantité demandée (non confirmée) par jour. */
  async calendar(offeringId: string, from: string, to: string) {
    const offering = await this.prisma.offering.findUnique({ where: { id: offeringId } });
    if (!offering) throw Errors.notFound('Cet élément du catalogue');
    if (toDayNumber(to) - toDayNumber(from) > 92) {
      throw Errors.badRequest('RANGE_TOO_LONG', 'Affichez au maximum trois mois à la fois.');
    }
    const profile = toProfile(offering);
    const range = { start: toDayNumber(from), end: toDayNumber(to) };
    const margin = Math.max(profile.bufferBeforeDays, profile.bufferAfterDays);
    const windowStart = addDays(from, -margin);
    const windowEnd = addDays(to, margin);

    const [confirmed, pending, blocks] = await Promise.all([
      this.confirmedAllocations(this.prisma, [offeringId], windowStart, windowEnd),
      this.allocationsByStatus(this.prisma, [offeringId], windowStart, windowEnd, [
        ...OPEN_STATUSES,
      ]),
      this.blocks(this.prisma, [offeringId], from, to),
    ]);
    const committed = dailyCommitment(profile, confirmed.get(offeringId) ?? [], range);
    const requested = dailyCommitment(profile, pending.get(offeringId) ?? [], range);

    return {
      offering: { id: offering.id, name: offering.name, type: offering.type },
      capacity: profile.capacity,
      days: [...committed.entries()].map(([day, confirmedUnits]) => {
        const date = fromDayNumber(day);
        return {
          date,
          capacity: profile.capacity,
          confirmed: confirmedUnits,
          requestedNotConfirmed: requested.get(day) ?? 0,
          available: Math.max(0, profile.capacity - confirmedUnits),
          blocked: blocks.some((block) => block.startDate <= date && date <= block.endDate),
        };
      }),
    };
  }

  /** Quantité engagée (réservations confirmées) aujourd'hui ou à une date donnée, par article. */
  async committedOn(offeringIds: readonly string[], date: string): Promise<Map<string, number>> {
    const offerings = await this.prisma.offering.findMany({
      where: { id: { in: [...offeringIds] } },
    });
    const maxBuffer = Math.max(
      0,
      ...offerings.map((o) => Math.max(o.turnaroundDays, o.setupDays, o.teardownDays)),
    );
    const allocations = await this.confirmedAllocations(
      this.prisma,
      [...offeringIds],
      addDays(date, -maxBuffer),
      addDays(date, maxBuffer),
    );
    const day = toDayNumber(date);
    return new Map(
      offerings.map((offering) => {
        const perDay = dailyCommitment(toProfile(offering), allocations.get(offering.id) ?? [], {
          start: day,
          end: day,
        });
        return [offering.id, perDay.get(day) ?? 0];
      }),
    );
  }

  /**
   * Conflits à résoudre :
   * - demandes ouvertes qui ne pourraient pas être confirmées en l'état ;
   * - réservations confirmées qui dépassent désormais la capacité (stock réduit après coup, par ex.).
   */
  async findConflicts() {
    const today = await this.settings.today();
    const openRequests = await this.prisma.bookingRequest.findMany({
      where: { status: { in: [...OPEN_STATUSES] }, eventEndDate: { gte: toDbDate(today) } },
      include: { items: true, customer: { select: { fullName: true } } },
      orderBy: { eventStartDate: 'asc' },
      take: 200,
    });

    const requestConflicts = [];
    for (const request of openRequests) {
      const results = await this.evaluate(
        this.prisma,
        request.items.map((item) => ({
          offeringId: item.offeringId,
          quantity: item.quantity,
          startDate: fromDbDate(item.startDate),
          endDate: fromDbDate(item.endDate),
        })),
        { excludeRequestId: request.id, today },
      );
      const problems = results.filter((r) => r.issues.some((i) => i.code !== 'LEAD_TIME'));
      if (problems.length > 0) {
        requestConflicts.push({
          kind: 'REQUEST_CANNOT_BE_CONFIRMED' as const,
          bookingRequestId: request.id,
          reference: request.reference,
          customerName: request.customer.fullName,
          eventStartDate: fromDbDate(request.eventStartDate),
          messages: problems.flatMap((p) => p.messages),
        });
      }
    }

    const overbooked = await this.findOverbookedConfirmed(today);
    return [...overbooked, ...requestConflicts];
  }

  private async findOverbookedConfirmed(today: string) {
    const horizon = addDays(today, 366);
    const items = await this.prisma.bookingItem.findMany({
      where: {
        bookingRequest: { status: 'CONFIRMED' },
        endDate: { gte: toDbDate(today) },
        startDate: { lte: toDbDate(horizon) },
      },
      select: { offeringId: true },
      distinct: ['offeringId'],
    });
    const offeringIds = items.map((item) => item.offeringId);
    if (offeringIds.length === 0) return [];
    const offerings = await this.prisma.offering.findMany({ where: { id: { in: offeringIds } } });
    const allocations = await this.confirmedAllocations(this.prisma, offeringIds, today, horizon);

    const conflicts = [];
    for (const offering of offerings) {
      const profile = toProfile(offering);
      const perDay = dailyCommitment(profile, allocations.get(offering.id) ?? [], {
        start: toDayNumber(today),
        end: toDayNumber(horizon),
      });
      const overDays = [...perDay.entries()].filter(([, units]) => units > profile.capacity);
      if (overDays.length > 0) {
        const [firstDay, units] = overDays[0]!;
        conflicts.push({
          kind: 'CONFIRMED_OVER_CAPACITY' as const,
          offeringId: offering.id,
          offeringName: offering.name,
          firstDate: fromDayNumber(firstDay),
          messages: [
            `« ${offering.name} » : ${units} réservé${units > 1 ? 's' : ''} le ${fromDayNumber(firstDay)} pour une capacité de ${profile.capacity}. Vérifiez le stock ou contactez un client.`,
          ],
        });
      }
    }
    return conflicts;
  }

  private confirmedAllocations(
    db: Db,
    offeringIds: string[],
    from: string,
    to: string,
    excludeRequestId?: string,
  ): Promise<Map<string, Allocation[]>> {
    return this.allocationsByStatus(db, offeringIds, from, to, ['CONFIRMED'], excludeRequestId);
  }

  private async allocationsByStatus(
    db: Db,
    offeringIds: string[],
    from: string,
    to: string,
    statuses: Array<'CONFIRMED' | (typeof OPEN_STATUSES)[number]>,
    excludeRequestId?: string,
  ): Promise<Map<string, Allocation[]>> {
    const rows = await db.bookingItem.findMany({
      where: {
        offeringId: { in: offeringIds },
        startDate: { lte: toDbDate(to) },
        endDate: { gte: toDbDate(from) },
        bookingRequest: {
          status: { in: statuses },
          ...(excludeRequestId ? { id: { not: excludeRequestId } } : {}),
        },
      },
      select: {
        offeringId: true,
        bookingRequestId: true,
        startDate: true,
        endDate: true,
        quantity: true,
      },
    });
    const map = new Map<string, Allocation[]>();
    for (const row of rows) {
      const list = map.get(row.offeringId) ?? [];
      list.push({
        requestId: row.bookingRequestId,
        startDate: fromDbDate(row.startDate),
        endDate: fromDbDate(row.endDate),
        quantity: row.quantity,
      });
      map.set(row.offeringId, list);
    }
    return map;
  }

  private async blocks(db: Db, offeringIds: string[], from: string, to: string): Promise<Block[]> {
    const rows = await db.availabilityBlock.findMany({
      where: {
        OR: [{ offeringId: null }, { offeringId: { in: offeringIds } }],
        startDate: { lte: toDbDate(to) },
        endDate: { gte: toDbDate(from) },
      },
    });
    return rows.map((row) => ({
      offeringId: row.offeringId,
      startDate: fromDbDate(row.startDate),
      endDate: fromDbDate(row.endDate),
      reason: row.reason,
    }));
  }

  // ───────────── Périodes d'indisponibilité ─────────────

  async listBlocks(from?: string) {
    const rows = await this.prisma.availabilityBlock.findMany({
      where: from ? { endDate: { gte: toDbDate(from) } } : {},
      include: { offering: { select: { name: true } } },
      orderBy: { startDate: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      offeringId: row.offeringId,
      offeringName: row.offering?.name ?? null,
      startDate: fromDbDate(row.startDate),
      endDate: fromDbDate(row.endDate),
      reason: row.reason,
    }));
  }

  async createBlock(input: {
    offeringId?: string | null;
    startDate: string;
    endDate: string;
    reason: string;
  }) {
    if (input.endDate < input.startDate) {
      throw Errors.badRequest('INVALID_DATES', 'La date de fin doit être après la date de début.');
    }
    if (input.offeringId) {
      const exists = await this.prisma.offering.count({ where: { id: input.offeringId } });
      if (!exists) throw Errors.notFound('Cet élément du catalogue');
    }
    return this.prisma.availabilityBlock.create({
      data: {
        offeringId: input.offeringId ?? null,
        startDate: toDbDate(input.startDate),
        endDate: toDbDate(input.endDate),
        reason: input.reason,
      },
    });
  }

  async deleteBlock(id: string): Promise<void> {
    const deleted = await this.prisma.availabilityBlock.deleteMany({ where: { id } });
    if (deleted.count === 0) throw Errors.notFound('Cette période d’indisponibilité');
  }
}
