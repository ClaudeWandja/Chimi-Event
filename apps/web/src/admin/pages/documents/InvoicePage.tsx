import { MANUAL_PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '@chimi/shared';
import { Download, FileCheck2, Trash2, Undo2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { formatDateRange, money, todayIso } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { buttonClasses } from '../../../ui/button-classes';
import { Field, Select, TextArea, TextInput } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { ErrorState, LoadingState } from '../../../ui/States';
import { useDeleteInvoice, useInvoice, useInvoiceAction, usePaymentProvider } from '../../hooks';
import type { InvoiceDetail } from '../../types';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Card, PageHeader } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';
import { InvoiceStatusBadge, MoneyInput, ToneBadge } from '../../ui/widgets';
import { DocumentTable } from './DocumentTable';
import { type EditableDocument, linesPayload, linesProblems, toEditable } from './document-editing';
import { LinesEditor } from './LinesEditor';

export function InvoicePage() {
  const { id } = useParams();
  const invoice = useInvoice(id);
  if (invoice.isPending) return <LoadingState label="Chargement de la facture…" />;
  if (invoice.isError)
    return <ErrorState message={invoice.error.message} onRetry={() => void invoice.refetch()} />;
  return (
    <InvoiceView
      key={`${invoice.data.id}-${invoice.data.status}-${invoice.data.total}`}
      invoice={invoice.data}
    />
  );
}

function InvoiceView({ invoice }: { invoice: InvoiceDetail }) {
  const toast = useToast();
  const title = invoice.kind === 'CREDIT_NOTE' ? 'Avoir' : 'Facture';
  return (
    <>
      <PageHeader
        back={{
          to: `/admin/demandes/${invoice.bookingRequest.id}`,
          label: `Retour à la demande ${invoice.bookingRequest.reference}`,
        }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {title} {invoice.number ?? '(brouillon)'}
            <InvoiceStatusBadge status={invoice.status} overdue={invoice.isOverdue} />
          </span>
        }
        description={[
          invoice.customer.fullName,
          invoice.issueDate
            ? `émise le ${formatDateRange(invoice.issueDate, invoice.issueDate)}`
            : null,
          invoice.dueDate && invoice.kind === 'INVOICE'
            ? `échéance le ${formatDateRange(invoice.dueDate, invoice.dueDate)}`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <a
            href={`/api/v1/admin/invoices/${invoice.id}/pdf`}
            target="_blank"
            rel="noreferrer"
            className={buttonClasses('secondary')}
          >
            <Download aria-hidden="true" className="size-4" />
            Voir le PDF
          </a>
        }
      />

      {invoice.correctsInvoice && (
        <Notice tone="info" className="mb-4">
          Cet avoir annule la facture{' '}
          <Link
            to={`/admin/factures/${invoice.correctsInvoice.id}`}
            className="font-medium underline"
          >
            {invoice.correctsInvoice.number}
          </Link>
          .
        </Notice>
      )}
      {invoice.creditNote && (
        <Notice tone="warning" className="mb-4" title="Facture annulée">
          Annulée par l’avoir{' '}
          <Link to={`/admin/factures/${invoice.creditNote.id}`} className="font-medium underline">
            {invoice.creditNote.number}
          </Link>
          {invoice.cancellationNote ? ` — motif : ${invoice.cancellationNote}` : ''}.
          {invoice.amountPaid > 0 &&
            ` Le client avait déjà payé ${money(invoice.amountPaid, invoice.currency)} : prévoyez son remboursement ou reportez ce montant.`}
        </Notice>
      )}

      {invoice.isEditable ? (
        <DraftInvoice invoice={invoice} />
      ) : (
        <Card
          title="Contenu"
          description="Facture émise : elle ne peut plus être modifiée. Pour la corriger, annulez-la par un avoir puis préparez une nouvelle facture."
        >
          <DocumentTable
            lines={invoice.lines}
            subtotal={invoice.subtotal}
            discountTotal={invoice.discountTotal}
            taxLines={invoice.taxLines}
            total={invoice.total}
            currency={invoice.currency}
          />
          {invoice.notes && (
            <p className="mt-4 whitespace-pre-line text-ink-muted">{invoice.notes}</p>
          )}
        </Card>
      )}

      {invoice.kind === 'INVOICE' && invoice.status !== 'DRAFT' && (
        <PaymentsCard invoice={invoice} onRecorded={() => toast('Paiement enregistré.')} />
      )}
      {invoice.kind === 'INVOICE' &&
        ['ISSUED', 'PARTIALLY_PAID', 'PAID'].includes(invoice.status) && (
          <CreditNoteCard invoice={invoice} />
        )}
    </>
  );
}

function DraftInvoice({ invoice }: { invoice: InvoiceDetail }) {
  const [doc, setDoc] = useState<EditableDocument>({
    lines: toEditable(invoice.lines),
    discountType: invoice.discountType,
    discountValue: invoice.discountValue,
  });
  const [notes, setNotes] = useState(invoice.notes ?? '');
  const [dirty, setDirty] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<'issue' | 'delete' | null>(null);
  const action = useInvoiceAction(invoice.id);
  const remove = useDeleteInvoice();
  const navigate = useNavigate();
  const toast = useToast();

  const save = async () => {
    const found = linesProblems(doc.lines);
    setProblems(found);
    if (found.length) return;
    await action.mutateAsync({
      path: `invoices/${invoice.id}`,
      method: 'PATCH',
      body: {
        lines: linesPayload(doc.lines),
        discountType: doc.discountType,
        discountValue: doc.discountType === 'NONE' ? 0 : doc.discountValue,
        notes,
      },
    });
    setDirty(false);
    toast('Brouillon enregistré.');
  };

  return (
    <>
      <Card
        title="Contenu de la facture (brouillon)"
        description="Vérifiez les lignes. Une fois émise, la facture reçoit son numéro définitif et ne peut plus être modifiée."
      >
        <LinesEditor
          value={doc}
          onChange={(value) => {
            setDoc(value);
            setDirty(true);
          }}
          taxes={invoice.taxLines}
          currency={invoice.currency}
        />
        <Field label="Remarques sur la facture" optional className="mt-4">
          {(props) => (
            <TextArea
              {...props}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setDirty(true);
              }}
            />
          )}
        </Field>
        {problems.length > 0 && (
          <Notice tone="warning" className="mt-4" title="À corriger avant d’enregistrer">
            <ul className="list-disc pl-5">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Notice>
        )}
        {invoice.warnings.map((w) => (
          <Notice key={w} tone="warning" className="mt-4">
            {w}
          </Notice>
        ))}
        {action.isError && !confirm && (
          <Notice tone="error" className="mt-4">
            {action.error.message}
          </Notice>
        )}
        <div className="mt-6 flex flex-wrap gap-2">
          <Button
            onClick={() => void save().catch(() => undefined)}
            disabled={!dirty}
            loading={action.isPending && !confirm}
          >
            Enregistrer le brouillon
          </Button>
          <Button
            variant="secondary"
            disabled={dirty}
            onClick={() => setConfirm('issue')}
            icon={<FileCheck2 aria-hidden="true" className="size-4" />}
          >
            Émettre la facture
          </Button>
          <Button
            variant="ghost"
            onClick={() => setConfirm('delete')}
            icon={<Trash2 aria-hidden="true" className="size-4" />}
          >
            Supprimer le brouillon
          </Button>
        </div>
        {dirty && (
          <p className="mt-2 text-sm text-ink-muted">
            Enregistrez vos modifications avant d’émettre la facture.
          </p>
        )}
      </Card>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm === 'issue' ? 'Émettre la facture ?' : 'Supprimer ce brouillon ?'}
        description={
          confirm === 'issue'
            ? 'La facture recevra un numéro définitif et la date d’aujourd’hui. Elle ne pourra plus être modifiée : en cas d’erreur, il faudra l’annuler par un avoir.'
            : 'Le brouillon sera supprimé définitivement.'
        }
        confirmLabel={confirm === 'issue' ? 'Émettre la facture' : 'Supprimer'}
        tone={confirm === 'delete' ? 'danger' : 'primary'}
        loading={action.isPending || remove.isPending}
        error={(confirm === 'issue' ? action.error : remove.error)?.message}
        onConfirm={async () => {
          if (confirm === 'issue') {
            const issued = await action.mutateAsync({ path: `invoices/${invoice.id}/issue` });
            toast(`Facture ${issued.number} émise.`);
            setConfirm(null);
          } else {
            await remove.mutateAsync(invoice.id);
            toast('Brouillon supprimé.');
            navigate(`/admin/demandes/${invoice.bookingRequest.id}`);
          }
        }}
      />
    </>
  );
}

