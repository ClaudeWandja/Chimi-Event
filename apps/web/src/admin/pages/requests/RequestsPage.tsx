import { BOOKING_STATUS_INFO, BOOKING_STATUSES } from '@chimi/shared';
import { Inbox, Phone, Search } from 'lucide-react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { formatDateRange, formatDateTime, money, todayIso } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { cx } from '../../../ui/cx';
import { CardSkeletons, EmptyState, ErrorState } from '../../../ui/States';
import { StatusBadge } from '../../../ui/StatusBadge';
import { useRequests } from '../../hooks';
import type { RequestListItem } from '../../types';
import { PageHeader } from '../../ui/PageHeader';
import { FilterChips, Pagination } from '../../ui/widgets';

const OPEN = 'PENDING_REVIEW,TO_CONTACT,AWAITING_CUSTOMER';

const REQUEST_FILTERS = [
  { value: OPEN, label: 'À traiter' },
  ...BOOKING_STATUSES.map((status) => ({
    value: status,
    label: BOOKING_STATUS_INFO[status].label,
  })),
  { value: 'TOUTES', label: 'Toutes' },
] as const;

const RESERVATION_FILTERS = [
  { value: 'A_VENIR', label: 'À venir' },
  { value: 'PASSEES', label: 'Passées' },
  { value: 'TOUTES', label: 'Toutes' },
] as const;

interface RequestsPageProps {
  mode: 'requests' | 'reservations';
}

/** Liste des demandes (à traiter en priorité) ou des réservations (par date d'événement). */
export function RequestsPage({ mode }: RequestsPageProps) {
  const [params, setParams] = useSearchParams();
  const isReservations = mode === 'reservations';
  const status = params.get('statut') ?? (isReservations ? 'A_VENIR' : OPEN);
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const today = todayIso();

  const filters = isReservations
    ? {
        q,
        page,
        sort: 'event' as const,
        ...(status === 'A_VENIR' ? { from: today } : {}),
        ...(status === 'PASSEES' ? { to: today } : {}),
      }
    : {
        q,
        page,
        status: status === 'TOUTES' ? undefined : status,
        // Les demandes à traiter s'affichent de la plus ancienne à la plus récente.
        sort: status === OPEN || status === 'PENDING_REVIEW' ? ('submitted' as const) : undefined,
      };
  const list = useRequests(filters, isReservations);

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  };

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('q');
    update({ q: typeof value === 'string' ? value.trim() : '' });
  };

  return (
    <>
      <PageHeader
        title={isReservations ? 'Réservations' : 'Demandes'}
        description={
          isReservations
            ? 'Les demandes confirmées (et les événements terminés), classées par date d’événement.'
            : 'Les demandes envoyées par vos clients. Ouvrez une demande pour vérifier les disponibilités, appeler le client et la confirmer ou la refuser.'
        }
      />

      <div className="mb-6 space-y-4 rounded-card border border-line bg-surface p-4">
        <FilterChips
          label={isReservations ? 'Période' : 'Statut des demandes'}
          options={isReservations ? RESERVATION_FILTERS : REQUEST_FILTERS}
          value={status as never}
          onChange={(value) => update({ statut: value })}
        />
        <form role="search" key={q} onSubmit={onSearch} className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="recherche-demandes" className="sr-only">
            Rechercher une demande
          </label>
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
            />
            <input
              id="recherche-demandes"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Nom du client, téléphone, e-mail, ville ou référence"
              className="min-h-11 w-full rounded-lg border border-line bg-surface pl-10 pr-3"
            />
          </div>
          <Button type="submit" variant="secondary">
            Rechercher
          </Button>
        </form>
      </div>

      <div aria-live="polite">
        {list.isPending && <CardSkeletons count={3} label="Chargement des demandes…" />}
        {list.isError && (
          <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
        )}
        {list.data && list.data.data.length === 0 && (
          <EmptyState
            icon={<Inbox aria-hidden="true" className="size-6" />}
            title={
              q
                ? 'Aucun résultat pour cette recherche'
                : isReservations
                  ? 'Aucune réservation ici'
                  : 'Aucune demande dans cette catégorie'
            }
            description={
              q
                ? 'Vérifiez l’orthographe, ou cherchez par numéro de téléphone ou par référence.'
                : status === OPEN
                  ? 'Toutes les demandes ont été traitées. Les nouvelles demandes apparaîtront ici.'
                  : 'Choisissez un autre filtre pour voir d’autres demandes.'
            }
            action={
              q ? (
                <Button variant="secondary" onClick={() => update({ q: '' })}>
                  Effacer la recherche
                </Button>
              ) : undefined
            }
          />
        )}
        {list.data && list.data.data.length > 0 && (
          <>
            <p className="mb-3 text-sm text-ink-muted">
              {list.data.meta.total} {isReservations ? 'réservation' : 'demande'}
              {list.data.meta.total > 1 ? 's' : ''}
            </p>
            <ul className={cx('space-y-3', list.isPlaceholderData && 'opacity-60')}>
              {list.data.data.map((item) => (
                <RequestItem key={item.id} item={item} />
              ))}
            </ul>
            <Pagination
              page={page}
              pageCount={list.data.meta.pageCount}
              onChange={(p) => update({ page: String(p) })}
            />
          </>
        )}
      </div>
    </>
  );
}

function RequestItem({ item }: { item: RequestListItem }) {
  const phoneHref = item.customer.phoneNormalized ? `tel:${item.customer.phoneNormalized}` : null;
  return (
    <li className="rounded-card border border-line bg-surface p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-lg font-semibold">{item.customer.fullName}</p>
            <StatusBadge status={item.status} />
          </div>
          <p className="text-ink">
            {item.eventType} · {formatDateRange(item.eventStartDate, item.eventEndDate)} ·{' '}
            {item.venueCity}
            {item.guestCount ? ` · ${item.guestCount} invités` : ''}
          </p>
          <p className="text-sm text-ink-muted">
            {item.reference} · {item.itemCount} prestation{item.itemCount > 1 ? 's' : ''} ·
            estimation {money(item.estimatedTotal, item.currency)}
            {item.hasItemsOnQuote ? ' + sur devis' : ''} · reçue le{' '}
            {formatDateTime(item.submittedAt)}
            {item.lastContactAt
              ? ` · dernier échange le ${formatDateTime(item.lastContactAt)}`
              : ' · client pas encore contacté'}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {phoneHref && (
            <a
              href={phoneHref}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line px-3 font-medium hover:bg-brand-50"
              aria-label={`Appeler ${item.customer.fullName}`}
            >
              <Phone aria-hidden="true" className="size-4" />
              Appeler
            </a>
          )}
          <Link
            to={`/admin/demandes/${item.id}`}
            className="inline-flex min-h-11 items-center rounded-lg bg-brand-700 px-4 font-medium text-white hover:bg-brand-800"
            aria-label={`Voir la demande de ${item.customer.fullName} (${item.reference})`}
          >
            Voir la demande
          </Link>
        </div>
      </div>
    </li>
  );
}
