import { phoneHref } from '@chimi/shared';
import { CheckCircle2, Mail, PhoneCall, Search } from 'lucide-react';
import { useState } from 'react';
import { usePublicSettings } from '../../lib/queries';
import { ButtonLink } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { readLastRequest } from './last-request';

/** Confirmation de réception : la demande est enregistrée, pas encore confirmée. */
export function RequestSentPage() {
  const [result] = useState(readLastRequest);
  const settings = usePublicSettings();

  if (!result) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Aucune demande récente à afficher"
          description="Si vous avez envoyé une demande, retrouvez-la grâce au lien reçu par courriel, ou avec sa référence et votre adresse e-mail."
          action={<ButtonLink to="/suivi">Suivre une demande</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-16">
      <div className="rounded-card border border-line bg-surface p-6 text-center sm:p-10">
        <CheckCircle2 aria-hidden="true" className="mx-auto size-14 text-status-success-fg" />
        <h1 className="mt-4 font-display text-4xl font-semibold text-brand-800 sm:text-5xl">
          Demande bien reçue !
        </h1>
        <p className="mt-4 text-lg text-ink-muted">Votre référence</p>
        <p
          className="mt-1 font-mono text-3xl font-semibold tracking-wider text-ink"
          aria-label={`Référence ${result.reference.split('').join(' ')}`}
        >
          {result.reference}
        </p>
        <p className="mx-auto mt-6 max-w-xl text-ink">
          <strong>Ce n’est pas encore une réservation confirmée.</strong> {result.nextStep}
        </p>
      </div>

      <ol className="mt-8 space-y-4">
        <li className="flex gap-4 rounded-card border border-line bg-surface p-5">
          <Mail aria-hidden="true" className="size-6 shrink-0 text-brand-700" />
          <p>
            Un courriel de confirmation vient de vous être envoyé avec votre lien de suivi
            personnel.
          </p>
        </li>
        <li className="flex gap-4 rounded-card border border-line bg-surface p-5">
          <PhoneCall aria-hidden="true" className="size-6 shrink-0 text-brand-700" />
          <p>
            Nous vous appellerons pour vérifier les disponibilités et les détails.
            {settings.data?.phone && (
              <>
                {' '}
                Une question d’ici là ? Appelez-nous au{' '}
                <a
                  className="font-medium text-brand-700 underline"
                  href={phoneHref(settings.data.phone)}
                >
                  {settings.data.phone}
                </a>
                .
              </>
            )}
          </p>
        </li>
        <li className="flex gap-4 rounded-card border border-line bg-surface p-5">
          <Search aria-hidden="true" className="size-6 shrink-0 text-brand-700" />
          <p>Vous pouvez suivre l’avancement de votre demande à tout moment.</p>
        </li>
      </ol>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink to={`/suivi/${result.trackingToken}`} size="lg">
          Suivre ma demande
        </ButtonLink>
        <ButtonLink to="/catalogue" size="lg" variant="secondary">
          Retour au catalogue
        </ButtonLink>
      </div>
    </div>
  );
}
