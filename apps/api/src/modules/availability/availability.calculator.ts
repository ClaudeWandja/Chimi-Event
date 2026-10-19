import { formatDateRange, fromDayNumber, toDayNumber } from '@chimi/shared';

const day = (iso: string) => formatDateRange(iso, iso);

/**
 * Moteur de disponibilité : fonctions pures, sans accès à la base, entièrement testées.
 *
 * Principe : une réservation « occupe » une ressource pendant sa période élargie
 * des marges de préparation (avant) et de retour/démontage (après). La quantité engagée
 * un jour donné est la somme des occupations de ce jour. Une nouvelle demande est
 * possible si, sur chaque jour de SA période élargie, il reste assez de capacité.
 * On prend donc le maximum journalier (deux locations qui ne se chevauchent pas ne se gênent pas).
 */

export type ResourceKind = 'RENTAL' | 'SERVICE';

export interface CapacityProfile {
  offeringId: string;
  name: string;
  kind: ResourceKind;
  /** Stock total (matériel) ou nombre d'événements simultanés par jour (prestation). */
  capacity: number;
  bufferBeforeDays: number;
  bufferAfterDays: number;
  leadTimeDays: number;
  /** Offre active et (pour le matériel) en état d'être louée. */
  bookable: boolean;
}

export interface Allocation {
  requestId: string;
  startDate: string;
  endDate: string;
  quantity: number;
}

