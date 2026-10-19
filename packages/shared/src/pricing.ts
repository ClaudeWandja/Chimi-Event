import type { PricingUnit } from './catalog.js';
import { inclusiveDayCount } from './dates.js';

export interface EstimateLineInput {
  unitPrice: number | null;
  pricingUnit: PricingUnit;
  quantity: number;
  startDate: string;
  endDate: string;
}

export interface LineEstimate {
  /** Montant estimé en cents, ou null si la prestation est « sur devis ». */
  amount: number | null;
  /** Nombre de jours facturés (1 sauf pour la tarification à la journée). */
  billedDays: number;
}

/**
 * Estimation indicative d'une ligne de demande (hors taxes).
 * La même fonction sert au site (récapitulatif) et à l'API (estimation enregistrée).
 */
export function estimateLine(input: EstimateLineInput): LineEstimate {
  const days = inclusiveDayCount(input.startDate, input.endDate);
  if (input.pricingUnit === 'ON_QUOTE' || input.unitPrice === null) {
    return { amount: null, billedDays: 1 };
  }
  const billedDays = input.pricingUnit === 'PER_ITEM_PER_DAY' ? days : 1;
  return { amount: input.unitPrice * input.quantity * billedDays, billedDays };
}

export interface RequestEstimate {
  /** Somme des lignes chiffrables, en cents. */
  total: number;
  /** Au moins une ligne est « sur devis » : le total est incomplet. */
  hasItemsOnQuote: boolean;
}

export function estimateRequest(lines: readonly EstimateLineInput[]): RequestEstimate {
  let total = 0;
  let hasItemsOnQuote = false;
  for (const line of lines) {
    const { amount } = estimateLine(line);
    if (amount === null) hasItemsOnQuote = true;
    else total += amount;
  }
  return { total, hasItemsOnQuote };
}
