/**
 * Calculs monétaires. Tous les montants sont des entiers en unités mineures
 * de la devise (centimes pour l'euro, francs pour le XAF) : aucun nombre à virgule.
 * Les taux sont exprimés en points de base (1 % = 100, 20 % = 2000).
 */

export type DiscountType = 'NONE' | 'PERCENT' | 'AMOUNT';

export interface LineInput {
  quantity: number;
  unitPrice: number;
}

export interface TotalsInput {
  lines: readonly LineInput[];
  discountType: DiscountType;
  /** PERCENT : points de base (1000 = 10 %). AMOUNT : unités mineures. */
  discountValue: number;
  taxRateBps: number;
}

export interface Totals {
  lineTotals: number[];
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  taxTotal: number;
  total: number;
}

function assertNonNegativeInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} doit être un entier positif ou nul (reçu : ${value}).`);
  }
}

/** Arrondi au plus proche, les demis vers le haut (montants positifs). */
function divideRounded(numerator: number, denominator: number): number {
  return Math.floor((numerator * 2 + denominator) / (denominator * 2));
}

export function computeTotals(input: TotalsInput): Totals {
  assertNonNegativeInteger(input.taxRateBps, 'Le taux de taxe');
  assertNonNegativeInteger(input.discountValue, 'La réduction');

  const lineTotals = input.lines.map((line, index) => {
    assertNonNegativeInteger(line.quantity, `La quantité de la ligne ${index + 1}`);
    assertNonNegativeInteger(line.unitPrice, `Le prix unitaire de la ligne ${index + 1}`);
    return line.quantity * line.unitPrice;
  });
  const subtotal = lineTotals.reduce((sum, value) => sum + value, 0);

  let discountTotal = 0;
  if (input.discountType === 'PERCENT') {
    if (input.discountValue > 10_000) {
      throw new RangeError('Une réduction ne peut pas dépasser 100 %.');
    }
    discountTotal = divideRounded(subtotal * input.discountValue, 10_000);
  } else if (input.discountType === 'AMOUNT') {
    discountTotal = Math.min(input.discountValue, subtotal);
  }

  const taxableAmount = subtotal - discountTotal;
  const taxTotal = divideRounded(taxableAmount * input.taxRateBps, 10_000);

  return {
    lineTotals,
    subtotal,
    discountTotal,
    taxableAmount,
    taxTotal,
    total: taxableAmount + taxTotal,
  };
}

/** Nombre de décimales de la devise selon la norme ISO 4217 (EUR → 2, XAF → 0). */
export function currencyFractionDigits(currency: string): number {
  return (
    new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

export function formatMoney(amountMinor: number, currency: string, locale = 'fr-FR'): string {
  const digits = currencyFractionDigits(currency);
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(
    amountMinor / 10 ** digits,
  );
}
