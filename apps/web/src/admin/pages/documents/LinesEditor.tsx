import { computeTotals, type DiscountType, formatRate } from '@chimi/shared';
import { Plus, Trash2 } from 'lucide-react';
import { money } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { Select, TextInput } from '../../../ui/Field';
import type { TaxLine } from '../../types';
import { type EditableDocument, type EditableLine, newLineKey } from './document-editing';
import { MoneyInput } from '../../ui/widgets';

interface LinesEditorProps {
  value: EditableDocument;
  onChange: (value: EditableDocument) => void;
  taxes: TaxLine[];
  currency: string;
}

/** Saisie des lignes d'un devis ou d'une facture brouillon, avec aperçu des totaux. */
export function LinesEditor({ value, onChange, taxes, currency }: LinesEditorProps) {
  const setLine = (key: string, changes: Partial<EditableLine>) =>
    onChange({
      ...value,
      lines: value.lines.map((line) => (line.key === key ? { ...line, ...changes } : line)),
    });

  const preview = computeTotals({
    lines: value.lines.map((line) => ({ quantity: line.quantity, unitPrice: line.unitPrice ?? 0 })),
    discountType: value.discountType,
    discountValue: value.discountValue,
    taxes: taxes.map(({ code, label, ratePerMillion }) => ({ code, label, ratePerMillion })),
  });

  return (
    <div className="space-y-4">
      <div className="hidden grid-cols-[1fr_6rem_9rem_8rem_2.75rem] gap-2 text-sm font-medium text-ink-muted md:grid">
        <span>Description</span>
        <span>Quantité</span>
        <span>Prix unitaire</span>
        <span className="text-right">Montant</span>
        <span className="sr-only">Supprimer</span>
      </div>
      <ul className="space-y-3">
        {value.lines.map((line, index) => (
          <li
            key={line.key}
            className="grid gap-2 rounded-lg border border-line p-3 md:grid-cols-[1fr_6rem_9rem_8rem_2.75rem] md:items-center md:border-0 md:p-0"
          >
            <div className="flex flex-col gap-1">
              <span aria-hidden="true" className="text-xs font-medium text-ink-muted md:hidden">
                Description
              </span>
              <TextInput
                aria-label={`Description de la ligne ${index + 1}`}
                value={line.description}
                onChange={(event) => setLine(line.key, { description: event.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <span aria-hidden="true" className="text-xs font-medium text-ink-muted md:hidden">
                Quantité
              </span>
              <TextInput
                aria-label={`Quantité de la ligne ${index + 1}`}
                inputMode="numeric"
                value={String(line.quantity)}
                onChange={(event) => {
                  const quantity = Number.parseInt(event.target.value || '0', 10);
                  if (!Number.isNaN(quantity) && quantity >= 0) setLine(line.key, { quantity });
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <span aria-hidden="true" className="text-xs font-medium text-ink-muted md:hidden">
                Prix unitaire
              </span>
              <MoneyInput
                aria-label={`Prix unitaire de la ligne ${index + 1}`}
                value={line.unitPrice}
                onChange={(unitPrice) => setLine(line.key, { unitPrice })}
              />
            </div>
            <span className="text-right font-medium md:pr-1">
              <span className="text-sm font-normal text-ink-muted md:hidden">Montant : </span>
              {money(preview.lineTotals[index] ?? 0, currency)}
            </span>
            <Button
              variant="ghost"
              aria-label={`Supprimer la ligne ${index + 1}`}
              onClick={() =>
                onChange({ ...value, lines: value.lines.filter((l) => l.key !== line.key) })
              }
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        variant="secondary"
        size="sm"
        icon={<Plus aria-hidden="true" className="size-4" />}
        onClick={() =>
          onChange({
            ...value,
            lines: [
              ...value.lines,
              { key: newLineKey(), description: '', quantity: 1, unitPrice: 0 },
            ],
          })
        }
      >
        Ajouter une ligne (ex. livraison)
      </Button>

      <div className="grid gap-4 border-t border-line pt-4 md:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="type-reduction" className="font-medium">
            Réduction
          </label>
          <div className="flex gap-2">
            <Select
              id="type-reduction"
              value={value.discountType}
              onChange={(event) =>
                onChange({
                  ...value,
                  discountType: event.target.value as DiscountType,
                  discountValue: 0,
                })
              }
              className="max-w-48"
            >
              <option value="NONE">Aucune</option>
              <option value="PERCENT">En pourcentage</option>
              <option value="AMOUNT">Montant fixe</option>
            </Select>
            {value.discountType === 'PERCENT' && (
              <div className="relative w-28">
                <TextInput
                  aria-label="Pourcentage de réduction"
                  inputMode="decimal"
                  defaultValue={String(value.discountValue / 100).replace('.', ',')}
                  onChange={(event) => {
                    const percent = Number(event.target.value.replace(',', '.'));
                    if (!Number.isNaN(percent) && percent >= 0 && percent <= 100)
                      onChange({ ...value, discountValue: Math.round(percent * 100) });
                  }}
                  className="pr-8 text-right"
                />
                <span
                  aria-hidden="true"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
                >
                  %
                </span>
              </div>
            )}
            {value.discountType === 'AMOUNT' && (
              <MoneyInput
                aria-label="Montant de la réduction"
                value={value.discountValue}
                onChange={(cents) => onChange({ ...value, discountValue: cents ?? 0 })}
                className="w-36"
              />
            )}
          </div>
        </div>
        <dl className="space-y-1 text-right">
          <div className="flex justify-end gap-6">
            <dt className="text-ink-muted">Sous-total</dt>
            <dd className="w-32">{money(preview.subtotal, currency)}</dd>
          </div>
          {preview.discountTotal > 0 && (
            <div className="flex justify-end gap-6">
              <dt className="text-ink-muted">Réduction</dt>
              <dd className="w-32">− {money(preview.discountTotal, currency)}</dd>
            </div>
          )}
          {preview.taxes.map((tax) => (
            <div key={tax.code} className="flex justify-end gap-6">
              <dt className="text-ink-muted">
                {tax.label} ({formatRate(tax.ratePerMillion)})
              </dt>
              <dd className="w-32">{money(tax.amount, currency)}</dd>
            </div>
          ))}
          <div className="flex justify-end gap-6 text-lg font-semibold">
            <dt>Total</dt>
            <dd className="w-32">{money(preview.total, currency)}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
