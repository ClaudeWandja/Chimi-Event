import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../lib/api';

interface HealthResponse {
  status: 'ok';
  database: 'ok';
}

/**
 * Page d'accueil provisoire de la phase 1 (fondations) : elle indique honnêtement
 * que le site est en construction et vérifie la liaison avec le serveur.
 * Elle sera remplacée par la vraie page d'accueil en phase 3.
 */
export function HomePage() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => apiRequest<HealthResponse>('/health'),
  });

  return (
    <section className="mx-auto max-w-3xl px-4 py-16 sm:py-24">
      <p className="text-sm font-semibold uppercase tracking-widest text-champagne-800">
        Site en construction
      </p>
      <h1 className="mt-3 font-display text-4xl font-semibold text-brand-800 sm:text-5xl">
        Location de matériel et décoration pour vos événements
      </h1>
      <p className="mt-6 text-lg text-ink-muted">
        Le catalogue des prestations et le formulaire de demande de réservation seront bientôt
        disponibles sur ce site.
      </p>

      <div className="mt-10 rounded-card border border-line bg-surface p-5" aria-live="polite">
        <h2 className="font-semibold">État du service</h2>
        {health.isPending && <p className="mt-2 text-ink-muted">Vérification en cours…</p>}
        {health.isSuccess && (
          <p className="mt-2 text-status-success-fg">Le serveur et la base de données répondent.</p>
        )}
        {health.isError && (
          <div className="mt-2">
            <p className="text-status-danger-fg">{health.error.message}</p>
            <button
              type="button"
              onClick={() => void health.refetch()}
              className="mt-3 rounded-lg border border-line px-3 py-2 text-sm font-medium hover:bg-brand-50"
            >
              Réessayer
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
