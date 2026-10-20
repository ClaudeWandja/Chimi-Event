import { Link } from 'react-router';
import { useState } from 'react';
import { formatDateLong } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { Notice } from '../../../ui/Notice';
import { ErrorState, LoadingState } from '../../../ui/States';
import { useAnonymizeExpired, usePrivacy } from '../../hooks';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Card } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';

/** Durée de conservation et anonymisation des anciennes demandes (Loi 25). */
export function PrivacySection() {
  const privacy = usePrivacy();
  const anonymize = useAnonymizeExpired();
  const toast = useToast();
  const [open, setOpen] = useState(false);

  if (privacy.isPending) return <LoadingState />;
  if (privacy.isError)
    return <ErrorState message={privacy.error.message} onRetry={() => void privacy.refetch()} />;
  const data = privacy.data;

  return (
    <div className="space-y-6">
      <Card
        title="Conservation des renseignements personnels"
        description="Loi 25 (Québec) : on ne garde les renseignements personnels que le temps nécessaire."
      >
        <ul className="list-disc space-y-2 pl-5 text-ink">
          <li>
            Durée de conservation : <strong>{data.retentionMonths} mois</strong> après l’événement
            (modifiable dans{' '}
            <Link to="/admin/parametres/entreprise" className="text-brand-700 underline">
              Entreprise
            </Link>
            ).
          </li>
          <li>
            Les demandes clôturées dont l’événement date d’avant le{' '}
            <strong>{formatDateLong(data.cutoffDate)}</strong> perdent leurs renseignements
            personnels (lieu précis, messages, notes, courriels). Le client est anonymisé quand
            toutes ses demandes le sont.
          </li>
          <li>
            Les factures émises sont conservées intactes : la loi fiscale impose de les garder six
            ans.
          </li>
          <li>
            {data.automatic
              ? 'L’anonymisation est faite automatiquement chaque jour.'
              : 'L’anonymisation automatique est désactivée : lancez-la vous-même régulièrement.'}
          </li>
        </ul>
        <dl className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg bg-canvas p-3">
            <dt className="text-sm text-ink-muted">À anonymiser maintenant</dt>
            <dd className="text-2xl font-semibold">{data.eligibleRequests}</dd>
          </div>
          <div className="rounded-lg bg-canvas p-3">
            <dt className="text-sm text-ink-muted">Demandes déjà anonymisées</dt>
            <dd className="text-2xl font-semibold">{data.alreadyAnonymizedRequests}</dd>
          </div>
          <div className="rounded-lg bg-canvas p-3">
            <dt className="text-sm text-ink-muted">Clients anonymisés</dt>
            <dd className="text-2xl font-semibold">{data.anonymizedCustomers}</dd>
          </div>
        </dl>
        <Button
          className="mt-5"
          variant="secondary"
          disabled={data.eligibleRequests === 0}
          onClick={() => setOpen(true)}
        >
          Anonymiser maintenant
        </Button>
        {data.eligibleRequests === 0 && (
          <p className="mt-2 text-sm text-ink-muted">
            Aucune demande n’a dépassé la durée de conservation.
          </p>
        )}
      </Card>

      <Notice tone="info" title="Une personne demande l’effacement de ses données ?">
        Ouvrez sa fiche dans{' '}
        <Link to="/admin/clients" className="font-medium underline">
          Clients
        </Link>{' '}
        puis utilisez « Effacer les données de ce client ». La politique de confidentialité publiée
        sur le site doit indiquer la personne responsable de la protection des renseignements
        personnels de l’entreprise.
      </Notice>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Anonymiser les anciennes demandes ?"
        description={`${data.eligibleRequests} demande(s) perdront définitivement leurs renseignements personnels. Cette action ne peut pas être annulée.`}
        confirmLabel="Anonymiser"
        tone="danger"
        loading={anonymize.isPending}
        error={anonymize.error?.message}
        onConfirm={async () => {
          const result = await anonymize.mutateAsync();
          toast(
            `${result.anonymizedRequests} demande(s) et ${result.anonymizedCustomers} client(s) anonymisés.`,
          );
          setOpen(false);
        }}
      />
    </div>
  );
}
