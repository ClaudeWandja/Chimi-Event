import { formatDateLong } from '@chimi/shared';
import { Copy, Download, FilePlus2, Send, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiRequestError } from '../../../lib/api';
import { formatDateTime } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { buttonClasses } from '../../../ui/button-classes';
import { Field, TextArea, TextInput } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { ErrorState, LoadingState } from '../../../ui/States';
import {
  useCreateInvoice,
  useDeleteQuote,
  useDuplicateQuote,
  useQuote,
  useQuoteAction,
} from '../../hooks';
import type { QuoteDetail } from '../../types';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Card, PageHeader } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';
import { QuoteStatusBadge } from '../../ui/widgets';
import { DocumentTable } from './DocumentTable';
import { type EditableDocument, linesPayload, linesProblems, toEditable } from './document-editing';
import { LinesEditor } from './LinesEditor';

export function QuotePage() {
  const { id } = useParams();
  const quote = useQuote(id);
  if (quote.isPending) return <LoadingState label="Chargement du devis…" />;
  if (quote.isError)
    return <ErrorState message={quote.error.message} onRetry={() => void quote.refetch()} />;
  // La clé recharge l'éditeur quand le devis change côté serveur.
  return (
    <QuoteView
      key={`${quote.data.id}-${quote.data.status}-${quote.data.total}`}
      quote={quote.data}
    />
  );
}

type Pending = 'send' | 'accept' | 'decline' | 'delete' | null;

