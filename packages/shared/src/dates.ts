/**
 * Dates calendaires (jours sans heure) au format ISO « AAAA-MM-JJ ».
 * Les événements se réservent à la journée : on évite ainsi tout décalage de fuseau horaire.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return date.toISOString().slice(0, 10) === value;
}

/** Numéro de jour depuis le 1970-01-01 (permet des calculs simples d'intervalles). */
export function toDayNumber(isoDate: string): number {
  if (!isIsoDate(isoDate)) throw new RangeError(`Date invalide : ${isoDate}`);
  return Date.parse(`${isoDate}T00:00:00Z`) / MS_PER_DAY;
}

export function fromDayNumber(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  return fromDayNumber(toDayNumber(isoDate) + days);
}

/** Nombre de jours d'une période inclusive : du 12 au 14 = 3 jours. */
export function inclusiveDayCount(start: string, end: string): number {
  return toDayNumber(end) - toDayNumber(start) + 1;
}

/** Date du jour dans le fuseau de l'entreprise (ex. America/Toronto). */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  // Le format suédois produit directement « AAAA-MM-JJ ».
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** En français, le premier jour du mois s'écrit « 1er » (« 1er juillet »). */
function firstOfMonth(text: string): string {
  return text.replace(/(^|\s)1 (?=\p{L})/gu, '$11er ');
}

/** « samedi 13 juin 2026 » */
export function formatDateLong(isoDate: string, locale = 'fr-CA'): string {
  return firstOfMonth(
    new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${isoDate}T00:00:00Z`)),
  );
}

/** « 13 juin 2026 » ou « du 12 au 14 juin 2026 » */
export function formatDateRange(start: string, end: string, locale = 'fr-CA'): string {
  const format = (iso: string) =>
    firstOfMonth(
      new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${iso}T00:00:00Z`)),
    );
  return start === end ? format(start) : `du ${format(start)} au ${format(end)}`;
}
