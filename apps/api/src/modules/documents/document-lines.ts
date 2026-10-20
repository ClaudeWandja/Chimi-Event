import {
  computeTotals,
  type DiscountType,
  estimateLine,
  type PricingUnit,
  type Totals,
} from '@chimi/shared';
import { fromDbDate } from '../../common/dates.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { TaxSnapshot } from '../settings/settings.service.js';

export interface DocumentLine {
  offeringId?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
}

/** Alias (et non interface) : directement enregistrable dans une colonne JSON. */
export type StoredTaxLine = {
  code: string;
  label: string;
  ratePerMillion: number;
  registrationNumber: string | null;
  amount: number;
};

/**
 * Lignes de devis ou de facture préremplies à partir des prestations d'une demande.
 * Pour la location à la journée, le prix unitaire inclut le nombre de jours.
 */
export function linesFromBookingItems(
  items: ReadonlyArray<{
    offeringId: string;
    nameSnapshot: string;
    quantity: number;
    unitPriceSnapshot: number | null;
    pricingUnitSnapshot: PricingUnit;
    startDate: Date;
    endDate: Date;
  }>,
): DocumentLine[] {
  return items.map((item) => {
    const startDate = fromDbDate(item.startDate);
    const endDate = fromDbDate(item.endDate);
    const { amount, billedDays } = estimateLine({
      unitPrice: item.unitPriceSnapshot,
      pricingUnit: item.pricingUnitSnapshot,
      quantity: 1,
      startDate,
      endDate,
    });
    let description = item.nameSnapshot;
    if (item.pricingUnitSnapshot === 'PER_ITEM_PER_DAY' && billedDays > 1) {
      description = `${item.nameSnapshot} — location ${billedDays} jours`;
    } else if (item.pricingUnitSnapshot === 'PER_HOUR') {
      description = `${item.nameSnapshot} (heures)`;
    } else if (amount === null) {
      description = `${item.nameSnapshot} — prix à préciser`;
    }
    return {
      offeringId: item.offeringId,
      description,
      quantity: item.quantity,
      unitPrice: amount ?? 0,
    };
  });
}

export function computeDocumentTotals(
  lines: readonly DocumentLine[],
  discountType: DiscountType,
  discountValue: number,
  taxes: readonly TaxSnapshot[],
): { totals: Totals; taxLines: StoredTaxLine[] } {
  const totals = computeTotals({
    lines,
    discountType,
    discountValue,
    taxes: [...taxes],
  });
  const taxLines = totals.taxes.map((tax, index) => ({
    code: tax.code,
    label: tax.label,
    ratePerMillion: tax.ratePerMillion,
    registrationNumber: taxes[index]?.registrationNumber ?? null,
    amount: tax.amount,
  }));
  return { totals, taxLines };
}

export function lineRows(lines: readonly DocumentLine[], lineTotals: readonly number[]) {
  return lines.map((line, index) => ({
    offeringId: line.offeringId ?? null,
    description: line.description,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    lineTotal: lineTotals[index]!,
    sortOrder: index,
  }));
}

export function readTaxLines(value: Prisma.JsonValue): StoredTaxLine[] {
  return Array.isArray(value) ? (value as unknown as StoredTaxLine[]) : [];
}

/** Avertissements affichés avant l'envoi ou l'émission (ex. prix à 0 $). */
export function lineWarnings(
  lines: ReadonlyArray<{ description: string; unitPrice: number }>,
): string[] {
  return lines
    .filter((line) => line.unitPrice === 0)
    .map((line) => `La ligne « ${line.description} » a un prix de 0 $ : vérifiez-la.`);
}
