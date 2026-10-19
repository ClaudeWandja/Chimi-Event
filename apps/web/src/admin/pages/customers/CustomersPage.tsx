import { formatPhone } from '@chimi/shared';
import { Search, Users } from 'lucide-react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { formatDateRange } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { CardSkeletons, EmptyState, ErrorState } from '../../../ui/States';
import { useCustomers } from '../../hooks';
import { PageHeader } from '../../ui/PageHeader';
import { Pagination } from '../../ui/widgets';

export function CustomersPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const list = useCustomers(q, page);

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('q');
    setParams(typeof value === 'string' && value.trim() ? { q: value.trim() } : {});
  };

  return (
    <>
      <PageHeader
        title="Clients"
        description="Les personnes qui vous ont envoyé une demande. Une même adresse e-mail correspond toujours à une seule fiche."
      />
      <form
        role="search"
        key={q}
        onSubmit={onSearch}
        className="mb-6 flex flex-col gap-2 rounded-card border border-line bg-surface p-4 sm:flex-row"
      >
        <label htmlFor="recherche-clients" className="sr-only">
          Rechercher un client
        </label>
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
          />
          <input
            id="recherche-clients"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Nom, téléphone, e-mail ou entreprise"
            className="min-h-11 w-full rounded-lg border border-line bg-surface pl-10 pr-3"
          />
        </div>
        <Button type="submit" variant="secondary">
          Rechercher
        </Button>
      </form>

      {list.isPending && <CardSkeletons count={3} label="Chargement des clients…" />}
      {list.isError && (
        <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
      )}
      {list.data && list.data.data.length === 0 && (
        <EmptyState
          icon={<Users aria-hidden="true" className="size-6" />}
          title={q ? 'Aucun client ne correspond' : 'Aucun client pour l’instant'}
          description={
            q
              ? 'Essayez avec le numéro de téléphone ou l’adresse e-mail.'
              : 'Les clients sont créés automatiquement quand ils envoient une demande.'
          }
        />
      )}
      {list.data && list.data.data.length > 0 && (
        <>
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {list.data.data.map((customer) => (
              <li
                key={customer.id}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-semibold">
                    {customer.fullName}
                    {customer.organization && (
                      <span className="font-normal text-ink-muted"> · {customer.organization}</span>
                    )}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {[
                      customer.phoneNormalized
                        ? formatPhone(customer.phoneNormalized)
                        : customer.phone,
                      customer.email,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {customer.requestCount} demande{customer.requestCount > 1 ? 's' : ''}
                    {customer.lastEventDate
                      ? ` · dernier événement : ${formatDateRange(customer.lastEventDate, customer.lastEventDate)}`
                      : ''}
                  </p>
                </div>
                <Link
                  to={`/admin/clients/${customer.id}`}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-line px-4 font-medium hover:bg-brand-50"
                  aria-label={`Voir la fiche de ${customer.fullName}`}
                >
                  Voir la fiche
                </Link>
              </li>
            ))}
          </ul>
          <Pagination
            page={page}
            pageCount={list.data.meta.pageCount}
            onChange={(p) => setParams(q ? { q, page: String(p) } : { page: String(p) })}
          />
        </>
      )}
    </>
  );
}
