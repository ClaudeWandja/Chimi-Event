import { Search, SearchX } from 'lucide-react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { useCategories, useOfferings, usePublicSettings } from '../../lib/queries';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { CardSkeletons, EmptyState, ErrorState } from '../../ui/States';
import { OfferingCard } from './OfferingCard';

const TYPES = [
  { value: '', label: 'Tout' },
  { value: 'RENTAL', label: 'Location de matériel' },
  { value: 'SERVICE', label: 'Prestations sur place' },
] as const;

/** Catalogue : les filtres sont dans l'adresse (partageable, bouton « précédent » fonctionnel). */
export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const category = params.get('categorie') ?? '';
  const type = (params.get('type') ?? '') as '' | 'RENTAL' | 'SERVICE';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const settings = usePublicSettings();
  const categories = useCategories();
  const offerings = useOfferings({
    q: q || undefined,
    category: category || undefined,
    type: type || undefined,
    page,
  });

  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  };

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('q');
    update({ q: typeof value === 'string' ? value.trim() : '' });
  };

  const hasFilters = Boolean(q || category || type);
  const result = offerings.data;

  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="font-display text-5xl font-semibold text-brand-800">Catalogue</h1>
      <p className="mt-3 max-w-2xl text-lg text-ink-muted">
        Ajoutez à votre demande tout ce dont vous avez besoin. Les prix sont indicatifs : le montant
        final vous est confirmé par téléphone.
      </p>

      <div className="mt-8 space-y-4 rounded-card border border-line bg-surface p-4 sm:p-5">
        <form
          role="search"
          key={q}
          onSubmit={submitSearch}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <label htmlFor="recherche" className="sr-only">
            Rechercher dans le catalogue
          </label>
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
            />
            <input
              id="recherche"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Ex. chaise, nappe, guirlande…"
              className="min-h-11 w-full rounded-lg border border-line bg-surface pl-10 pr-3"
            />
          </div>
          <Button type="submit">Rechercher</Button>
        </form>

        <fieldset>
          <legend className="sr-only">Type de prestation</legend>
          <div className="flex flex-wrap gap-2">
            {TYPES.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={type === option.value}
                onClick={() => update({ type: option.value })}
                className={cx(
                  'min-h-10 rounded-full border px-4 text-sm font-medium',
                  type === option.value
                    ? 'border-brand-700 bg-brand-700 text-white'
                    : 'border-line bg-surface hover:bg-brand-50',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>

        {categories.isSuccess && categories.data.length > 0 && (
          <div className="flex flex-col gap-1.5 sm:max-w-xs">
            <label htmlFor="categorie" className="text-sm font-medium">
              Catégorie
            </label>
            <select
              id="categorie"
              value={category}
              onChange={(event) => update({ categorie: event.target.value })}
              className="min-h-11 rounded-lg border border-line bg-surface px-3"
            >
              <option value="">Toutes les catégories</option>
              {categories.data.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="mt-8" aria-live="polite">
        {offerings.isPending && <CardSkeletons />}
        {offerings.isError && (
          <ErrorState message={offerings.error.message} onRetry={() => void offerings.refetch()} />
        )}
        {result && result.data.length === 0 && (
          <EmptyState
            icon={<SearchX aria-hidden="true" className="size-6" />}
            title="Aucune prestation ne correspond à votre recherche"
            description={
              hasFilters
                ? 'Essayez un autre mot, ou retirez les filtres pour voir tout le catalogue.'
                : 'Le catalogue est en cours de préparation. Revenez bientôt, ou contactez-nous.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={() => setParams(new URLSearchParams())}>
                  Voir tout le catalogue
                </Button>
              ) : undefined
            }
          />
        )}
        {result && result.data.length > 0 && (
          <>
            <p className="mb-4 text-ink-muted">
              {result.meta.total} prestation{result.meta.total > 1 ? 's' : ''}
              {hasFilters
                ? result.meta.total > 1
                  ? ' correspondent à votre recherche'
                  : ' correspond à votre recherche'
                : ' au catalogue'}
            </p>
            <ul
              className={cx(
                'grid gap-6 sm:grid-cols-2 lg:grid-cols-3',
                offerings.isPlaceholderData && 'opacity-60',
              )}
            >
              {result.data.map((offering) => (
                <li key={offering.id} className="flex">
                  <OfferingCard offering={offering} currency={settings.data?.currency} />
                </li>
              ))}
            </ul>
            {result.meta.pageCount > 1 && (
              <nav
                aria-label="Pages du catalogue"
                className="mt-8 flex items-center justify-center gap-3"
              >
                <Button
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => update({ page: String(page - 1) })}
                >
                  Page précédente
                </Button>
                <span className="text-ink-muted">
                  Page {page} sur {result.meta.pageCount}
                </span>
                <Button
                  variant="secondary"
                  disabled={page >= result.meta.pageCount}
                  onClick={() => update({ page: String(page + 1) })}
                >
                  Page suivante
                </Button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