function QuoteView({ quote }: { quote: QuoteDetail }) {
  const [doc, setDoc] = useState<EditableDocument>({
    lines: toEditable(quote.lines),
    discountType: quote.discountType,
    discountValue: quote.discountValue,
  });
  const [validUntil, setValidUntil] = useState(quote.validUntil);
  const [terms, setTerms] = useState(quote.terms ?? '');
  const [notes, setNotes] = useState(quote.notes ?? '');
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const action = useQuoteAction(quote.id);
  const duplicate = useDuplicateQuote();
  const remove = useDeleteQuote();
  const createInvoice = useCreateInvoice();
  const navigate = useNavigate();
  const toast = useToast();
  const touch =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setDirty(true);
    };

  const save = async () => {
    const found = linesProblems(doc.lines);
    setProblems(found);
    if (found.length) return;
    await action.mutateAsync({
      action: 'update',
      body: {
        lines: linesPayload(doc.lines),
        discountType: doc.discountType,
        discountValue: doc.discountType === 'NONE' ? 0 : doc.discountValue,
        validUntil,
        terms,
        notes,
      },
    });
    setDirty(false);
    toast('Devis enregistré.');
  };

  const run = async (kind: Exclude<Pending, null>) => {
    if (kind === 'delete') {
      await remove.mutateAsync(quote.id);
      toast(`Devis ${quote.number} supprimé.`);
      navigate(`/admin/demandes/${quote.bookingRequest.id}`);
      return;
    }
    await action.mutateAsync({ action: kind });
    toast(
      kind === 'send'
        ? `Devis envoyé à ${quote.customer.email}.`
        : kind === 'accept'
          ? 'Devis marqué comme accepté. Vous pouvez préparer la facture.'
          : 'Devis marqué comme refusé.',
    );
    setPending(null);
  };

  const errorMessage = (action.error ?? duplicate.error ?? createInvoice.error)?.message;
  const actionable = quote.status === 'DRAFT' || quote.status === 'SENT';

  return (
    <>
      <PageHeader
        back={{
          to: `/admin/demandes/${quote.bookingRequest.id}`,
          label: `Retour à la demande ${quote.bookingRequest.reference}`,
        }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            Devis {quote.number}
            <QuoteStatusBadge status={quote.status} expired={quote.isExpired} />
          </span>
        }
        description={`${quote.customer.fullName} · valable jusqu’au ${formatDateLong(quote.validUntil)}${quote.sentAt ? ` · envoyé le ${formatDateTime(quote.sentAt)}` : ''}`}
        actions={
          <a
            href={`/api/v1/admin/quotes/${quote.id}/pdf`}
            target="_blank"
            rel="noreferrer"
            className={buttonClasses('secondary')}
          >
            <Download aria-hidden="true" className="size-4" />
            Voir le PDF
          </a>
        }
      />

      {quote.isExpired && (
        <Notice tone="warning" className="mb-4" title="Ce devis a expiré">
          Créez une nouvelle version pour proposer de nouvelles conditions au client.
        </Notice>
      )}
      {quote.warnings.map((warning) => (
        <Notice key={warning} tone="warning" className="mb-4">
          {warning}
        </Notice>
      ))}
      {errorMessage && (
        <Notice tone="error" className="mb-4">
          {errorMessage}
        </Notice>
      )}

      <Card
        title="Contenu du devis"
        description={
          quote.isEditable
            ? 'Brouillon : modifiable jusqu’à son envoi. Les totaux sont recalculés par le serveur à l’enregistrement.'
            : 'Ce devis a été envoyé : il n’est plus modifiable.'
        }
      >
        {quote.isEditable ? (
          <LinesEditor
            value={doc}
            onChange={touch(setDoc)}
            taxes={quote.taxLines}
            currency={quote.currency}
          />
        ) : (
          <DocumentTable
            lines={quote.lines}
            subtotal={quote.subtotal}
            discountTotal={quote.discountTotal}
            taxLines={quote.taxLines}
            total={quote.total}
            currency={quote.currency}
          />
        )}
      </Card>

      {quote.isEditable && (
        <Card title="Validité et conditions" className="mt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Valable jusqu’au">
              {(props) => (
                <TextInput
                  {...props}
                  type="date"
                  value={validUntil}
                  onChange={(e) => touch(setValidUntil)(e.target.value)}
                />
              )}
            </Field>
            <Field
              label="Conditions"
              optional
              className="sm:col-span-2"
              hint="Acompte, délais de paiement, livraison…"
            >
              {(props) => (
                <TextArea
                  {...props}
                  value={terms}
                  onChange={(e) => touch(setTerms)(e.target.value)}
                />
              )}
            </Field>
            <Field label="Remarques pour le client" optional className="sm:col-span-2">
              {(props) => (
                <TextArea
                  {...props}
                  value={notes}
                  onChange={(e) => touch(setNotes)(e.target.value)}
                />
              )}
            </Field>
          </div>
          {problems.length > 0 && (
            <Notice tone="warning" className="mt-4" title="À corriger avant d’enregistrer">
              <ul className="list-disc pl-5">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Notice>
          )}
        </Card>
      )}

      <Card title="Actions" className="mt-6">
        <div className="flex flex-wrap gap-2">
          {quote.isEditable && (
            <Button
              onClick={() => void save().catch(() => undefined)}
              loading={action.isPending && !pending}
              disabled={!dirty}
            >
              Enregistrer le brouillon
            </Button>
          )}
          {actionable && !quote.isExpired && (
            <Button
              variant={quote.isEditable ? 'secondary' : 'primary'}
              disabled={dirty || !quote.customer.email}
              onClick={() => setPending('send')}
              icon={<Send aria-hidden="true" className="size-4" />}
            >
              {quote.status === 'SENT' ? 'Renvoyer par courriel' : 'Envoyer au client par courriel'}
            </Button>
          )}
          {actionable && !quote.isExpired && (
            <Button
              variant="secondary"
              disabled={dirty}
              onClick={() => setPending('accept')}
              icon={<ThumbsUp aria-hidden="true" className="size-4" />}
            >
              Le client a accepté
            </Button>
          )}
          {actionable && (
            <Button
              variant="secondary"
              disabled={dirty}
              onClick={() => setPending('decline')}
              icon={<ThumbsDown aria-hidden="true" className="size-4" />}
            >
              Le client a refusé
            </Button>
          )}
          {quote.status === 'ACCEPTED' && (
            <Button
              loading={createInvoice.isPending}
              icon={<FilePlus2 aria-hidden="true" className="size-4" />}
              onClick={() =>
                createInvoice.mutate(
                  { bookingRequestId: quote.bookingRequest.id, quoteId: quote.id },
                  { onSuccess: (invoice) => navigate(`/admin/factures/${invoice.id}`) },
                )
              }
            >
              Préparer la facture
            </Button>
          )}
          <Button
            variant="secondary"
            loading={duplicate.isPending}
            icon={<Copy aria-hidden="true" className="size-4" />}
            onClick={() =>
              duplicate.mutate(quote.id, {
                onSuccess: (copy) => {
                  toast(`Nouvelle version créée : devis ${copy.number}.`);
                  navigate(`/admin/devis/${copy.id}`);
                },
              })
            }
          >
            Créer une nouvelle version
          </Button>
          {quote.isEditable && (
            <Button
              variant="ghost"
              onClick={() => setPending('delete')}
              icon={<Trash2 aria-hidden="true" className="size-4" />}
            >
              Supprimer le brouillon
            </Button>
          )}
        </div>
        {dirty && (
          <p className="mt-2 text-sm text-ink-muted">
            Enregistrez vos modifications avant d’envoyer le devis.
          </p>
        )}
        {!quote.customer.email && (
          <p className="mt-2 text-sm text-ink-muted">
            Ce client n’a pas d’adresse e-mail : remettez-lui le PDF.
          </p>
        )}
        <p className="mt-3 text-sm text-ink-muted">
          Demande liée :{' '}
          <Link
            to={`/admin/demandes/${quote.bookingRequest.id}`}
            className="text-brand-700 underline"
          >
            {quote.bookingRequest.reference}
          </Link>
        </p>
      </Card>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={
          pending === 'send'
            ? 'Envoyer le devis au client ?'
            : pending === 'accept'
              ? 'Le client accepte ce devis ?'
              : pending === 'decline'
                ? 'Le client refuse ce devis ?'
                : 'Supprimer ce brouillon ?'
        }
        description={
          pending === 'send'
            ? `Le devis sera envoyé à ${quote.customer.email} avec le PDF en pièce jointe. Il ne sera plus modifiable ensuite.`
            : pending === 'accept'
              ? 'Le devis sera marqué « Accepté ». Vous pourrez ensuite préparer la facture.'
              : pending === 'decline'
                ? 'Le devis sera marqué « Refusé par le client ». Vous pourrez créer une nouvelle version si besoin.'
                : 'Le brouillon sera supprimé définitivement.'
        }
        confirmLabel={
          pending === 'send'
            ? 'Envoyer le devis'
            : pending === 'accept'
              ? 'Oui, il accepte'
              : pending === 'decline'
                ? 'Oui, il refuse'
                : 'Supprimer'
        }
        tone={pending === 'delete' || pending === 'decline' ? 'danger' : 'primary'}
        loading={action.isPending || remove.isPending}
        error={
          pending
            ? (action.error ?? remove.error) instanceof ApiRequestError
              ? (action.error ?? remove.error)?.message
              : null
            : null
        }
        onConfirm={() => run(pending!)}
      />
    </>
  );
}
