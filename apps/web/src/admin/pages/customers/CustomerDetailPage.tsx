import { CONTACT_CHANNEL_LABELS, CONTACT_OUTCOME_LABELS, formatPhone } from '@chimi/shared';
import { type FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiRequestError } from '../../../lib/api';
import { formatDateRange, formatDateTime, money } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { Field, TextArea, TextInput } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { ErrorState, LoadingState } from '../../../ui/States';
import { StatusBadge } from '../../../ui/StatusBadge';
import { useAnonymizeCustomer, useCustomer, useUpdateCustomer } from '../../hooks';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import type { CustomerDetail } from '../../types';
import { Card, PageHeader } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';
import { CallButton, EmailLink } from '../../ui/widgets';

export function CustomerDetailPage() {
  const { id } = useParams();
  const customer = useCustomer(id);
  if (customer.isPending) return <LoadingState label="Chargement de la fiche client…" />;
  if (customer.isError)
    return <ErrorState message={customer.error.message} onRetry={() => void customer.refetch()} />;
  return <CustomerView key={customer.data.id + customer.data.fullName} customer={customer.data} />;
}

function CustomerView({ customer }: { customer: CustomerDetail }) {
  const [editing, setEditing] = useState(false);
  const phoneHref = customer.phoneNormalized ? `tel:${customer.phoneNormalized}` : null;
  const phoneDisplay = customer.phoneNormalized
    ? formatPhone(customer.phoneNormalized)
    : customer.phone;

  return (
    <>
      <PageHeader
        back={{ to: '/admin/clients', label: 'Retour aux clients' }}
        title={customer.fullName}
        description={
          customer.organization ?? `Client depuis le ${formatDateTime(customer.createdAt)}`
        }
        actions={<CallButton phoneHref={phoneHref} phoneDisplay={phoneDisplay} />}
      />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card title={`Demandes (${customer.bookingRequests.length})`}>
          {customer.bookingRequests.length === 0 ? (
            <p className="text-ink-muted">Aucune demande.</p>
          ) : (
            <ul className="divide-y divide-line">
              {customer.bookingRequests.map((request) => (
                <li key={request.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      to={`/admin/demandes/${request.id}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      {request.eventType} ·{' '}
                      {formatDateRange(request.eventStartDate, request.eventEndDate)}
                    </Link>
                    <StatusBadge status={request.status} />
                  </div>
                  <p className="text-sm text-ink-muted">
                    {request.venueCity} · {request.reference} · estimation{' '}
                    {money(request.estimatedTotal)}
                  </p>
                  {request.recentContacts.map((contact, index) => (
                    <p key={index} className="mt-1 text-sm">
                      <span className="text-ink-muted">
                        {formatDateTime(contact.createdAt)} —{' '}
                        {CONTACT_CHANNEL_LABELS[contact.channel]},{' '}
                        {CONTACT_OUTCOME_LABELS[contact.outcome].toLowerCase()} :
                      </span>{' '}
                      {contact.note ?? '—'}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          {editing ? (
            <EditCustomer customer={customer} onDone={() => setEditing(false)} />
          ) : (
            <Card
              title="Coordonnées"
              actions={
                <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                  Modifier
                </Button>
              }
            >
              <div className="space-y-2">
                {phoneHref && (
                  <a href={phoneHref} className="block font-medium text-brand-700 hover:underline">
                    {phoneDisplay}
                  </a>
                )}
                <EmailLink email={customer.email} />
                {customer.organization && <p>{customer.organization}</p>}
              </div>
              <div className="mt-4 rounded-lg bg-canvas p-3">
                <p className="text-sm font-medium text-ink-muted">Notes internes</p>
                <p className="whitespace-pre-line">{customer.internalNotes || 'Aucune note.'}</p>
              </div>
            </Card>
          )}
          {customer.possibleDuplicates.length > 0 && (
            <Notice tone="warning" title="Autres fiches avec le même téléphone">
              <ul>
                {customer.possibleDuplicates.map((duplicate) => (
                  <li key={duplicate.id}>
                    <Link
                      to={`/admin/clients/${duplicate.id}`}
                      className="font-medium text-brand-700 underline"
                    >
                      {duplicate.fullName}
                    </Link>{' '}
                    {duplicate.email}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
          {customer.anonymizedAt ? (
            <Notice tone="info" title="Données effacées">
              Les renseignements personnels de ce client ont été effacés le{' '}
              {formatDateTime(customer.anonymizedAt)} (Loi 25).
            </Notice>
          ) : (
            <ForgetCustomer customer={customer} />
          )}
        </div>
      </div>
    </>
  );
}

/** Droit à l'effacement (Loi 25), à la demande du client. */
function ForgetCustomer({ customer }: { customer: CustomerDetail }) {
  const [open, setOpen] = useState(false);
  const anonymize = useAnonymizeCustomer(customer.id);
  const toast = useToast();
  return (
    <Card
      title="Effacer les données de ce client"
      description="À faire si le client le demande. Ses factures émises sont conservées (obligation fiscale)."
    >
      <Button variant="danger" onClick={() => setOpen(true)}>
        Effacer les données de ce client
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Effacer les données de ${customer.fullName} ?`}
        description="Nom, téléphone, adresse e-mail, notes, messages et courriels seront définitivement effacés. Impossible tant qu’une demande est en cours. Cette action ne peut pas être annulée."
        confirmLabel="Effacer définitivement"
        tone="danger"
        loading={anonymize.isPending}
        error={anonymize.error?.message}
        onConfirm={async () => {
          await anonymize.mutateAsync();
          toast('Les données du client ont été effacées.');
          setOpen(false);
        }}
      />
    </Card>
  );
}

function EditCustomer({ customer, onDone }: { customer: CustomerDetail; onDone: () => void }) {
  const [values, setValues] = useState({
    fullName: customer.fullName,
    email: customer.email ?? '',
    phone: customer.phone ?? '',
    organization: customer.organization ?? '',
    internalNotes: customer.internalNotes ?? '',
  });
  const update = useUpdateCustomer(customer.id);
  const toast = useToast();
  const fieldError = (field: string) =>
    update.error instanceof ApiRequestError
      ? update.error.fieldErrors.find((e) => e.field === field)?.messages[0]
      : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await update.mutateAsync(values);
      toast('Fiche client mise à jour.');
      onDone();
    } catch {
      // Erreurs affichées dans le formulaire.
    }
  };

  return (
    <Card title="Modifier les coordonnées">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nom complet" error={fieldError('fullName')}>
          {(props) => (
            <TextInput
              {...props}
              value={values.fullName}
              onChange={(e) => setValues({ ...values, fullName: e.target.value })}
            />
          )}
        </Field>
        <Field label="Téléphone" error={fieldError('phone')}>
          {(props) => (
            <TextInput
              {...props}
              type="tel"
              value={values.phone}
              onChange={(e) => setValues({ ...values, phone: e.target.value })}
            />
          )}
        </Field>
        <Field label="Adresse e-mail" error={fieldError('email')}>
          {(props) => (
            <TextInput
              {...props}
              type="email"
              value={values.email}
              onChange={(e) => setValues({ ...values, email: e.target.value })}
            />
          )}
        </Field>
        <Field label="Entreprise ou organisme" optional>
          {(props) => (
            <TextInput
              {...props}
              value={values.organization}
              onChange={(e) => setValues({ ...values, organization: e.target.value })}
            />
          )}
        </Field>
        <Field label="Notes internes" optional hint="Jamais visibles par le client.">
          {(props) => (
            <TextArea
              {...props}
              value={values.internalNotes}
              onChange={(e) => setValues({ ...values, internalNotes: e.target.value })}
            />
          )}
        </Field>
        {update.isError &&
          !(update.error instanceof ApiRequestError && update.error.fieldErrors.length) && (
            <Notice tone="error">{update.error.message}</Notice>
          )}
        <div className="flex gap-2">
          <Button type="submit" loading={update.isPending}>
            Enregistrer
          </Button>
          <Button variant="secondary" onClick={onDone}>
            Annuler
          </Button>
        </div>
      </form>
    </Card>
  );
}
