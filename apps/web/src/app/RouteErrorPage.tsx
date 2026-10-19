import { Link } from 'react-router';

/** Affichée si une page plante : message clair et moyen de repartir. */
export function RouteErrorPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 px-4 py-16">
      <h1 className="font-display text-3xl font-semibold text-brand-800">
        Cette page n’a pas pu s’afficher
      </h1>
      <p className="text-ink-muted">
        Un problème inattendu est survenu. Rechargez la page ; si le problème persiste, revenez à
        l’accueil et réessayez un peu plus tard.
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-brand-700 px-4 py-2.5 font-medium text-white hover:bg-brand-800"
        >
          Recharger la page
        </button>
        <Link
          to="/"
          className="rounded-lg border border-line bg-surface px-4 py-2.5 font-medium text-ink hover:bg-brand-50"
        >
          Revenir à l’accueil
        </Link>
      </div>
    </main>
  );
}
