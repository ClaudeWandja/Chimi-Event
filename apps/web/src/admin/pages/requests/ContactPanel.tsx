import {
  CONTACT_CHANNEL_LABELS,
  CONTACT_OUTCOME_LABELS,
  type ContactChannel,
  type ContactOutcome,
} from '@chimi/shared';
import { type FormEvent, useState } from 'react';
import { ApiRequestError } from '../../../lib/api';
import { formatDateTime } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { Field, Select, TextArea } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { useAddContact } from '../../hooks';
import type { RequestDetail } from '../../types';
import { Card } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';

/** Noter le résultat d'un appel ou d'un échange, et voir les précédents. */
export function ContactPanel({ request }: { request: RequestDetail }) {
  const [channel, setChannel] = useState<ContactChannel>('PHONE');
  const [outcome, setOutcome] = useState<ContactOutcome>('REACHED');
  const [note, setNote] = useState('');
  const add = useAddContact(request.id);
  const toast = useToast();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await add.mutateAsync({ channel, outcome, note: note.trim() || undefined });
      setNote('');
      toast('Échange enregistré.');
    } catch {
      // Le message est affiché sous le formulaire.
    }
  };

  return (
    <Card
      title="Échanges avec le client"
      description="Notez chaque appel : toute l’équipe saura où en est la demande."
    >
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Moyen">
            {(props) => (
              <Select
                {...props}
                value={channel}
                onChange={(event) => setChannel(event.target.value as ContactChannel)}
              >
                {Object.entries(CONTACT_CHANNEL_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Résultat">
            {(props) => (
              <Select
                {...props}
                value={outcome}
                onChange={(event) => setOutcome(event.target.value as ContactOutcome)}
              >
                {Object.entries(CONTACT_OUTCOME_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Ce qui a été dit" optional>
          {(props) => (
            <TextArea
              {...props}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ex. Le client souhaite 20 chaises de plus et une livraison la veille."
              className="min-h-20"
            />
          )}
        </Field>
        {add.isError && (
          <Notice tone="error">
            {add.error instanceof ApiRequestError
              ? add.error.message
              : 'Enregistrement impossible.'}
          </Notice>
        )}
        <Button type="submit" loading={add.isPending}>
          Enregistrer l’échange
        </Button>
      </form>

      {request.contacts.length > 0 ? (
        <ol className="mt-5 space-y-3 border-t border-line pt-4">
          {request.contacts.map((contact) => (
            <li key={contact.id}>
              <p className="text-sm font-medium">
                {CONTACT_CHANNEL_LABELS[contact.channel]} ·{' '}
                {CONTACT_OUTCOME_LABELS[contact.outcome]}
              </p>
              {contact.note && <p className="text-ink">{contact.note}</p>}
              <p className="text-xs text-ink-muted">
                {formatDateTime(contact.createdAt)}
                {contact.adminName ? ` · ${contact.adminName}` : ''}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 border-t border-line pt-4 text-sm text-ink-muted">
          Aucun échange noté pour l’instant.
        </p>
      )}
    </Card>
  );
}
