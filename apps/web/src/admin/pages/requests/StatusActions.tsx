import { BOOKING_STATUS_INFO, type BookingStatus } from '@chimi/shared';
import { CheckCircle2, Flag, MessageCircleQuestion, Phone, XCircle } from 'lucide-react';
import { useState } from 'react';
import { ApiRequestError } from '../../../lib/api';
import { Button } from '../../../ui/Button';
import type { ButtonVariant } from '../../../ui/button-classes';
import { Field, TextArea } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { useChangeStatus } from '../../hooks';
import type { RequestDetail } from '../../types';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { useToast } from '../../ui/toast-context';

interface ActionConfig {
  label: string;
  variant: ButtonVariant;
  icon: typeof Phone;
  dialogTitle: string;
  description: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  reasonRequired?: boolean;
  reasonLabel?: string;
  /** Prévenir le client par courriel coché par défaut. */
  notifyDefault: boolean;
}

const ACTIONS: Partial<Record<BookingStatus, ActionConfig>> = {
  CONFIRMED: {
    label: 'Confirmer la réservation',
    variant: 'primary',
    icon: CheckCircle2,
    dialogTitle: 'Confirmer la réservation',
    description:
      'Le matériel et les prestations seront réservés pour ces dates. Le système vérifie une dernière fois les disponibilités.',
    confirmLabel: 'Confirmer la réservation',
    tone: 'primary',
    notifyDefault: true,
  },
  TO_CONTACT: {
    label: 'À contacter',
    variant: 'secondary',
    icon: Phone,
    dialogTitle: 'Marquer « À contacter »',
    description: 'La demande a été examinée : il reste à appeler le client.',
    confirmLabel: 'Marquer « À contacter »',
    tone: 'primary',
    notifyDefault: false,
  },
  AWAITING_CUSTOMER: {
    label: 'En attente du client',
    variant: 'secondary',
    icon: MessageCircleQuestion,
    dialogTitle: 'Mettre en attente de réponse du client',
    description:
      'Utilisez ce statut quand le client doit vous rappeler ou vous répondre. Une réservation confirmée remise en attente libère le matériel jusqu’à la nouvelle confirmation.',
    confirmLabel: 'Mettre en attente',
    tone: 'primary',
    reasonLabel: 'Ce que vous attendez du client',
    notifyDefault: false,
  },
  COMPLETED: {
    label: 'Marquer comme terminée',
    variant: 'secondary',
    icon: Flag,
    dialogTitle: 'Marquer l’événement comme terminé',
    description: 'À faire une fois l’événement passé et le matériel récupéré.',
    confirmLabel: 'Marquer comme terminée',
    tone: 'primary',
    notifyDefault: false,
  },
  REFUSED: {
    label: 'Refuser la demande',
    variant: 'danger',
    icon: XCircle,
    dialogTitle: 'Refuser la demande',
    description:
      'Le client sera informé que vous ne pouvez pas donner suite. Cette action est définitive.',
    confirmLabel: 'Refuser la demande',
    tone: 'danger',
    reasonRequired: true,
    reasonLabel: 'Motif du refus (communiqué au client si vous le prévenez)',
    notifyDefault: true,
  },
  CANCELLED: {
    label: 'Annuler',
    variant: 'danger',
    icon: XCircle,
    dialogTitle: 'Annuler la demande',
    description:
      'La demande sera annulée et le matériel éventuellement réservé sera libéré. Cette action est définitive.',
    confirmLabel: 'Annuler la demande',
    tone: 'danger',
    reasonRequired: true,
    reasonLabel: 'Motif de l’annulation',
    notifyDefault: true,
  },
};

/** Ordre d'affichage : l'action principale d'abord, les actions définitives en dernier. */
const ORDER: BookingStatus[] = [
  'CONFIRMED',
  'TO_CONTACT',
  'AWAITING_CUSTOMER',
  'COMPLETED',
  'REFUSED',
  'CANCELLED',
];

export function StatusActions({ request }: { request: RequestDetail }) {
  const [target, setTarget] = useState<BookingStatus | null>(null);
  const [note, setNote] = useState('');
  const [phoneConfirmed, setPhoneConfirmed] = useState(false);
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const change = useChangeStatus(request.id);
  const toast = useToast();

  const actions = ORDER.filter(
    (status) => request.allowedTransitions.includes(status) && ACTIONS[status],
  );
  if (actions.length === 0) return null;

  const open = (status: BookingStatus) => {
    setTarget(status);
    setNote('');
    setPhoneConfirmed(false);
    setNotify(ACTIONS[status]!.notifyDefault);
    setError(null);
  };
  const config = target ? ACTIONS[target]! : null;

  const confirm = async () => {
    if (!target || !config) return;
    if (config.reasonRequired && !note.trim()) {
      setError('Indiquez le motif : il sera conservé dans l’historique.');
      return;
    }
    try {
      await change.mutateAsync({
        toStatus: target,
        version: request.version,
        note: note.trim() || undefined,
        phoneConfirmed: target === 'CONFIRMED' ? phoneConfirmed : undefined,
        notifyCustomer: notify,
      });
      toast(`Statut mis à jour : ${BOOKING_STATUS_INFO[target].label}.`);
      setTarget(null);
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'Une erreur inattendue est survenue.');
    }
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {actions.map((status) => {
          const action = ACTIONS[status]!;
          return (
            <Button
              key={status}
              variant={action.variant}
              onClick={() => open(status)}
              icon={<action.icon aria-hidden="true" className="size-4" />}
            >
              {action.label}
            </Button>
          );
        })}
      </div>
      {request.allowedTransitions.includes('CONFIRMED') && !request.canBeConfirmed && (
        <Notice tone="warning" className="mt-3" title="Disponibilités insuffisantes">
          Une ou plusieurs prestations ne sont pas disponibles en quantité suffisante (voir le
          détail ci-dessous). Ajustez la demande avec le client avant de la confirmer.
        </Notice>
      )}

      {config && (
        <ConfirmDialog
          open
          onOpenChange={(isOpen) => !isOpen && setTarget(null)}
          title={config.dialogTitle}
          description={config.description}
          confirmLabel={config.confirmLabel}
          tone={config.tone}
          onConfirm={confirm}
          loading={change.isPending}
          error={error}
          confirmDisabled={target === 'CONFIRMED' && !phoneConfirmed}
        >
          {target === 'CONFIRMED' && (
            <label className="flex items-start gap-3 rounded-lg border border-line p-3">
              <input
                type="checkbox"
                checked={phoneConfirmed}
                onChange={(event) => setPhoneConfirmed(event.target.checked)}
                className="mt-1 size-5 accent-brand-700"
              />
              <span>
                <strong>J’ai confirmé les détails par téléphone avec le client</strong>
                <span className="block text-sm text-ink-muted">
                  Dates, quantités, lieu et modalités de livraison.
                </span>
              </span>
            </label>
          )}
          <Field
            label={config.reasonLabel ?? 'Note (facultative)'}
            optional={!config.reasonRequired && Boolean(config.reasonLabel)}
          >
            {(props) => (
              <TextArea
                {...props}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className="min-h-20"
              />
            )}
          </Field>
          {request.customer.email && (
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={notify}
                onChange={(event) => setNotify(event.target.checked)}
                className="size-5 accent-brand-700"
              />
              <span>Prévenir le client par courriel ({request.customer.email})</span>
            </label>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
