import {
  formatDateLong,
  formatDateRange,
  formatMoney,
  PRICING_UNIT_LABELS,
  type PricingUnit,
} from '@chimi/shared';

export { formatDateLong, formatDateRange };

/** « 3,50 $ par article et par jour » ou « Sur devis ». */
export function formatPrice(amount: number | null, unit: PricingUnit, currency = 'CAD'): string {
  if (unit === 'ON_QUOTE' || amount === null) return 'Sur devis';
  return `${formatMoney(amount, currency)} ${PRICING_UNIT_LABELS[unit]}`;
}

export function money(amount: number, currency = 'CAD'): string {
  return formatMoney(amount, currency);
}

/** « 19 octobre 2026 à 14 h 05 » */
export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('fr-CA', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'America/Toronto',
  }).format(new Date(iso));
}

/** Date du jour au format AAAA-MM-JJ (fuseau de l'entreprise). */
export function todayIso(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Toronto' }).format(new Date());
}
