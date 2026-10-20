import { formatPhone } from '@chimi/shared';
import { AlertTriangle, CheckCircle2, FilePlus2, Pencil, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiRequestError } from '../../../lib/api';
import { formatDateRange, formatDateTime, formatPrice, money } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { Field, TextArea } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { EmptyState, ErrorState, LoadingState } from '../../../ui/States';
import { StatusBadge } from '../../../ui/StatusBadge';
import { useCreateInvoice, useCreateQuote, useRequest, useUpdateRequest } from '../../hooks';
import type { RequestDetail } from '../../types';
import { Card, PageHeader } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';
import { CallButton, EmailLink, InvoiceStatusBadge, QuoteStatusBadge } from '../../ui/widgets';
import { ContactPanel } from './ContactPanel';
import { EditRequestPanel } from './EditRequestPanel';
import { NEXT_STEP } from './next-steps';
import { StatusActions } from './StatusActions';

/** Fiche d'une demande : tout ce qu'il faut pour la traiter sans changer de page. */
export function RequestDetailPage() {
  const { id } = useParams();
  const request = useRequest(id);

  if (request.isPending) return <LoadingState label="Chargement de la demande…" />;
  if (request.isError) {
    return request.error instanceof ApiRequestError && request.error.status === 404 ? (
      <EmptyState
        title="Cette demande est introuvable"
        description="Elle a peut-être été saisie avec une autre adresse. Revenez à la liste des demandes."
        action={
          <Link to="/admin/demandes" className="font-medium text-brand-700 underline">
            Retour aux demandes
          </Link>
        }
      />
    ) : (
      <ErrorState message={request.error.message} onRetry={() => void request.refetch()} />
    );
  }
  return <RequestDetailView request={request.data} />;
}