function PaymentsCard({ invoice, onRecorded }: { invoice: InvoiceDetail; onRecorded: () => void }) {
  const [amount, setAmount] = useState<number | null>(invoice.balance > 0 ? invoice.balance : null);
  const [method, setMethod] = useState<(typeof MANUAL_PAYMENT_METHODS)[number]>('INTERAC');
  const [receivedOn, setReceivedOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const [toCancel, setToCancel] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const record = useInvoiceAction(invoice.id);
  const cancel = useInvoiceAction(invoice.id);
  const provider = usePaymentProvider();
  const toast = useToast();
  const payable = invoice.status === 'ISSUED' || invoice.status === 'PARTIALLY_PAID';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!amount) return;
    try {
      await record.mutateAsync({
        path: `invoices/${invoice.id}/payments`,
        body: { amount, method, receivedOn, note: note.trim() || undefined },
      });
      setNote('');
      onRecorded();
    } catch {
      // Message affiché sous le formulaire.
    }
  };

  return (
    <Card
      className="mt-6"
      title="Paiements"
      description={`Payé : ${money(invoice.amountPaid, invoice.currency)} sur ${money(invoice.total, invoice.currency)}${invoice.balance > 0 ? ` · reste ${money(invoice.balance, invoice.currency)}` : ''}`}
    >
      {invoice.payments.length > 0 ? (
        <ul className="mb-5 divide-y divide-line">
          {invoice.payments.map((payment) => (
            <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="font-medium">
                  {money(payment.amount, invoice.currency)} · {payment.methodLabel}{' '}
                  <ToneBadge tone={payment.status === 'CONFIRMED' ? 'success' : 'neutral'}>
                    {payment.statusLabel}
                  </ToneBadge>
                </p>
                <p className="text-sm text-ink-muted">
                  Reçu le {formatDateRange(payment.receivedOn, payment.receivedOn)}
                  {payment.note ? ` · ${payment.note}` : ''}
                  {payment.cancellationNote ? ` · annulé : ${payment.cancellationNote}` : ''}
                </p>
              </div>
              {payment.status === 'CONFIRMED' && payment.method !== 'PROVIDER' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setToCancel(payment.id);
                    setReason('');
                  }}
                  icon={<Undo2 aria-hidden="true" className="size-4" />}
                >
                  Annuler ce paiement
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-5 text-ink-muted">Aucun paiement enregistré.</p>
      )}

      {payable && (
        <form onSubmit={submit} className="space-y-4 rounded-lg bg-canvas p-4">
          <h3 className="font-semibold">Enregistrer un paiement reçu</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Montant reçu">
              {(props) => <MoneyInput {...props} value={amount} onChange={setAmount} />}
            </Field>
            <Field label="Moyen de paiement">
              {(props) => (
                <Select
                  {...props}
                  value={method}
                  onChange={(e) => setMethod(e.target.value as typeof method)}
                >
                  {MANUAL_PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Reçu le">
              {(props) => (
                <TextInput
                  {...props}
                  type="date"
                  max={todayIso()}
                  value={receivedOn}
                  onChange={(e) => setReceivedOn(e.target.value)}
                />
              )}
            </Field>
          </div>
          <Field label="Remarque" optional hint="Ex. numéro de chèque, référence du virement.">
            {(props) => (
              <TextInput {...props} value={note} onChange={(e) => setNote(e.target.value)} />
            )}
          </Field>
          {record.isError && <Notice tone="error">{record.error.message}</Notice>}
          <Button type="submit" disabled={!amount} loading={record.isPending}>
            Enregistrer le paiement
          </Button>
          <p className="text-sm text-ink-muted">
            Aucun numéro de carte bancaire n’est demandé ni conservé.
          </p>
        </form>
      )}
      {provider.data && <p className="mt-3 text-sm text-ink-muted">{provider.data.message}</p>}

      <ConfirmDialog
        open={toCancel !== null}
        onOpenChange={(open) => !open && setToCancel(null)}
        title="Annuler ce paiement ?"
        description="À utiliser pour un paiement saisi par erreur ou refusé par la banque. Il restera visible dans l’historique."
        confirmLabel="Annuler le paiement"
        tone="danger"
        loading={cancel.isPending}
        error={cancel.error?.message}
        confirmDisabled={reason.trim().length < 3}
        onConfirm={async () => {
          await cancel.mutateAsync({
            path: `payments/${toCancel}/cancel`,
            body: { reason: reason.trim() },
          });
          toast('Paiement annulé.');
          setToCancel(null);
        }}
      >
        <Field label="Raison">
          {(props) => (
            <TextInput
              {...props}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex. chèque refusé par la banque"
            />
          )}
        </Field>
      </ConfirmDialog>
    </Card>
  );
}

function CreditNoteCard({ invoice }: { invoice: InvoiceDetail }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const action = useInvoiceAction(invoice.id);
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <Card
      className="mt-6"
      title="Corriger ou annuler la facture"
      description="Une facture émise ne se modifie pas : on l’annule par un avoir, puis on prépare une nouvelle facture depuis la demande."
    >
      <Button variant="danger" onClick={() => setOpen(true)}>
        Annuler par un avoir
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Annuler la facture ${invoice.number} ?`}
        description="Un avoir numéroté du même montant sera émis et la facture passera « Annulée ». Cette action est définitive."
        confirmLabel="Émettre l’avoir"
        tone="danger"
        loading={action.isPending}
        error={action.error?.message}
        confirmDisabled={reason.trim().length < 3}
        onConfirm={async () => {
          const creditNote = await action.mutateAsync({
            path: `invoices/${invoice.id}/credit-note`,
            body: { reason: reason.trim() },
          });
          toast(`Avoir ${creditNote.number} émis.`);
          setOpen(false);
          navigate(`/admin/factures/${creditNote.id}`);
        }}
      >
        <Field label="Motif">
          {(props) => (
            <TextInput
              {...props}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex. erreur sur la quantité de chaises"
            />
          )}
        </Field>
      </ConfirmDialog>
    </Card>
  );
}
