import { ArrowRight, CalendarCheck, ClipboardList, PhoneCall } from 'lucide-react';
import { Link } from 'react-router';
import { useCategories, useOfferings, usePublicSettings } from '../lib/queries';
import { ButtonLink } from '../ui/Button';
import { CardSkeletons, ErrorState } from '../ui/States';
import { OfferingCard } from './catalog/OfferingCard';

const STEPS = [
  {
    icon: ClipboardList,
    title: 'Composez votre demande',
    text: 'Choisissez le matériel et les prestations qui vous intéressent, avec les quantités et vos dates.',
  },
  {
    icon: PhoneCall,
    title: 'Nous vous appelons',
    text: 'Notre équipe vérifie les disponibilités et vous téléphone pour préciser chaque détail.',
  },
  {
    icon: CalendarCheck,
    title: 'Votre réservation est confirmée',
    text: 'Après cet échange, nous confirmons la réservation. Vous suivez chaque étape en ligne.',
  },
];

export function HomePage() {
  const settings = usePublicSettings();
  const featured = useOfferings({ featured: true, pageSize: 6 });
  const categories = useCategories();

  return (
    <>
      <section className="relative overflow-hidden bg-brand-900 text-white">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-40 [background:radial-gradient(60%_80%_at_85%_20%,var(--color-brand-600),transparent),radial-gradient(40%_60%_at_10%_90%,var(--color-champagne-600),transparent)]"
        />
        <div className="relative mx-auto max-w-6xl px-4 py-20 sm:py-28">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-champagne-400">
            Location et décoration événementielle
          </p>
          <h1 className="mt-4 max-w-3xl font-display text-5xl font-semibold leading-tight sm:text-6xl">
            Tout pour un événement réussi, sans compte à créer
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-brand-100">
            Mobilier, art de la table, éclairage et décoration sur mesure : composez votre demande
            en quelques minutes, nous vous rappelons pour tout confirmer ensemble.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <ButtonLink
              to="/catalogue"
              size="lg"
              className="bg-champagne-400 text-brand-900 hover:bg-champagne-200"
            >
              Découvrir le catalogue
              <ArrowRight aria-hidden="true" className="size-5" />
            </ButtonLink>
            <ButtonLink
              to="/suivi"
              size="lg"
              variant="ghost"
              className="text-white hover:bg-white/10"
            >
              Suivre une demande
            </ButtonLink>
          </div>
        </div>
      </section>

      <section aria-labelledby="comment" className="mx-auto max-w-6xl px-4 py-16">
        <h2 id="comment" className="font-display text-4xl font-semibold text-brand-800">
          Comment ça marche ?
        </h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="rounded-card border border-line bg-surface p-6">
              <span className="flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                <step.icon aria-hidden="true" className="size-6" />
              </span>
              <h3 className="mt-4 text-lg font-semibold">
                <span className="text-champagne-800">{index + 1}.</span> {step.title}
              </h3>
              <p className="mt-2 text-ink-muted">{step.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-ink-muted">
          Votre demande n’engage à rien : elle ne devient une réservation qu’après confirmation par
          téléphone.
        </p>
      </section>

      <section aria-labelledby="selection" className="bg-surface py-16">
        <div className="mx-auto max-w-6xl px-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="selection" className="font-display text-4xl font-semibold text-brand-800">
              Nos incontournables
            </h2>
            <Link
              to="/catalogue"
              className="font-medium text-brand-700 underline-offset-4 hover:underline"
            >
              Voir tout le catalogue
            </Link>
          </div>
          <div className="mt-8">
            {featured.isPending && (
              <CardSkeletons count={3} label="Chargement des prestations mises en avant…" />
            )}
            {featured.isError && (
              <ErrorState
                message={featured.error.message}
                onRetry={() => void featured.refetch()}
              />
            )}
            {featured.isSuccess && featured.data.data.length > 0 && (
              <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {featured.data.data.map((offering) => (
                  <li key={offering.id} className="flex">
                    <OfferingCard offering={offering} currency={settings.data?.currency} />
                  </li>
                ))}
              </ul>
            )}
            {featured.isSuccess && featured.data.data.length === 0 && (
              <p className="text-ink-muted">
                Le catalogue est en cours de préparation. Revenez bientôt !
              </p>
            )}
          </div>
        </div>
      </section>

      {categories.isSuccess && categories.data.length > 0 && (
        <section aria-labelledby="categories" className="mx-auto max-w-6xl px-4 py-16">
          <h2 id="categories" className="font-display text-4xl font-semibold text-brand-800">
            Parcourir par catégorie
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categories.data.map((category) => (
              <li key={category.slug}>
                <Link
                  to={`/catalogue?categorie=${category.slug}`}
                  className="flex h-full flex-col rounded-card border border-line bg-surface p-5 hover:border-brand-200 hover:bg-brand-50"
                >
                  <span className="text-lg font-semibold text-ink">{category.name}</span>
                  {category.description && (
                    <span className="mt-1 text-sm text-ink-muted">{category.description}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
