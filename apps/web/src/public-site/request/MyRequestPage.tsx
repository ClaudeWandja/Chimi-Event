import { estimateRequest, inclusiveDayCount, isIsoDate } from '@chimi/shared';
import { ArrowRight, ClipboardList, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatPrice, money, todayIso } from '../../lib/format';
import { useAvailabilityCheck, usePublicSettings } from '../../lib/queries';
import { type SelectedItem, selectionStore, useSelection } from '../../lib/selection';
import { Button, ButtonLink } from '../../ui/Button';
import { Field, TextInput } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { OfferingImage } from '../../ui/OfferingImage';
import { QuantityInput } from '../../ui/QuantityInput';
import { EmptyState } from '../../ui/States';
import { AvailabilityBadge } from './AvailabilityBadge';

/** « Ma demande » : récapitulatif des choix avant de remplir le formulaire. */
export function MyRequestPage() {
  const selection = useSelection();
  const settings = usePublicSettings();
  const currency = settings.data?.currency ?? 'CAD';
  const today = todayIso();
  const [removed, setRemoved] = useState<SelectedItem | null>(null);

  const datesValid =
    isIsoDate(selection.startDate) &&
    isIsoDate(selection.endDate) &&
    selection.endDate >= selection.startDate &&
    selection.startDate >= today;
  const availability = useAvailabilityCheck({
    startDate: datesValid ? selection.startDate : undefined,
    endDate: datesValid ? selection.endDate : undefined,
    items: selection.items.map((item) => ({
      offeringId: item.offeringId,
      quantity: item.quantity,
    })),
  });

  if (selection.items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <h1 className="mb-8 font-display text-5xl font-semibold text-brand-800">Ma demande</h1>
        {removed && (
          <UndoNotice
            item={removed}
            onUndo={() => {
              selectionStore.add(removed);
              setRemoved(null);
            }}
          />
        )}
        <EmptyState
          icon={<ClipboardList aria-hidden="true" className="size-6" />}
          title="Votre demande est vide"
          description="Parcourez le catalogue et ajoutez le matériel ou les prestations qui vous intéressent. Aucun compte n’est nécessaire."
          action={<ButtonLink to="/catalogue">Parcourir le catalogue</ButtonLink>}
        />
      </div>
    );
  }

  const estimate = estimateRequest(
    selection.items.map((item) => ({
      unitPrice: item.priceAmount,
      pricingUnit: item.pricingUnit,
      quantity: item.quantity,
      startDate: datesValid ? selection.startDate : today,
      endDate: datesValid ? selection.endDate : today,
    })),
  );
  const dateError =
    selection.startDate && selection.startDate < today
      ? 'Cette date est déjà passée. Choisissez une date à venir.'
      : selection.startDate && selection.endDate && selection.endDate < selection.startDate
        ? 'La date de fin doit être identique ou postérieure à la date de début.'
        : undefined;

  const remove = (item: SelectedItem) => {
    selectionStore.remove(item.offeringId);
    setRemoved(item);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="font-display text-5xl font-semibold text-brand-800">Ma demande</h1>
      <p className="mt-3 max-w-2xl text-lg text-ink-muted">
        Vérifiez vos choix et indiquez vos dates. Vous pourrez ensuite décrire votre événement et
        nous laisser vos coordonnées.
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <section
            aria-labelledby="dates"
            className="rounded-card border border-line bg-surface p-5"
          >
            <h2 id="dates" className="text-lg font-semibold">
              Dates de votre événement
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Elles nous permettent de vous indiquer les disponibilités (à titre indicatif).
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field
                label="Date de début"
                error={dateError && selection.startDate < today ? dateError : undefined}
              >
                {(props) => (
                  <TextInput
                    {...props}
                    type="date"
                    min={today}
                    value={selection.startDate}
                    onChange={(event) =>
                      selectionStore.setDates(
                        event.target.value,
                        !selection.endDate || selection.endDate < event.target.value
                          ? event.target.value
                          : selection.endDate,
                      )
                    }
                  />
                )}
              </Field>
              <Field
                label="Date de fin"
                error={dateError && selection.startDate >= today ? dateError : undefined}
              >
                {(props) => (
                  <TextInput
                    {...props}
                    type="date"
                    min={selection.startDate || today}
                    value={selection.endDate}
                    onChange={(event) =>
                      selectionStore.setDates(selection.startDate, event.target.value)
                    }
                  />
                )}
              </Field>
            </div>
            <p className="mt-2 text-sm text-ink-muted">
              Pour un événement d’une seule journée, indiquez la même date.
            </p>
          </section>

          {removed && (
            <UndoNotice
              item={removed}
              onUndo={() => {
                selectionStore.add(removed);
                setRemoved(null);
              }}
            />
          )}

          <section aria-labelledby="prestations">
            <h2 id="prestations" className="sr-only">
              Prestations choisies
            </h2>
            <ul className="space-y-4">
              {selection.items.map((item) => {
                const status = availability.data?.items.find(
                  (a) => a.offeringId === item.offeringId,
                );
                return (
                  <li
                    key={item.offeringId}
                    className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 sm:flex-row"
                  >
                    <div className="aspect-[4/3] w-full shrink-0 overflow-hidden rounded-lg sm:w-36">
                      <OfferingImage
                        photo={item.photoUrl ? { url: item.photoUrl, altText: '' } : null}
                        name={item.name}
                        type={item.type}
                      />
                    </div>
                    <div className="flex flex-1 flex-col gap-3">
                      <div>
                        <h3 className="text-lg font-semibold">
                          <Link to={`/catalogue/${item.slug}`} className="hover:underline">
                            {item.name}
                          </Link>
                        </h3>
                        <p className="text-ink-muted">
                          {formatPrice(item.priceAmount, item.pricingUnit, currency)}
                        </p>
                        {status && (
                          <div className="mt-2">
                            <AvailabilityBadge status={status.status} label={status.label} />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <QuantityInput
                          value={item.quantity}
                          onChange={(value) => selectionStore.setQuantity(item.offeringId, value)}
                          min={item.minQuantity}
                          max={item.maxQuantityPerRequest}
                          itemName={item.name}
                        />
                        <Button
                          variant="ghost"
                          aria-label={`Retirer ${item.name} de ma demande`}
                          onClick={() => remove(item)}
                          icon={<Trash2 aria-hidden="true" className="size-4" />}
                        >
                          Retirer
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <aside
          aria-labelledby="estimation"
          className="h-fit space-y-4 rounded-card border border-line bg-surface p-5 lg:sticky lg:top-24"
        >
          <h2 id="estimation" className="text-lg font-semibold">
            Estimation
          </h2>
          <p className="text-3xl font-semibold text-brand-800">{money(estimate.total, currency)}</p>
          <p className="text-sm text-ink-muted">
            Montant indicatif hors taxes
            {datesValid &&
              ` pour ${inclusiveDayCount(selection.startDate, selection.endDate)} jour(s)`}
            . Le prix final vous est confirmé par téléphone, puis dans un devis.
          </p>
          {estimate.hasItemsOnQuote && (
            <Notice tone="info">
              Certaines prestations sont sur devis : elles ne sont pas comprises dans ce montant.
            </Notice>
          )}
          {datesValid && availability.data && (
            <p className="text-sm text-ink-muted">{availability.data.notice}</p>
          )}
          <ButtonLink
            to="/ma-demande/envoyer"
            size="lg"
            className="w-full aria-disabled:cursor-not-allowed aria-disabled:bg-brand-200 aria-disabled:text-brand-800"
            aria-disabled={!datesValid}
            onClick={(event) => {
              if (!datesValid) event.preventDefault();
            }}
          >
            Continuer
            <ArrowRight aria-hidden="true" className="size-5" />
          </ButtonLink>
          {!datesValid && (
            <p className="text-sm text-ink-muted">Indiquez vos dates pour continuer.</p>
          )}
          <Link
            to="/catalogue"
            className="block text-center font-medium text-brand-700 hover:underline"
          >
            Ajouter d’autres prestations
          </Link>
        </aside>
      </div>
    </div>
  );
}

function UndoNotice({ item, onUndo }: { item: SelectedItem; onUndo: () => void }) {
  return (
    <Notice tone="info">
      <span>« {item.name} » a été retiré de votre demande. </span>
      <button type="button" onClick={onUndo} className="font-medium text-brand-700 underline">
        Annuler
      </button>
    </Notice>
  );
}
