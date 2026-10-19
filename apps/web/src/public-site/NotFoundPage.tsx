import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-xl px-4 py-24">
      <h1 className="font-display text-3xl font-semibold text-brand-800">Page introuvable</h1>
      <p className="mt-4 text-ink-muted">
        L’adresse saisie ne correspond à aucune page. Elle a peut-être été déplacée.
      </p>
      <Link
        to="/"
        className="mt-6 inline-block rounded-lg bg-brand-700 px-4 py-2.5 font-medium text-white hover:bg-brand-800"
      >
        Revenir à l’accueil
      </Link>
    </section>
  );
}
