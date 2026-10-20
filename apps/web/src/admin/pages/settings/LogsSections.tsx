import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { formatDateTime } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { EmptyState, ErrorState, LoadingState } from '../../../ui/States';
import { useAuditLog, useNotifications, useRetryNotification } from '../../hooks';
import { Card } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';
import { FilterChips, Pagination, ToneBadge } from '../../ui/widgets';

const STATUS = [
  { value: '', label: 'Tous' },
  { value: 'FAILED', label: 'Non envoyés' },
  { value: 'PENDING', label: 'En attente' },
  { value: 'SENT', label: 'Envoyés' },
] as const;

export function NotificationsSection() {
  const [status, setStatus] = useState<(typeof STATUS)[number]['value']>('');
  const [page, setPage] = useState(1);
  const list = useNotifications(status, page);
  const retry = useRetryNotification();
  const toast = useToast();

  return (
    <Card
      title="Courriels"
      description="Accusés de réception, changements de statut et devis envoyés aux clients. Un courriel non envoyé peut être relancé."
    >
      <div className="mb-4">
        <FilterChips
          label="Filtrer"
          options={STATUS}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        />
      </div>
      {list.isPending && <LoadingState />}
      {list.isError && <ErrorState message={list.error.message} />}
      {list.data && list.data.data.length === 0 && (
        <EmptyState title="Aucun courriel ici" description="Choisissez un autre filtre." />
      )}
      {list.data && list.data.data.length > 0 && (
        <>
          <ul className="divide-y divide-line">
            {list.data.data.map((n) => (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{n.subject}</p>
                  <p className="text-sm text-ink-muted">
                    À {n.recipient} · {formatDateTime(n.createdAt)}
                    {n.bookingReference ? ` · ${n.bookingReference}` : ''}
                  </p>
                  {n.lastError && n.status !== 'SENT' && (
                    <p className="text-sm text-status-danger-fg">Erreur : {n.lastError}</p>
                  )}
                </div>
                <span className="flex items-center gap-2">
                  <ToneBadge
                    tone={
                      n.status === 'SENT' ? 'success' : n.status === 'FAILED' ? 'danger' : 'warning'
                    }
                  >
                    {n.status === 'SENT'
                      ? 'Envoyé'
                      : n.status === 'FAILED'
                        ? 'Non envoyé'
                        : 'En attente'}
                  </ToneBadge>
                  {n.status !== 'SENT' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<RotateCcw aria-hidden="true" className="size-4" />}
                      loading={retry.isPending && retry.variables === n.id}
                      onClick={() =>
                        retry.mutate(n.id, {
                          onSuccess: () =>
                            toast('Nouvel envoi programmé (dans moins d’une minute).'),
                        })
                      }
                    >
                      Relancer
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageCount={list.data.meta.pageCount} onChange={setPage} />
        </>
      )}
    </Card>
  );
}

/** Traduction des actions techniques du journal en phrases lisibles. */
const ACTIONS: Record<string, string> = {
  'auth.login': 'Connexion',
  'auth.logout': 'Déconnexion',
  'auth.login_failed': 'Échec de connexion',
  'auth.locked': 'Compte verrouillé après trop d’échecs',
  'auth.password_changed': 'Mot de passe changé',
  'admin.create': 'Compte créé',
  'admin.activate': 'Compte réactivé',
  'admin.deactivate': 'Compte désactivé',
  'booking.update': 'Demande modifiée',
  'booking.status.to_contact': 'Demande marquée « À contacter »',
  'booking.status.awaiting_customer': 'Demande en attente du client',
  'booking.status.confirmed': 'Réservation confirmée',
  'booking.status.refused': 'Demande refusée',
  'booking.status.cancelled': 'Demande annulée',
  'booking.status.completed': 'Événement terminé',
  'customer.update': 'Fiche client modifiée',
  'offering.create': 'Élément du catalogue ajouté',
  'offering.update': 'Élément du catalogue modifié',
  'offering.delete': 'Élément du catalogue supprimé',
  'category.create': 'Catégorie ajoutée',
  'category.update': 'Catégorie modifiée',
  'category.delete': 'Catégorie supprimée',
  'quote.create': 'Devis préparé',
  'quote.update': 'Devis modifié',
  'quote.send': 'Devis envoyé',
  'quote.accept': 'Devis accepté',
  'quote.decline': 'Devis refusé',
  'quote.duplicate': 'Nouvelle version de devis',
  'quote.delete': 'Devis supprimé',
  'invoice.create_draft': 'Facture préparée',
  'invoice.update_draft': 'Facture brouillon modifiée',
  'invoice.delete_draft': 'Facture brouillon supprimée',
  'invoice.issue': 'Facture émise',
  'invoice.credit_note': 'Facture annulée par un avoir',
  'payment.record': 'Paiement enregistré',
  'payment.cancel': 'Paiement annulé',
  'settings.update': 'Paramètres modifiés',
  'tax_rate.update': 'Taxe modifiée',
  'tax_rate.create': 'Taxe ajoutée',
};

export function AuditSection() {
  const [page, setPage] = useState(1);
  const log = useAuditLog(page);
  return (
    <Card
      title="Journal des opérations"
      description="Qui a fait quoi, et quand. Il ne peut pas être modifié."
    >
      {log.isPending && <LoadingState />}
      {log.isError && <ErrorState message={log.error.message} />}
      {log.data && (
        <>
          <ul className="divide-y divide-line">
            {log.data.data.map((entry) => (
              <li key={entry.id} className="py-2">
                <p className="font-medium">{ACTIONS[entry.action] ?? entry.action}</p>
                <p className="text-sm text-ink-muted">
                  {formatDateTime(entry.createdAt)} · {entry.adminName ?? 'Système ou client'}
                </p>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageCount={log.data.meta.pageCount} onChange={setPage} />
        </>
      )}
    </Card>
  );
}
