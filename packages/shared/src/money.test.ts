import { describe, expect, it } from 'vitest';
import { computeTotals, currencyFractionDigits, formatMoney } from './money.js';

describe('computeTotals', () => {
  it('calcule sous-total, taxe et total sans réduction', () => {
    const totals = computeTotals({
      lines: [
        { quantity: 100, unitPrice: 250 }, // 100 chaises à 2,50 €
        { quantity: 1, unitPrice: 45_000 }, // décoration à 450 €
      ],
      discountType: 'NONE',
      discountValue: 0,
      taxRateBps: 2000,
    });
    expect(totals.lineTotals).toEqual([25_000, 45_000]);
    expect(totals.subtotal).toBe(70_000);
    expect(totals.taxTotal).toBe(14_000);
    expect(totals.total).toBe(84_000);
  });

  it('applique une réduction en pourcentage avant la taxe', () => {
    const totals = computeTotals({
      lines: [{ quantity: 1, unitPrice: 10_000 }],
      discountType: 'PERCENT',
      discountValue: 1000,
      taxRateBps: 2000,
    });
    expect(totals.discountTotal).toBe(1_000);
    expect(totals.taxableAmount).toBe(9_000);
    expect(totals.taxTotal).toBe(1_800);
    expect(totals.total).toBe(10_800);
  });

  it('plafonne une réduction en montant au sous-total', () => {
    const totals = computeTotals({
      lines: [{ quantity: 2, unitPrice: 500 }],
      discountType: 'AMOUNT',
      discountValue: 5_000,
      taxRateBps: 2000,
    });
    expect(totals.discountTotal).toBe(1_000);
    expect(totals.total).toBe(0);
  });

  it('arrondit la taxe au plus proche (demi vers le haut)', () => {
    // 19,25 % de 1 001 = 192,6925 → 193
    const totals = computeTotals({
      lines: [{ quantity: 1, unitPrice: 1_001 }],
      discountType: 'NONE',
      discountValue: 0,
      taxRateBps: 1925,
    });
    expect(totals.taxTotal).toBe(193);
  });

  it('refuse les quantités négatives ou décimales', () => {
    const base = { discountType: 'NONE', discountValue: 0, taxRateBps: 0 } as const;
    expect(() => computeTotals({ ...base, lines: [{ quantity: -1, unitPrice: 10 }] })).toThrow(
      RangeError,
    );
    expect(() => computeTotals({ ...base, lines: [{ quantity: 1.5, unitPrice: 10 }] })).toThrow(
      RangeError,
    );
  });

  it('refuse une réduction supérieure à 100 %', () => {
    expect(() =>
      computeTotals({
        lines: [{ quantity: 1, unitPrice: 100 }],
        discountType: 'PERCENT',
        discountValue: 10_001,
        taxRateBps: 0,
      }),
    ).toThrow(RangeError);
  });
});

describe('formatage des montants', () => {
  it('connaît les décimales des devises', () => {
    expect(currencyFractionDigits('EUR')).toBe(2);
    expect(currencyFractionDigits('XAF')).toBe(0);
  });

  it('formate en français', () => {
    expect(formatMoney(123_456, 'EUR').replace(/\s/g, ' ')).toBe('1 234,56 €');
    expect(formatMoney(15_000, 'XAF').replace(/\s/g, ' ')).toMatch(/^15 000 F\s?CFA$/);
  });
});
