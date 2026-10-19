import { FileText } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { formatDateRange, money } from '../../../lib/format';
import { cx } from '../../../ui/cx';
import { CardSkeletons, EmptyState, ErrorState } from '../../../ui/States';
import { useInvoices, useQuotes } from '../../hooks';
import { PageHeader } from '../../ui/PageHeader';
import { FilterChips, InvoiceStatusBadge, Pagination, QuoteStatusBadge } from '../../ui/widgets';

const QUOTE_FILTERS = [
  { value: '', label: 'Tous' },
  { value: 'DRAFT', label: 'Brouillons' },
  { value: 'SENT', label: 'Envoyés' },
  { value: 'ACCEPTED', label: 'Acceptés' },
  { value: 'DECLINED', label: 'Refusés' },
] as const;

const INVOICE_FILTERS = [
  { value: '', label: 'Toutes' },
  { value: 'DRAFT', label: 'Brouillons' },
  { value: 'ISSUED', label: 'En attente de paiement' },
  { value: 'PARTIALLY_PAID', label: 'Partiellement payées' },
  { value: 'PAID', label: 'Payées' },
  { value: 'CANCELLED', label: 'Annulées' },
] as const;

export function DocumentsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('onglet') === 'factures' ? 'factures' : 'devis';
  const status = params.get('statut') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  };

  return (
    <>
      <PageHeader
        title="Devis et factures"
        description="Un devis se prépare depuis la fiche d’une demande. Une facture se prépare depuis un devis accepté ou une réservation confirmée."
      />
      <div
        role="tablist"
        aria-label="Type de document"
        className="mb-4 flex gap-1 border-b border-line"
      >
        {(['devis', 'factures'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => set({ onglet: value, statut: '' })}
            className={cx(
              '-mb-px min-h-11 border-b-2 px-4 font-medium',
              tab === value
                ? 'border-brand-700 text-brand-800'
                : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {value === 'devis' ? 'Devis' : 'Factures et avoirs'}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="space-y-4">
        <FilterChips
          label="Filtrer par statut"
          options={tab === 'devis' ? QUOTE_FILTERS : INVOICE_FILTERS}
          value={status as never}
          onChange={(value) => set({ statut: value })}
        />
        {tab === 'devis' ? (
          <QuotesList status={status} page={page} onPage={(p) => set({ page: String(p) })} />
        ) : (
          <InvoicesList status={status} page={page} onPage={(p) => set({ page: String(p) })} />
        )}
      </div>
    </>
  );
}

function QuotesList({
  status,
  page,
  onPage,
}: {
  status: string;
  page: number;
  onPage: (page: number) => void;
}) {
  const list = useQuotes(status, page);
  if (list.isPending) return <CardSkeletons count={3} label="Chargement des devis…" />;
  if (list.isError)
    return <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />;
  if (list.data.data.length === 0) {
    return (
      <EmptyState
        icon={<FileText aria-hidden="true" className="size-6" />}
        title="Aucun devis ici"
        description="Ouvrez une demande puis cliquez sur « Préparer un devis » : il sera prérempli avec les prestations demandées."
        action={
          <Link to="/admin/demandes" className="font-medium text-brand-700 underline">
            Voir les demandes
          </Link>
        }
      />
    );
  }
  return (
    <>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {list.data.data.map((quote) => (
          <li
            key={quote.id}
            className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                Devis {quote.number}{' '}
                <QuoteStatusBadge status={quote.status} expired={quote.isExpired} />
              </p>
              <p className="text-sm text-ink-muted">
                {quote.customerName} · {quote.reference} · valable jusqu’au{' '}
                {formatDateRange(quote.validUntil, quote.validUntil)}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <span className="font-semibold">{money(quote.total, quote.currency)}</span>
              <Link
                to={`/admin/devis/${quote.id}`}
                className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 font-medium hover:bg-brand-50"
                aria-label={`Ouvrir le devis ${quote.number}`}
              >
                Ouvrir
              </Link>
            </div>
          </li>
        ))}
      </ul>
      <Pagination page={page} pageCount={list.data.meta.pageCount} onChange={onPage} />
    </>
  );
}

function InvoicesList({
  status,
  page,
  onPage,
}: {
  status: string;
  page: number;
  onPage: (page: number) => void;
}) {
  const list = useInvoices(status, page);
  if (list.isPending) return <CardSkeletons count={3} label="Chargement des factures…" />;
  if (list.isError)
    return <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />;
  if (list.data.data.length === 0) {
    return (
      <EmptyState
        icon={<FileText aria-hidden="true" className="size-6" />}
        title="Aucune facture ici"
        description="Ouvrez une réservation confirmée (ou un devis accepté) puis cliquez sur « Préparer la facture »."
        action={
          <Link to="/admin/reservations" className="font-medium text-brand-700 underline">
            Voir les réservations
          </Link>
        }
      />
    );
  }
  return (
    <>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {list.data.data.map((invoice) => (
          <li
            key={invoice.id}
            className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                {invoice.kindLabel} {invoice.number ?? '(brouillon)'}
                <InvoiceStatusBadge status={invoice.status} overdue={invoice.isOverdue} />
              </p>
              <p className="text-sm text-ink-muted">
                {invoice.customerName} · {invoice.reference}
                {invoice.issueDate
                  ? ` · émise le ${formatDateRange(invoice.issueDate, invoice.issueDate)}`
                  : ''}
                {invoice.balance > 0 ? ` · reste ${money(invoice.balance, invoice.currency)}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <span className="font-semibold">{money(invoice.total, invoice.currency)}</span>
              <Link
                to={`/admin/factures/${invoice.id}`}
                className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 font-medium hover:bg-brand-50"
                aria-label={`Ouvrir ${invoice.kindLabel.toLowerCase()} ${invoice.number ?? 'brouillon'}`}
              >
                Ouvrir
              </Link>
            </div>
          </li>
        ))}
      </ul>
      <Pagination page={page} pageCount={list.data.meta.pageCount} onChange={onPage} />
    </>
  );
}
