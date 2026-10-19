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
