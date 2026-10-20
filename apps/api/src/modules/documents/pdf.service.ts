import { Injectable } from '@nestjs/common';
import { formatDateRange, formatMoney, formatRate } from '@chimi/shared';
import PDFDocument from 'pdfkit';

export interface PdfParty {
  name: string;
  lines: string[];
}

export interface PdfDocumentInput {
  kind: 'QUOTE' | 'INVOICE' | 'CREDIT_NOTE';
  number: string | null;
  isDraft: boolean;
  issueDate: string | null;
  /** Devis : date de validité. Facture : date d'échéance. */
  secondaryDate: string | null;
  reference: string;
  seller: PdfParty;
  customer: PdfParty;
  currency: string;
  lines: Array<{ description: string; quantity: number; unitPrice: number; lineTotal: number }>;
  subtotal: number;
  discountTotal: number;
  taxLines: Array<{
    label: string;
    ratePerMillion: number;
    registrationNumber: string | null;
    amount: number;
  }>;
  total: number;
  amountPaid?: number;
  notes: string | null;
  terms: string | null;
  footer: string | null;
  correctsNumber?: string | null;
}

const TITLES = { QUOTE: 'DEVIS', INVOICE: 'FACTURE', CREDIT_NOTE: 'AVOIR' } as const;
const BRAND = '#47203d';
const MUTED = '#5a5157';
const LINE = '#e6dfe3';

/** Les polices PDF standard ne connaissent pas l'espace fine insécable (U+202F) utilisée par fr-CA. */
function pdfText(value: string): string {
  return value.replace(/\u202f/g, '\u00a0');
}

/** Génère les devis, factures et avoirs en PDF, sans service externe. */
@Injectable()
export class PdfService {
  render(input: PdfDocumentInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'LETTER',
        margin: 50,
        info: {
          Title: `${TITLES[input.kind]} ${input.number ?? 'brouillon'}`,
          Author: input.seller.name,
        },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const money = (amount: number) => pdfText(formatMoney(amount, input.currency));
      const date = (iso: string | null) => (iso ? formatDateRange(iso, iso) : '—');
      const left = doc.page.margins.left;
      const right = doc.page.width - doc.page.margins.right;
      const width = right - left;

      if (input.isDraft) {
        doc
          .save()
          .fontSize(60)
          .fillColor('#f1e6ee')
          .rotate(-30, { origin: [300, 400] });
        doc.text('BROUILLON', 120, 360, { width: 400, align: 'center' });
        doc.restore();
      }

      // En-tête : vendeur à gauche, titre et numéro à droite.
      doc
        .fillColor(BRAND)
        .font('Helvetica-Bold')
        .fontSize(16)
        .text(pdfText(input.seller.name), left, 50, { width: width / 2 });
      doc.font('Helvetica').fontSize(9).fillColor(MUTED);
      for (const line of input.seller.lines) doc.text(pdfText(line), { width: width / 2 });

      doc
        .font('Helvetica-Bold')
        .fontSize(20)
        .fillColor(BRAND)
        .text(TITLES[input.kind], left + width / 2, 50, { width: width / 2, align: 'right' });
      doc.font('Helvetica').fontSize(10).fillColor('#1f1a1d');
      const meta = [
        input.number ? `N° ${input.number}` : 'Brouillon — sans valeur',
        `Date : ${date(input.issueDate)}`,
        ...(input.secondaryDate
          ? [
              input.kind === 'QUOTE'
                ? `Valable jusqu’au : ${date(input.secondaryDate)}`
                : `Échéance : ${date(input.secondaryDate)}`,
            ]
          : []),
        `Demande : ${input.reference}`,
        ...(input.correctsNumber ? [`Annule la facture ${input.correctsNumber}`] : []),
      ];
      for (const line of meta) doc.text(pdfText(line), { width: width / 2, align: 'right' });

      // Client
      const customerTop = Math.max(doc.y, 160) + 10;
      doc.font('Helvetica-Bold').fontSize(10).fillColor(MUTED).text('Client', left, customerTop);
      doc.font('Helvetica').fillColor('#1f1a1d').text(pdfText(input.customer.name));
      for (const line of input.customer.lines) doc.text(pdfText(line));

      // Tableau des lignes
      const columns = {
        description: left,
        quantity: left + width * 0.58,
        unit: left + width * 0.68,
        total: left + width * 0.84,
      };
      let y = doc.y + 20;
      const header = () => {
        doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED);
        doc.text('Description', columns.description, y, { width: width * 0.56 });
        doc.text('Qté', columns.quantity, y, { width: width * 0.09, align: 'right' });
        doc.text('Prix unitaire', columns.unit, y, { width: width * 0.15, align: 'right' });
        doc.text('Montant', columns.total, y, { width: width * 0.16, align: 'right' });
        y += 16;
        doc
          .moveTo(left, y - 4)
          .lineTo(right, y - 4)
          .strokeColor(LINE)
          .stroke();
      };
      header();
      doc.font('Helvetica').fontSize(10).fillColor('#1f1a1d');
      for (const line of input.lines) {
        const height = doc.heightOfString(pdfText(line.description), { width: width * 0.56 });
        if (y + height > doc.page.height - 160) {
          doc.addPage();
          y = 50;
          header();
          doc.font('Helvetica').fontSize(10).fillColor('#1f1a1d');
        }
        doc.text(pdfText(line.description), columns.description, y, { width: width * 0.56 });
        doc.text(String(line.quantity), columns.quantity, y, {
          width: width * 0.09,
          align: 'right',
        });
        doc.text(money(line.unitPrice), columns.unit, y, { width: width * 0.15, align: 'right' });
        doc.text(money(line.lineTotal), columns.total, y, { width: width * 0.16, align: 'right' });
        y += Math.max(height, 12) + 6;
      }
      doc.moveTo(left, y).lineTo(right, y).strokeColor(LINE).stroke();
      y += 10;