function RequestDetailView({ request }: { request: RequestDetail }) {
  const [editing, setEditing] = useState(false);
  const editable = ['PENDING_REVIEW', 'TO_CONTACT', 'AWAITING_CUSTOMER'].includes(request.status);
  const phoneHref = request.customer.phoneNormalized
    ? `tel:${request.customer.phoneNormalized}`
    : null;

  return (
    <>
      <PageHeader
        back={{
          to:
            request.status === 'CONFIRMED' || request.status === 'COMPLETED'
              ? '/admin/reservations'
              : '/admin/demandes',
          label: 'Retour à la liste',
        }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {request.customer.fullName}
            <StatusBadge status={request.status} />
          </span>
        }
        description={`${request.event.type} · ${formatDateRange(request.event.startDate, request.event.endDate)} · ${request.event.venueCity} · ${request.reference}`}
        actions={<CallButton phoneHref={phoneHref} phoneDisplay={request.customer.phoneDisplay} />}
      />

      {request.anonymizedAt && (
        <Notice tone="info" className="mb-6" title="Demande anonymisée">
          Les renseignements personnels de cette demande ont été effacés le{' '}
          {formatDateTime(request.anonymizedAt)} (Loi 25).
        </Notice>
      )}
      <section
        aria-labelledby="prochaine-etape"
        className="mb-6 space-y-3 rounded-card border-2 border-brand-100 bg-surface p-5"
      >
        <h2 id="prochaine-etape" className="text-lg font-semibold">
          Prochaine étape
        </h2>
        <p className="text-ink">{NEXT_STEP[request.status]}</p>
        <StatusActions request={request} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          {editing ? (
            <EditRequestPanel request={request} onDone={() => setEditing(false)} />
          ) : (
            <Card
              title="Prestations demandées"
              description={`Du ${formatDateRange(request.event.startDate, request.event.endDate)} (${request.event.days} jour${request.event.days > 1 ? 's' : ''}). Disponibilités calculées sur les réservations déjà confirmées.`}
              actions={
                editable ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditing(true)}
                    icon={<Pencil aria-hidden="true" className="size-4" />}
                  >
                    Modifier la demande
                  </Button>
                ) : undefined
              }
            >
              <ul className="divide-y divide-line">
                {request.items.map((item) => (
                  <li key={item.id} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {item.name} <span className="text-ink-muted">× {item.quantity}</span>
                        </p>
                        <p className="text-sm text-ink-muted">
                          {item.pricingUnit === 'ON_QUOTE'
                            ? 'Sur devis'
                            : `${formatPrice(item.unitPrice, item.pricingUnit, request.currency)} (prix au moment de la demande)`}
                        </p>
                        {!item.offering.isActive && (
                          <p className="text-sm text-status-warning-fg">
                            Cet élément a été désactivé depuis.
                          </p>
                        )}
                      </div>
                      {item.availability &&
                        (item.availability.sufficient ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-status-success-bg px-2.5 py-1 text-sm font-medium text-status-success-fg">
                            <CheckCircle2 aria-hidden="true" className="size-4" />
                            Disponible ({item.availability.available} sur{' '}
                            {item.availability.capacity})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-status-danger-bg px-2.5 py-1 text-sm font-medium text-status-danger-fg">
                            <AlertTriangle aria-hidden="true" className="size-4" />
                            Insuffisant
                          </span>
                        ))}
                    </div>
                    {item.availability?.messages.map((message) => (
                      <p key={message} className="mt-1 text-sm text-status-danger-fg">
                        {message}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-line pt-3 text-sm text-ink-muted">
                Estimation au moment de la demande :{' '}
                <strong className="text-ink">
                  {money(request.estimatedTotal, request.currency)}
                </strong>{' '}
                hors taxes
                {request.items.some((i) => i.pricingUnit === 'ON_QUOTE')
                  ? ', hors prestations sur devis'
                  : ''}
                .
              </p>
              {request.status === 'CONFIRMED' && (
                <p className="mt-2 text-sm text-ink-muted">
                  Pour modifier une réservation confirmée, mettez-la d’abord « En attente du client
                  » : le matériel sera libéré jusqu’à la nouvelle confirmation.
                </p>
              )}
            </Card>
          )}

          <Card title="Événement">
            <dl className="grid gap-3 sm:grid-cols-2">
              <Info label="Type" value={request.event.type} />
              <Info
                label="Dates"
                value={formatDateRange(request.event.startDate, request.event.endDate)}
              />
              <Info
                label="Lieu"
                value={[
                  request.event.venueName,
                  request.event.venueAddress,
                  request.event.venueCity,
                ]
                  .filter(Boolean)
                  .join(', ')}
              />
              <Info
                label="Invités"
                value={request.event.guestCount ? String(request.event.guestCount) : 'Non précisé'}
              />
            </dl>
            {request.customerMessage && (
              <div className="mt-4 rounded-lg bg-canvas p-3">
                <p className="text-sm font-medium text-ink-muted">Message du client</p>
                <p className="whitespace-pre-line text-ink">{request.customerMessage}</p>
              </div>
            )}
          </Card>

          <DocumentsCard request={request} />
          <InternalNotes request={request} />
        </div>

        <div className="space-y-6">
          <Card
            title="Client"
            actions={
              <Link
                to={`/admin/clients/${request.customer.id}`}
                className="text-sm font-medium text-brand-700 hover:underline"
              >
                Fiche client
              </Link>
            }
          >
            <p className="text-lg font-medium">{request.customer.fullName}</p>
            {request.customer.organization && (
              <p className="text-ink-muted">{request.customer.organization}</p>
            )}
            <div className="mt-3 space-y-2">
              {phoneHref && (
                <a href={phoneHref} className="block font-medium text-brand-700 hover:underline">
                  {request.customer.phoneNormalized
                    ? formatPhone(request.customer.phoneNormalized)
                    : request.customer.phone}
                </a>
              )}
              <EmailLink email={request.customer.email} />
            </div>
            {request.customer.internalNotes && (
              <p className="mt-3 rounded-lg bg-canvas p-3 text-sm">
                {request.customer.internalNotes}
              </p>
            )}
            {request.customer.possibleDuplicates.length > 0 && (
              <Notice tone="warning" className="mt-3" title="Même téléphone qu’un autre client">
                <ul className="space-y-1">
                  {request.customer.possibleDuplicates.map((duplicate) => (
                    <li key={duplicate.id}>
                      <Link
                        to={`/admin/clients/${duplicate.id}`}
                        className="inline-flex items-center gap-1 font-medium text-brand-700 underline"
                      >
                        <Users aria-hidden="true" className="size-4" />
                        {duplicate.fullName}
                      </Link>{' '}
                      {duplicate.email}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-sm">Vérifiez s’il s’agit de la même personne.</p>
              </Notice>
            )}
          </Card>

          <ContactPanel request={request} />

          <Card title="Historique">
            <ol className="space-y-3 border-l-2 border-brand-100 pl-4">
              {request.history.map((entry) => (
                <li key={entry.id}>
                  <p className="font-medium">{entry.toLabel}</p>
                  {entry.note && <p className="text-sm text-ink">{entry.note}</p>}
                  <p className="text-xs text-ink-muted">
                    {formatDateTime(entry.createdAt)} · {entry.adminName ?? 'Envoi par le client'}
                    {entry.phoneConfirmed ? ' · confirmé par téléphone' : ''}
                    {entry.customerNotified ? ' · client prévenu' : ''}
                  </p>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-ink-muted">
              Consentement du client enregistré le {formatDateTime(request.consentAt)}.
            </p>
          </Card>

          {request.notifications.length > 0 && (
            <Card title="Courriels">
              <ul className="space-y-2">
                {request.notifications.map((n) => (
                  <li key={n.id} className="text-sm">
                    <p className="font-medium">{n.subject}</p>
                    <p
                      className={n.status === 'FAILED' ? 'text-status-danger-fg' : 'text-ink-muted'}
                    >
                      {n.status === 'SENT'
                        ? `Envoyé le ${formatDateTime(n.sentAt!)}`
                        : n.status === 'PENDING'
                          ? 'En cours d’envoi'
                          : `Non envoyé : ${n.lastError ?? 'erreur'}`}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}

function DocumentsCard({ request }: { request: RequestDetail }) {
  const createQuote = useCreateQuote();
  const createInvoice = useCreateInvoice();
  const navigate = useNavigate();
  const toast = useToast();
  const accepted = request.quotes.find((q) => q.status === 'ACCEPTED');
  const closed = request.status === 'REFUSED' || request.status === 'CANCELLED';
  const canInvoice =
    (request.status === 'CONFIRMED' || request.status === 'COMPLETED' || accepted) && !closed;
  const error = createQuote.error ?? createInvoice.error;

  return (
    <Card
      title="Devis et factures"
      actions={
        !closed && (
          <>
            <Button
              variant="secondary"
              size="sm"
              loading={createQuote.isPending}
              icon={<FilePlus2 aria-hidden="true" className="size-4" />}
              onClick={() =>
                createQuote.mutate(request.id, {
                  onSuccess: (quote) => {
                    toast(`Devis ${quote.number} préparé.`);
                    navigate(`/admin/devis/${quote.id}`);
                  },
                })
              }
            >
              Préparer un devis
            </Button>
            {canInvoice && (
              <Button
                variant="secondary"
                size="sm"
                loading={createInvoice.isPending}
                icon={<FilePlus2 aria-hidden="true" className="size-4" />}
                onClick={() =>
                  createInvoice.mutate(
                    { bookingRequestId: request.id, quoteId: accepted?.id },
                    {
                      onSuccess: (invoice) => {
                        toast('Facture préparée (brouillon).');
                        navigate(`/admin/factures/${invoice.id}`);
                      },
                    },
                  )
                }
              >
                Préparer la facture{accepted ? ` (devis ${accepted.number})` : ''}
              </Button>
            )}
          </>
        )
      }
    >
      {error && (
        <Notice tone="error" className="mb-3">
          {error.message}
        </Notice>
      )}
      {request.quotes.length === 0 && request.invoices.length === 0 ? (
        <p className="text-ink-muted">Aucun devis ni facture pour cette demande.</p>
      ) : (
        <ul className="divide-y divide-line">
          {request.quotes.map((quote) => (
            <li key={quote.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <Link
                to={`/admin/devis/${quote.id}`}
                className="font-medium text-brand-700 hover:underline"
              >
                Devis {quote.number}
              </Link>
              <span className="flex items-center gap-2">
                {money(quote.total, request.currency)}
                <QuoteStatusBadge status={quote.status} />
              </span>
            </li>
          ))}
          {request.invoices.map((invoice) => (
            <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <Link
                to={`/admin/factures/${invoice.id}`}
                className="font-medium text-brand-700 hover:underline"
              >
                {invoice.kind === 'CREDIT_NOTE' ? 'Avoir' : 'Facture'}{' '}
                {invoice.number ?? '(brouillon)'}
              </Link>
              <span className="flex items-center gap-2">
                {money(invoice.total, request.currency)}
                <InvoiceStatusBadge status={invoice.status} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function InternalNotes({ request }: { request: RequestDetail }) {
  const [notes, setNotes] = useState(request.internalNotes ?? '');
  const update = useUpdateRequest(request.id);
  const toast = useToast();
  const changed = notes !== (request.internalNotes ?? '');
  return (
    <Card
      title="Notes internes"
      description="Visibles uniquement par l’équipe, jamais par le client."
    >
      <Field label="Notes">
        {(props) => (
          <TextArea {...props} value={notes} onChange={(event) => setNotes(event.target.value)} />
        )}
      </Field>
      {update.isError && (
        <Notice tone="error" className="mt-2">
          {update.error.message}
        </Notice>
      )}
      <Button
        className="mt-3"
        variant="secondary"
        disabled={!changed}
        loading={update.isPending}
        onClick={() =>
          update.mutate(
            { version: request.version, internalNotes: notes },
            { onSuccess: () => toast('Notes enregistrées.') },
          )
        }
      >
        Enregistrer les notes
      </Button>
    </Card>
  );
}
