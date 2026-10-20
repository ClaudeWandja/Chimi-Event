import { formatRate } from '@chimi/shared';
import { money } from '../../../lib/format';
import type { DocumentLine, TaxLine } from '../../types';

interface DocumentTableProps {
  lines: DocumentLine[];
  subtotal: number;
  discountTotal: number;
  taxLines: TaxLine[];
  total: number;
  currency: string;
}

/** Lignes et totaux d'un document qui n'est plus modifiable. */
export function DocumentTable({
  lines,
  subtotal,
  discountTotal,
  taxLines,
  total,
  currency,
}: DocumentTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-left">
        <caption className="sr-only">Lignes du document</caption>
        <thead>
          <tr className="border-b border-line text-sm text-ink-muted">
            <th scope="col" className="py-2 font-medium">
              Description
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Quantité
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Prix unitaire
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Montant
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={line.id ?? index} className="border-b border-line/60">
              <td className="py-2 pr-4">{line.description}</td>
              <td className="py-2 text-right">{line.quantity}</td>
              <td className="py-2 text-right">{money(line.unitPrice, currency)}</td>
              <td className="py-2 text-right">{money(line.lineTotal, currency)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3} className="pt-3 text-right font-normal text-ink-muted">
              Sous-total
            </th>
            <td className="pt-3 text-right">{money(subtotal, currency)}</td>
          </tr>
          {discountTotal > 0 && (
            <tr>
              <th scope="row" colSpan={3} className="text-right font-normal text-ink-muted">
                Réduction
              </th>
              <td className="text-right">− {money(discountTotal, currency)}</td>
            </tr>
          )}
          {taxLines.map((tax) => (
            <tr key={tax.code}>
              <th scope="row" colSpan={3} className="text-right font-normal text-ink-muted">
                {tax.label} ({formatRate(tax.ratePerMillion)})
              </th>
              <td className="text-right">{money(tax.amount, currency)}</td>
            </tr>
          ))}
          <tr className="text-lg font-semibold">
            <th scope="row" colSpan={3} className="pt-1 text-right">
              Total
            </th>
            <td className="pt-1 text-right">{money(total, currency)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