      // Totaux
      const totalRow = (label: string, value: string, bold = false) => {
        doc
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(bold ? 12 : 10)
          .fillColor(bold ? BRAND : '#1f1a1d');
        doc.text(pdfText(label), left + width * 0.45, y, { width: width * 0.37, align: 'right' });
        doc.text(value, columns.total, y, { width: width * 0.16, align: 'right' });
        y += bold ? 20 : 15;
      };
      totalRow('Sous-total', money(input.subtotal));
      if (input.discountTotal > 0) totalRow('Réduction', `− ${money(input.discountTotal)}`);
      for (const tax of input.taxLines) {
        totalRow(`${tax.label} (${formatRate(tax.ratePerMillion)})`, money(tax.amount));
      }
      totalRow(
        input.kind === 'CREDIT_NOTE' ? 'Total remboursable' : 'Total',
        money(input.total),
        true,
      );
      if (input.amountPaid !== undefined && input.amountPaid > 0 && input.kind === 'INVOICE') {
        totalRow('Déjà payé', money(input.amountPaid));
        totalRow('Reste à payer', money(input.total - input.amountPaid), true);
      }

      // Numéros de taxes, notes, conditions
      doc.x = left;
      doc.y = y + 10;
      doc.font('Helvetica').fontSize(9).fillColor(MUTED);
      const taxNumbers = input.taxLines
        .filter((t) => t.registrationNumber)
        .map((t) => `N° ${t.label} : ${t.registrationNumber}`);
      if (taxNumbers.length) doc.text(pdfText(taxNumbers.join('   ·   ')), left, doc.y, { width });
      if (input.notes) doc.moveDown(0.5).fillColor('#1f1a1d').text(pdfText(input.notes), { width });
      if (input.terms) {
        doc.moveDown(0.8).font('Helvetica-Bold').fillColor(MUTED).text('Conditions', { width });
        doc.font('Helvetica').text(pdfText(input.terms), { width });
      }
      if (input.footer)
        doc
          .moveDown(0.8)
          .fontSize(8)
          .fillColor(MUTED)
          .text(pdfText(input.footer), { width, align: 'center' });

      doc.end();
    });
  }
}
