import { describe, expect, it } from 'vitest';
import { maskEmail, normalizeEmail, normalizePhone, formatPhone, phoneHref } from './contact.js';
import {
  addDays,
  formatDateLong,
  formatDateRange,
  inclusiveDayCount,
  isIsoDate,
  todayInTimeZone,
  toDayNumber,
} from './dates.js';
import { estimateLine, estimateRequest } from './pricing.js';

describe('dates calendaires', () => {
  it('valide le format AAAA-MM-JJ et les dates réelles', () => {
    expect(isIsoDate('2026-06-13')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('13/06/2026')).toBe(false);
    expect(isIsoDate(20260613)).toBe(false);
  });

  it('calcule des écarts de jours sans effet de fuseau ni d’heure d’été', () => {
    // Passage à l'heure d'été au Québec : 8 mars 2026
    expect(inclusiveDayCount('2026-03-07', '2026-03-09')).toBe(3);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(toDayNumber('1970-01-02')).toBe(1);
  });

  it('donne la date du jour dans le fuseau de l’entreprise', () => {
    // 2 h du matin UTC le 20 octobre = encore le 19 octobre à Montréal
    const now = new Date('2026-10-20T02:00:00Z');
    expect(todayInTimeZone('America/Toronto', now)).toBe('2026-10-19');
    expect(todayInTimeZone('UTC', now)).toBe('2026-10-20');
  });

  it('formate une période lisible', () => {
    expect(formatDateRange('2026-06-13', '2026-06-13')).toBe('13 juin 2026');
    expect(formatDateRange('2026-06-12', '2026-06-14')).toBe('du 12 juin 2026 au 14 juin 2026');
    expect(formatDateRange('2026-07-01', '2026-07-05')).toBe(
      'du 1er juillet 2026 au 5 juillet 2026',
    );
    expect(formatDateLong('2026-11-01')).toBe('dimanche 1er novembre 2026');
    expect(formatDateRange('2026-11-11', '2026-11-11')).toBe('11 novembre 2026');
  });
});

describe('estimation des prix', () => {
  const period = { startDate: '2026-06-12', endDate: '2026-06-14' }; // 3 jours

  it('multiplie par le nombre de jours pour la location à la journée', () => {
    expect(
      estimateLine({ unitPrice: 350, pricingUnit: 'PER_ITEM_PER_DAY', quantity: 100, ...period }),
    ).toEqual({ amount: 105_000, billedDays: 3 });
  });

  it('ne multiplie pas par les jours pour un forfait', () => {
    expect(
      estimateLine({ unitPrice: 65_000, pricingUnit: 'PER_EVENT', quantity: 1, ...period }),
    ).toEqual({ amount: 65_000, billedDays: 1 });
  });

  it('signale les prestations sur devis sans inventer de prix', () => {
    const estimate = estimateRequest([
      { unitPrice: 1_000, pricingUnit: 'PER_ITEM', quantity: 2, ...period },
      { unitPrice: null, pricingUnit: 'ON_QUOTE', quantity: 1, ...period },
    ]);
    expect(estimate).toEqual({ total: 2_000, hasItemsOnQuote: true });
  });
});

describe('coordonnées', () => {
  it('normalise les téléphones nord-américains en E.164', () => {
    expect(normalizePhone('(514) 555-1234')).toBe('+15145551234');
    expect(normalizePhone('1-514-555-1234')).toBe('+15145551234');
    expect(normalizePhone('+1 514 555 1234')).toBe('+15145551234');
    expect(normalizePhone('514.555.1234 poste 22')).toBe('+15145551234');
    expect(normalizePhone('+33 6 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('0033 6 12 34 56 78')).toBe('+33612345678');
  });

  it('rejette les numéros inutilisables', () => {
    expect(normalizePhone('12')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });

  it('construit un lien d’appel au format international', () => {
    expect(phoneHref('514 555-0100')).toBe('tel:+15145550100');
    expect(phoneHref('+15145551234')).toBe('tel:+15145551234');
  });

  it('formate et masque pour l’affichage', () => {
    expect(formatPhone('+15145551234')).toBe('514 555-1234');
    expect(maskEmail('camille.tremblay@example.com')).toBe('c***@example.com');
    expect(normalizeEmail('  Camille@Example.COM ')).toBe('camille@example.com');
    expect(normalizeEmail('   ')).toBeNull();
  });
});
