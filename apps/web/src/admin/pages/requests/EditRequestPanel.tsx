import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ApiRequestError } from '../../../lib/api';
import { Button } from '../../../ui/Button';
import { Field, Select, TextInput } from '../../../ui/Field';
import { Notice } from '../../../ui/Notice';
import { QuantityInput } from '../../../ui/QuantityInput';
import { useAdminOfferings, useUpdateRequest } from '../../hooks';
import type { RequestDetail } from '../../types';
import { Card } from '../../ui/PageHeader';
import { useToast } from '../../ui/toast-context';

interface EditableItem {
  offeringId: string;
  name: string;
  quantity: number;
}

/** Modifier dates, lieu et prestations après un échange avec le client. */
export function EditRequestPanel({
  request,
  onDone,
}: {
  request: RequestDetail;
  onDone: () => void;
}) {
  const [event, setEvent] = useState({
    type: request.event.type,
    startDate: request.event.startDate,
    endDate: request.event.endDate,
    venueName: request.event.venueName ?? '',
    venueAddress: request.event.venueAddress ?? '',
    venueCity: request.event.venueCity,
    guestCount: request.event.guestCount ? String(request.event.guestCount) : '',
  });
  const [items, setItems] = useState<EditableItem[]>(
    request.items.map((item) => ({
      offeringId: item.offering.id,
      name: item.name,
      quantity: item.quantity,
    })),
  );
  const [toAdd, setToAdd] = useState('');
  const offerings = useAdminOfferings({ isActive: true });
  const update = useUpdateRequest(request.id);
  const toast = useToast();

  const available = (offerings.data?.data ?? []).filter(
    (o) => !items.some((i) => i.offeringId === o.id),
  );

  const submit = async (formEvent: FormEvent) => {
    formEvent.preventDefault();
    try {
      await update.mutateAsync({
        version: request.version,
        event: {
          type: event.type.trim(),
          startDate: event.startDate,
          endDate: event.endDate,
          venueName: event.venueName.trim() || undefined,
          venueAddress: event.venueAddress.trim() || undefined,
          venueCity: event.venueCity.trim(),
          guestCount: event.guestCount.trim() ? Number(event.guestCount) : undefined,
        },
        items: items.map(({ offeringId, quantity }) => ({ offeringId, quantity })),
      });
      toast('Demande modifiée.');
      onDone();
    } catch {
      // Le message est affiché dans le formulaire.
    }
  };

  const errorMessage =
    update.error instanceof ApiRequestError
      ? update.error.fieldErrors.length
        ? update.error.fieldErrors.map((e) => e.messages[0]).join(' ')
        : update.error.message
      : update.error
        ? 'Une erreur inattendue est survenue.'
        : null;

  return (
    <Card
      title="Modifier la demande"
      description="Après accord du client. Les disponibilités sont recalculées à l’enregistrement."
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type d’événement">
            {(props) => (
              <TextInput
                {...props}
                value={event.type}
                onChange={(e) => setEvent({ ...event, type: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label="Nombre d’invités" optional>
            {(props) => (
              <TextInput
                {...props}
                inputMode="numeric"
                value={event.guestCount}
                onChange={(e) => setEvent({ ...event, guestCount: e.target.value })}
              />
            )}
          </Field>
          <Field label="Date de début">
            {(props) => (
              <TextInput
                {...props}
                type="date"
                value={event.startDate}
                onChange={(e) => setEvent({ ...event, startDate: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label="Date de fin">
            {(props) => (
              <TextInput
                {...props}
                type="date"
                value={event.endDate}
                min={event.startDate}
                onChange={(e) => setEvent({ ...event, endDate: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label="Nom du lieu" optional>
            {(props) => (
              <TextInput
                {...props}
                value={event.venueName}
                onChange={(e) => setEvent({ ...event, venueName: e.target.value })}
              />
            )}
          </Field>
          <Field label="Ville">
            {(props) => (
              <TextInput
                {...props}
                value={event.venueCity}
                onChange={(e) => setEvent({ ...event, venueCity: e.target.value })}
                required
              />
            )}
          </Field>
          <Field label="Adresse du lieu" optional className="sm:col-span-2">
            {(props) => (
              <TextInput
                {...props}
                value={event.venueAddress}
                onChange={(e) => setEvent({ ...event, venueAddress: e.target.value })}
              />
            )}
          </Field>
        </div>

        <fieldset className="space-y-3">
          <legend className="font-semibold">Prestations</legend>
          {items.map((item) => (
            <div
              key={item.offeringId}
              className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-line p-3"
            >
              <p className="font-medium">{item.name}</p>
              <div className="flex items-end gap-2">
                <QuantityInput
                  value={item.quantity}
                  itemName={item.name}
                  onChange={(quantity) =>
                    setItems(
                      items.map((i) => (i.offeringId === item.offeringId ? { ...i, quantity } : i)),
                    )
                  }
                />
                <Button
                  variant="ghost"
                  aria-label={`Retirer ${item.name}`}
                  disabled={items.length === 1}
                  onClick={() => setItems(items.filter((i) => i.offeringId !== item.offeringId))}
                  icon={<Trash2 aria-hidden="true" className="size-4" />}
                >
                  Retirer
                </Button>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Ajouter une prestation" className="min-w-60 flex-1">
              {(props) => (
                <Select {...props} value={toAdd} onChange={(e) => setToAdd(e.target.value)}>
                  <option value="">Choisir dans le catalogue…</option>
                  {available.map((offering) => (
                    <option key={offering.id} value={offering.id}>
                      {offering.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Button
              variant="secondary"
              disabled={!toAdd}
              icon={<Plus aria-hidden="true" className="size-4" />}
              onClick={() => {
                const offering = available.find((o) => o.id === toAdd);
                if (offering)
                  setItems([
                    ...items,
                    {
                      offeringId: offering.id,
                      name: offering.name,
                      quantity: offering.minQuantity,
                    },
                  ]);
                setToAdd('');
              }}
            >
              Ajouter
            </Button>
          </div>
        </fieldset>

        {errorMessage && (
          <Notice tone="error" title="Modification impossible">
            {errorMessage}
          </Notice>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={update.isPending}>
            Enregistrer les modifications
          </Button>
          <Button variant="secondary" onClick={onDone}>
            Annuler
          </Button>
        </div>
      </form>
    </Card>
  );
}