export interface Block {
  /** Nul : fermeture de toute l'entreprise. */
  offeringId: string | null;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface DemandInput {
  startDate: string;
  endDate: string;
  quantity: number;
}

export type AvailabilityIssue =
  | { code: 'NOT_BOOKABLE' }
  | { code: 'BLOCKED'; reason: string; startDate: string; endDate: string }
  | { code: 'LEAD_TIME'; leadTimeDays: number }
  | { code: 'INSUFFICIENT'; available: number; requested: number; peakDate: string };

export interface AvailabilityResult {
  offeringId: string;
  capacity: number;
  /** Plus forte quantité déjà engagée sur la période (élargie des marges). */
  peakCommitted: number;
  /** Capacité restante au pire jour de la période. */
  available: number;
  /** Unités nécessaires (quantité pour le matériel, 1 événement pour une prestation). */
  required: number;
  sufficient: boolean;
  issues: AvailabilityIssue[];
}

interface DayRange {
  start: number;
  end: number;
}

function occupancy(profile: CapacityProfile, startDate: string, endDate: string): DayRange {
  return {
    start: toDayNumber(startDate) - profile.bufferBeforeDays,
    end: toDayNumber(endDate) + profile.bufferAfterDays,
  };
}

function overlaps(a: DayRange, b: DayRange): boolean {
  return a.start <= b.end && b.start <= a.end;
}

/** Unités consommées par une réservation : quantité (matériel) ou 1 événement (prestation). */
export function unitsFor(profile: CapacityProfile, quantity: number): number {
  return profile.kind === 'RENTAL' ? quantity : 1;
}

/** Quantité engagée jour par jour sur une plage (calendrier de l'administration). */
export function dailyCommitment(
  profile: CapacityProfile,
  allocations: readonly Allocation[],
  range: DayRange,
): Map<number, number> {
  const perDay = new Map<number, number>();
  for (let day = range.start; day <= range.end; day += 1) perDay.set(day, 0);
  for (const allocation of allocations) {
    const occupied = occupancy(profile, allocation.startDate, allocation.endDate);
    const from = Math.max(occupied.start, range.start);
    const to = Math.min(occupied.end, range.end);
    for (let day = from; day <= to; day += 1) {
      perDay.set(day, (perDay.get(day) ?? 0) + unitsFor(profile, allocation.quantity));
    }
  }
  return perDay;
}

export function evaluateDemand(
  profile: CapacityProfile,
  demand: DemandInput,
  allocations: readonly Allocation[],
  blocks: readonly Block[],
  today: string,
): AvailabilityResult {
  const window = occupancy(profile, demand.startDate, demand.endDate);
  const issues: AvailabilityIssue[] = [];
  const required = unitsFor(profile, demand.quantity);

  if (!profile.bookable) issues.push({ code: 'NOT_BOOKABLE' });

  for (const block of blocks) {
    if (block.offeringId !== null && block.offeringId !== profile.offeringId) continue;
    // Une fermeture bloque les jours de l'événement ; elle ne bloque pas les marges
    // de préparation, sauf pour une prestation qui doit être installée sur place.
    const blockRange = { start: toDayNumber(block.startDate), end: toDayNumber(block.endDate) };
    const eventRange =
      profile.kind === 'SERVICE'
        ? window
        : { start: toDayNumber(demand.startDate), end: toDayNumber(demand.endDate) };
    if (overlaps(blockRange, eventRange)) {
      issues.push({
        code: 'BLOCKED',
        reason: block.reason,
        startDate: block.startDate,
        endDate: block.endDate,
      });
    }
  }

  if (toDayNumber(demand.startDate) - toDayNumber(today) < profile.leadTimeDays) {
    issues.push({ code: 'LEAD_TIME', leadTimeDays: profile.leadTimeDays });
  }

  const perDay = dailyCommitment(profile, allocations, window);
  let peakCommitted = 0;
  let peakDay = window.start;
  for (const [day, committed] of perDay) {
    if (committed > peakCommitted) {
      peakCommitted = committed;
      peakDay = day;
    }
  }
  const available = Math.max(0, profile.capacity - peakCommitted);
  if (available < required) {
    issues.push({
      code: 'INSUFFICIENT',
      available,
      requested: required,
      peakDate: fromDayNumber(peakDay),
    });
  }

  return {
    offeringId: profile.offeringId,
    capacity: profile.capacity,
    peakCommitted,
    available,
    required,
    sufficient: issues.length === 0,
    issues,
  };
}

/** Message compréhensible pour l'administration. */
export function describeIssue(profileName: string, issue: AvailabilityIssue): string {
  switch (issue.code) {
    case 'NOT_BOOKABLE':
      return `« ${profileName} » n’est pas réservable actuellement (désactivé ou en entretien).`;
    case 'BLOCKED':
      return `« ${profileName} » est indisponible ${formatDateRange(issue.startDate, issue.endDate).replace(/^(\d)/, 'le $1')} : ${issue.reason}.`;
    case 'LEAD_TIME':
      return `« ${profileName} » doit être commandé au moins ${issue.leadTimeDays} jour(s) à l’avance.`;
    case 'INSUFFICIENT':
      return issue.available === 0
        ? `« ${profileName} » : plus aucune disponibilité autour du ${day(issue.peakDate)} (${issue.requested} demandé${issue.requested > 1 ? 's' : ''}).`
        : `« ${profileName} » : il ne reste que ${issue.available} disponible${issue.available > 1 ? 's' : ''} autour du ${day(issue.peakDate)}, alors que ${issue.requested} ${issue.requested > 1 ? 'sont demandés' : 'est demandé'}.`;
  }
}

export type PublicAvailability = 'AVAILABLE' | 'LIMITED' | 'TO_CONFIRM' | 'UNAVAILABLE';

/**
 * Indication donnée au client : jamais le stock exact, seulement une tendance.
 * La disponibilité n'est garantie qu'après validation par l'entreprise.
 */
export function toPublicAvailability(result: AvailabilityResult): PublicAvailability {
  if (result.issues.some((issue) => issue.code === 'NOT_BOOKABLE' || issue.code === 'BLOCKED')) {
    return 'UNAVAILABLE';
  }
  if (!result.sufficient) return 'TO_CONFIRM';
  const remainingAfter = result.available - result.required;
  return remainingAfter < Math.max(1, Math.ceil(result.capacity * 0.2)) ? 'LIMITED' : 'AVAILABLE';
}

export const PUBLIC_AVAILABILITY_LABELS: Record<PublicAvailability, string> = {
  AVAILABLE: 'Disponible à ces dates',
  LIMITED: 'Disponibilité limitée à ces dates',
  TO_CONFIRM: 'À confirmer avec notre équipe',
  UNAVAILABLE: 'Indisponible à ces dates',
};
