import type { DiscountType } from '@chimi/shared';
import type { DocumentLine } from '../../types';

/** État d'édition d'un devis ou d'une facture brouillon, et conversion vers l'API. */
export interface EditableLine {
  key: string;
  offeringId?: string | null;
  description: string;
  quantity: number;
  unitPrice: number | null;
}

export interface EditableDocument {
  lines: EditableLine[];
  discountType: DiscountType;
  /** PERCENT : points de base ; AMOUNT : cents. */
  discountValue: number;
}

let keySeq = 0;
export const newLineKey = () => `ligne-${(keySeq += 1)}`;

export function toEditable(lines: DocumentLine[]): EditableLine[] {
  return lines.map((line) => ({
    key: newLineKey(),
    offeringId: line.offeringId,
    description: line.description,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
  }));
}

export function linesPayload(lines: EditableLine[]) {
  return lines.map(({ offeringId, description, quantity, unitPrice }) => ({
    ...(offeringId ? { offeringId } : {}),
    description: description.trim(),
    quantity,
    unitPrice: unitPrice ?? 0,
  }));
}

/** Problèmes à corriger avant d'enregistrer (affichés en clair). */
export function linesProblems(lines: EditableLine[]): string[] {
  const problems: string[] = [];
  if (lines.length === 0) problems.push('Ajoutez au moins une ligne.');
  lines.forEach((line, index) => {
    if (!line.description.trim()) problems.push(`Ligne ${index + 1} : décrivez la prestation.`);
    if (line.unitPrice === null)
      problems.push(`Ligne ${index + 1} : indiquez un prix valide (ex. 12,50).`);
  });
  return problems;
}
