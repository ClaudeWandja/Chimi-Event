import { ITEM_STATUS_LABELS } from '@chimi/shared';
import { Plus, Search } from 'lucide-react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { formatDateLong } from '../../../lib/format';
import { formatPrice } from '../../../lib/format';
import { Button, ButtonLink } from '../../../ui/Button';
import { cx } from '../../../ui/cx';
import { OfferingImage } from '../../../ui/OfferingImage';
import { CardSkeletons, EmptyState, ErrorState } from '../../../ui/States';
import { useAdminOfferings } from '../../hooks';
import type { AdminOffering } from '../../types';
import { PageHeader } from '../../ui/PageHeader';
import { FilterChips, ToneBadge } from '../../ui/widgets';

const STATE_FILTERS = [
  { value: 'actifs', label: 'Proposés sur le site' },
  { value: 'inactifs', label: 'Désactivés' },
  { value: 'tous', label: 'Tous' },
] as const;

/** « Services » (prestations sur place) et « Matériel » (location) : deux vues du même catalogue. */
export function CatalogListPage({ type }: { type: 'RENTAL' | 'SERVICE' }) {
  const [params, setParams] = useSearchParams();
  const state = (params.get('etat') ?? 'actifs') as (typeof STATE_FILTERS)[number]['value'];
  const q = params.get('q') ?? '';
  const isRental = type === 'RENTAL';
  const list = useAdminOfferings({
    type,
    q: q || undefined,
    isActive: state === 'actifs' ? true : state === 'inactifs' ? false : undefined,
  });

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('q');
    const next = new URLSearchParams(params);
    if (typeof value === 'string' && value.trim()) next.set('q', value.trim());
    else next.delete('q');
    setParams(next);
  };

  return (
    <>
      <PageHeader
        title={isRental ? 'Matériel' : 'Services'}
        description={
          isRental
            ? 'Mobilier, vaisselle, décor… Indiquez le stock total : le système calcule seul les quantités réservées et empêche les surréservations.'
            : 'Prestations réalisées sur place (décoration, installation…). Indiquez combien d’événements votre équipe peut servir le même jour.'
        }
        actions={
          <ButtonLink
            to={`/admin/catalogue/nouveau?type=${type}`}
            icon={<Plus aria-hidden="true" className="size-4" />}
          >
            {isRental ? 'Ajouter un article' : 'Ajouter un service'}
          </ButtonLink>
        }
      />

      <div className="mb-6 space-y-4 rounded-card border border-line bg-surface p-4">
        <FilterChips
          label="Afficher"
          options={STATE_FILTERS}
          value={state}
          onChange={(value) => {
            const next = new URLSearchParams(params);
            next.set('etat', value);
            setParams(next);
          }}
        />
        <form role="search" key={q} onSubmit={onSearch} className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="recherche-catalogue" className="sr-only">
            Rechercher
          </label>
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
            />
            <input
              id="recherche-catalogue"
              name="q"
              type="search"
              defaultValue={q}
              placeholder={isRental ? 'Ex. chaise, nappe…' : 'Ex. décoration florale…'}
              className="min-h-11 w-full rounded-lg border border-line bg-surface pl-10 pr-3"
            />
          </div>
          <Button type="submit" variant="secondary">
            Rechercher
          </Button>
        </form>
      </div>

      {list.isPending && <CardSkeletons count={3} label="Chargement…" />}
      {list.isError && (
        <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />
      )}
      {list.data && list.data.data.length === 0 && (
        <EmptyState
          title={
            q
              ? 'Aucun résultat'
              : isRental
                ? 'Aucun article pour l’instant'
                : 'Aucun service pour l’instant'
          }
          description={
            q
              ? 'Essayez un autre mot.'
              : isRental
                ? 'Ajoutez votre premier article : il apparaîtra sur le site dès qu’il sera actif.'
                : 'Ajoutez votre premier service : il apparaîtra sur le site dès qu’il sera actif.'
          }
          action={
            !q && (
              <ButtonLink to={`/admin/catalogue/nouveau?type=${type}`}>
                {isRental ? 'Ajouter un article' : 'Ajouter un service'}
              </ButtonLink>
            )
          }
        />
      )}
      {list.data && list.data.data.length > 0 && (
        <>
          {isRental && (
            <p className="mb-3 text-sm text-ink-muted">
              Quantités réservées au {formatDateLong(list.data.date)} (réservations confirmées).
            </p>
          )}
          <ul className="space-y-3">
            {list.data.data.map((offering) => (
              <OfferingRow key={offering.id} offering={offering} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function OfferingRow({ offering }: { offering: AdminOffering }) {
  const isRental = offering.type === 'RENTAL';
  const stock = offering.stockQuantity ?? 0;
  const committed = offering.committedQuantity ?? 0;
  return (
    <li
      className={cx(
        'flex flex-col gap-4 rounded-card border border-line bg-surface p-4 sm:flex-row sm:items-center',
        !offering.isActive && 'opacity-75',
      )}
    >
      <div className="aspect-[4/3] w-full shrink-0 overflow-hidden rounded-lg sm:w-28">
        <OfferingImage
          photo={offering.photos[0] ?? null}
          name={offering.name}
          type={offering.type}
        />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-lg font-semibold">{offering.name}</p>
          {offering.isActive ? (
            <ToneBadge tone="success">Sur le site</ToneBadge>
          ) : (
            <ToneBadge tone="neutral">Désactivé</ToneBadge>
          )}
          {isRental && offering.itemStatus !== 'AVAILABLE' && (
            <ToneBadge tone="warning">{ITEM_STATUS_LABELS[offering.itemStatus]}</ToneBadge>
          )}
          {offering.isFeatured && <ToneBadge tone="accent">Mis en avant</ToneBadge>}
        </div>
        <p className="text-sm text-ink-muted">
          {offering.category?.name ?? 'Sans catégorie'} ·{' '}
          {formatPrice(offering.priceAmount, offering.pricingUnit)}
        </p>
        {isRental ? (
          <p className="text-sm">
            Stock : <strong>{stock}</strong> · Réservé aujourd’hui : <strong>{committed}</strong> ·
            Disponible :{' '}
            <strong className={stock - committed <= 0 ? 'text-status-danger-fg' : undefined}>
              {Math.max(0, stock - committed)}
            </strong>
          </p>
        ) : (
          <p className="text-sm">
            Jusqu’à <strong>{offering.dailyCapacity}</strong> événement
            {(offering.dailyCapacity ?? 0) > 1 ? 's' : ''} par jour
            {offering.leadTimeDays > 0 ? ` · à commander ${offering.leadTimeDays} jours avant` : ''}
          </p>
        )}
      </div>
      <Link
        to={`/admin/catalogue/${offering.id}`}
        className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-line px-4 font-medium hover:bg-brand-50"
        aria-label={`Modifier ${offering.name}`}
      >
        Modifier
      </Link>
    </li>
  );
}
