import { usePublicSettings } from '../lib/queries';

/**
 * Politique de protection des renseignements personnels (Loi 25, Québec).
 * Elle décrit fidèlement ce que fait l'application ; l'entreprise doit la relire,
 * la compléter (responsable désigné) et la faire valider avant la mise en ligne.
 */
export function PrivacyPage() {
  const settings = usePublicSettings();
  const name = settings.data?.businessName ?? 'L’entreprise';
  const contact = settings.data?.email;

  return (
    <article className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="font-display text-5xl font-semibold text-brand-800">
        Protection des renseignements personnels
      </h1>
      <div className="mt-8 space-y-6 text-ink [&_h2]:mt-8 [&_h2]:text-2xl [&_h2]:font-semibold [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6">
        <p>
          {name} recueille uniquement les renseignements nécessaires pour traiter votre demande de
          réservation. Cette page explique lesquels, pourquoi, et comment exercer vos droits.
        </p>

        <h2>Renseignements recueillis</h2>
        <ul>
          <li>
            Vos coordonnées : nom, adresse e-mail, numéro de téléphone et, si vous l’indiquez, votre
            organisme.
          </li>
          <li>
            Les détails de votre événement : type, dates, lieu, nombre d’invités, prestations
            souhaitées et message.
          </li>
        </ul>
        <p>Aucune donnée bancaire n’est demandée ni conservée sur ce site.</p>

        <h2>Pourquoi nous les utilisons</h2>
        <ul>
          <li>Étudier votre demande et vérifier les disponibilités.</li>
          <li>
            Vous appeler ou vous écrire au sujet de votre demande, préparer un devis et une facture.
          </li>
          <li>
            Vous envoyer les courriels liés à votre demande (accusé de réception, changements de
            statut).
          </li>
        </ul>
        <p>Vos renseignements ne sont ni vendus ni utilisés à des fins publicitaires.</p>

        <h2>Consentement</h2>
        <p>
          Vous donnez votre consentement en cochant la case prévue avant d’envoyer votre demande. La
          date de ce consentement est conservée avec la demande.
        </p>

        <h2>Conservation et sécurité</h2>
        <p>
          Les renseignements sont conservés le temps nécessaire au traitement de votre demande et
          aux obligations comptables, puis anonymisés. L’accès est réservé aux personnes autorisées
          de l’entreprise, protégé par mot de passe, et chaque opération importante est journalisée.
          Votre lien de suivi est personnel : ne le partagez pas.
        </p>

        <h2>Vos droits</h2>
        <p>
          Vous pouvez demander à consulter, corriger ou supprimer vos renseignements, ou retirer
          votre consentement
          {contact ? (
            <>
              , en écrivant à{' '}
              <a href={`mailto:${contact}`} className="font-medium text-brand-700 underline">
                {contact}
              </a>
            </>
          ) : null}
          . Nous vous répondrons dans un délai de 30 jours.
        </p>
      </div>
    </article>
  );
}
