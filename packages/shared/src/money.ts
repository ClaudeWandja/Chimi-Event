/**
 * Calculs monétaires. Tous les montants sont des entiers en unités mineures
 * de la devise (cents pour le dollar canadien) : aucun nombre à virgule.
 *
 * Les taux de taxe sont exprimés en millionièmes (« ratePerMillion ») pour représenter
 * exactement des taux comme la TVQ du Québec : 9,975 % = 99 750 ; TPS 5 % = 50 000.
 * Les réductions en pourcentage sont en points de base (10 % = 1 000).
 */

export type DiscountType = 'NONE' | 'PERCENT' | 'AMOUNT';

export interface LineInput {
  quantity: number;
  unitPrice: number;
}

export interface TaxInput {
  /** Code stable, ex. « TPS », « TVQ ». */
  code: string;
  /** Libellé affiché sur les documents, ex. « TPS (5 %) ». */
  label: string;
  ratePerMillion: number;
}

export interface TotalsInput {
  lines: readonly LineInput[];
  discountType: DiscountType;
  /** PERCENT : points de base (1000 = 10 %). AMOUNT : unités mineures. */
  discountValue: number;
  /** Taxes appliquées chacune sur le montant après réduction (pas de taxe sur taxe). */
  taxes: readonly TaxInput[];
}

export interface TaxTotal extends TaxInput {
  amount: number;
}

export interface Totals {
  lineTotals: number[];
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  taxes: TaxTotal[];
  taxTotal: number;
  total: number;
}

export const RATE_SCALE = 1_000_000;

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

  // Chaque taxe est calculée et arrondie séparément, comme elle figure sur la facture.
  const taxes = input.taxes.map((tax) => {
    assertNonNegativeInteger(tax.ratePerMillion, `Le taux de ${tax.label}`);
    if (tax.ratePerMillion > RATE_SCALE) {
      throw new RangeError(`Le taux de ${tax.label} ne peut pas dépasser 100 %.`);
    }
    return { ...tax, amount: divideRounded(taxableAmount * tax.ratePerMillion, RATE_SCALE) };
  });
  const taxTotal = taxes.reduce((sum, tax) => sum + tax.amount, 0);

  return {
    lineTotals,
    subtotal,
    discountTotal,
    taxableAmount,
    taxes,
    taxTotal,
    total: taxableAmount + taxTotal,
  };
}

/** Taux lisible : 99 750 → « 9,975 % ». */
export function formatRate(ratePerMillion: number, locale = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 4,
  }).format(ratePerMillion / RATE_SCALE);
}

export const DEFAULT_LOCALE = 'fr-CA';
export const DEFAULT_CURRENCY = 'CAD';

/** Nombre de décimales de la devise selon la norme ISO 4217 (CAD → 2, XAF → 0). */
export function currencyFractionDigits(currency: string): number {
  return (
    new Intl.NumberFormat(DEFAULT_LOCALE, { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

export function formatMoney(
  amountMinor: number,
  currency: string = DEFAULT_CURRENCY,
  locale = DEFAULT_LOCALE,
): string {
  const digits = currencyFractionDigits(currency);
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(
    amountMinor / 10 ** digits,
  );
}
