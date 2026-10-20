import { isIsoDate } from '@chimi/shared';

/**
 * Conversion entre les dates calendaires « AAAA-MM-JJ » de l'API et les colonnes
 * PostgreSQL de type date (que Prisma représente par un Date à minuit UTC).
 */
export function toDbDate(isoDate: string): Date {
  if (!isIsoDate(isoDate)) throw new RangeError(`Date invalide : ${isoDate}`);
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function fromDbDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function fromDbDateOrNull(date: Date | null | undefined): string | null {
  return date ? fromDbDate(date) : null;
}

/**
 * Instant UTC correspondant à minuit (heure locale de l'entreprise) d'une date calendaire.
 * Ex. 2026-07-01 à Montréal (UTC−4 en été) → 2026-07-01T04:00:00.000Z.
 */
export function startOfDayInTimeZone(isoDate: string, timeZone: string): Date {
  const probe = new Date(`${isoDate}T12:00:00Z`);
  const zoneName =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(probe)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const offset = zoneName === 'GMT' ? 'Z' : zoneName.replace('GMT', '');
  return new Date(`${isoDate}T00:00:00${offset}`);
}
