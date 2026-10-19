import { fromDbDate, startOfDayInTimeZone, toDbDate } from './dates.js';

describe('dates', () => {
  it('convertit les dates calendaires sans décalage', () => {
    expect(fromDbDate(toDbDate('2026-06-13'))).toBe('2026-06-13');
    expect(() => toDbDate('2026-02-30')).toThrow(RangeError);
  });

  it('calcule minuit à Montréal en heure d’été et en heure normale', () => {
    expect(startOfDayInTimeZone('2026-07-01', 'America/Toronto').toISOString()).toBe(
      '2026-07-01T04:00:00.000Z',
    );
    expect(startOfDayInTimeZone('2026-01-15', 'America/Toronto').toISOString()).toBe(
      '2026-01-15T05:00:00.000Z',
    );
    expect(startOfDayInTimeZone('2026-01-15', 'UTC').toISOString()).toBe(
      '2026-01-15T00:00:00.000Z',
    );
  });
});
