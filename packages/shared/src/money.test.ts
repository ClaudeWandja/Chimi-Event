import { describe, expect, it } from 'vitest';
import {
  computeTotals,
  currencyFractionDigits,
  formatMoney,
  formatRate,
  type TaxInput,
} from './money.js';

const TPS: TaxInput = { code: 'TPS', label: 'TPS', ratePerMillion: 50_000 };
const TVQ: TaxInput = { code: 'TVQ', label: 'TVQ', ratePerMillion: 99_750 };
const normalize = (value: string) => value.replace(/\s/g, ' ');

describe('computeTotals', () => {
  it('applique la TPS et la TVQ séparément sur le même montant (Québec)', () => {
    const totals = computeTotals({
      lines: [
        { quantity: 100, unitPrice: 350 }, // 100 chaises à 3,50 $
        { quantity: 1, unitPrice: 65_000 }, // décoration à 650 $
      ],
      discountType: 'NONE',
      discountValue: 0,
      taxes: [TPS, TVQ],
    });
    expect(totals.subtotal).toBe(100_000);
    expect(totals.taxes.map((t) => [t.code, t.amount])).toEqual([
      ['TPS', 5_000],
      ['TVQ', 9_975],
    ]);
    expect(totals.taxTotal).toBe(14_975);
    expect(totals.total).toBe(114_975);
  });

  it('n’applique pas la TVQ sur la TPS (pas de taxe sur taxe)', () => {
    const totals = computeTotals({
      lines: [{ quantity: 1, unitPrice: 10_000 }],
      discountType: 'NONE',
      discountValue: 0,
      taxes: [TPS, TVQ],
    });
    // 9,975 % de 100 $ = 9,975 $ → 9,98 $ (et non 9,975 % de 105 $)
    expect(totals.taxes[1]?.amount).toBe(998);
    expect(totals.total).toBe(11_498);
  });

  it('arrondit chaque taxe au cent le plus proche', () => {
    // 19,99 $ : TPS 0,9995 → 1,00 $ ; TVQ 1,994 → 1,99 $
    const totals = computeTotals({
      lines: [{ quantity: 1, unitPrice: 1_999 }],
      discountType: 'NONE',
      discountValue: 0,
      taxes: [TPS, TVQ],
    });
    expect(totals.taxes.map((t) => t.amount)).toEqual([100, 199]);
  });

  it('applique une réduction en pourcentage avant les taxes', () => {
    const totals = computeTotals({
      lines: [{ quantity: 1, unitPrice: 10_000 }],
      discountType: 'PERCENT',
      discountValue: 1000,
      taxes: [TPS],
    });
    expect(totals.discountTotal).toBe(1_000);
    expect(totals.taxableAmount).toBe(9_000);
    expect(totals.taxTotal).toBe(450);
    expect(totals.total).toBe(9_450);
  });

  it('plafonne une réduction en montant au sous-total', () => {
    const totals = computeTotals({
      lines: [{ quantity: 2, unitPrice: 500 }],
      discountType: 'AMOUNT',
      discountValue: 5_000,
      taxes: [TPS, TVQ],
    });
    expect(totals.discountTotal).toBe(1_000);
    expect(totals.total).toBe(0);
  });

  it('fonctionne sans taxe (entreprise non inscrite aux fichiers de taxes)', () => {
    const totals = computeTotals({
      lines: [{ quantity: 3, unitPrice: 1_000 }],
      discountType: 'NONE',
      discountValue: 0,
      taxes: [],
    });
    expect(totals.taxes).toEqual([]);
    expect(totals.total).toBe(3_000);
  });

  it('refuse les quantités négatives ou décimales', () => {
    const base = { discountType: 'NONE', discountValue: 0, taxes: [] } as const;
    expect(() => computeTotals({ ...base, lines: [{ quantity: -1, unitPrice: 10 }] })).toThrow(
      RangeError,
    );
    expect(() => computeTotals({ ...base, lines: [{ quantity: 1.5, unitPrice: 10 }] })).toThrow(
      RangeError,
    );
  });

  it('refuse une réduction supérieure à 100 % et un taux de taxe invalide', () => {
    const lines = [{ quantity: 1, unitPrice: 100 }];
    expect(() =>
      computeTotals({ lines, discountType: 'PERCENT', discountValue: 10_001, taxes: [] }),
    ).toThrow(RangeError);
    expect(() =>
      computeTotals({
        lines,
        discountType: 'NONE',
        discountValue: 0,
        taxes: [{ ...TVQ, ratePerMillion: 9.975 }],
      }),
    ).toThrow(RangeError);
  });
});

describe('formatage', () => {
  it('connaît les décimales des devises', () => {
    expect(currencyFractionDigits('CAD')).toBe(2);
    expect(currencyFractionDigits('XAF')).toBe(0);
  });

  it('formate les montants en dollars canadiens à la québécoise', () => {
    expect(normalize(formatMoney(123_456))).toBe('1 234,56 $');
  });

  it('affiche les taux exacts', () => {
    expect(normalize(formatRate(99_750))).toBe('9,975 %');
    expect(normalize(formatRate(50_000))).toBe('5 %');
  });
});
