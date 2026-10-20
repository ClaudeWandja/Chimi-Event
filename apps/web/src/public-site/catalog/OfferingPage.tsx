import { OFFERING_TYPE_LABELS } from '@chimi/shared';
import { CalendarClock, Check, ChevronLeft, Info } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { formatPrice } from '../../lib/format';
import { useOffering, usePublicSettings } from '../../lib/queries';
import { selectionStore, useSelection } from '../../lib/selection';
import { ApiRequestError } from '../../lib/api';
import { Button, ButtonLink } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { Notice } from '../../ui/Notice';
import { OfferingImage } from '../../ui/OfferingImage';
import { QuantityInput } from '../../ui/QuantityInput';
import { EmptyState, ErrorState, LoadingState } from '../../ui/States';

export function OfferingPage() {
  const { slug } = useParams();
  const offering = useOffering(slug);
  const settings = usePublicSettings();
  const selection = useSelection();
  const [quantity, setQuantity] = useState<number | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [added, setAdded] = useState(false);

  if (offering.isPending) return <LoadingState label="Chargement de la prestation…" />;
  if (offering.isError) {
    const notFound = offering.error instanceof ApiRequestError && offering.error.status === 404;
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        {notFound ? (
          <EmptyState
            title="Cette prestation n’est plus proposée"
            description="Elle a peut-être été retirée du catalogue. Découvrez les autres prestations disponibles."
            action={<ButtonLink to="/catalogue">Voir le catalogue</ButtonLink>}
          />
        ) : (
          <ErrorState message={offering.error.message} onRetry={() => void offering.refetch()} />
        )}
      </div>
    );
  }

  const item = offering.data;
  const currentQuantity = quantity ?? item.minQuantity;
  const inSelection = selection.items.find((i) => i.offeringId === item.id);
  const photo = item.photos[photoIndex] ?? item.photos[0];

  const add = () => {
    selectionStore.add({
      offeringId: item.id,
      slug: item.slug,
      name: item.name,
      type: item.type,
      quantity: currentQuantity,
      priceAmount: item.priceAmount,
      pricingUnit: item.pricingUnit,
      minQuantity: item.minQuantity,
      maxQuantityPerRequest: item.maxQuantityPerRequest,
      photoUrl: item.photos[0]?.url ?? null,
    });
    setAdded(true);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <Link
        to="/catalogue"
        className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Retour au catalogue
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-2">
        <div>
          <div className="aspect-[4/3] overflow-hidden rounded-card border border-line">
            <OfferingImage photo={photo} name={item.name} type={item.type} priority />
          </div>
          {item.photos.length > 1 && (
            <ul className="mt-3 flex gap-2" aria-label="Autres photos">
              {item.photos.map((p, index) => (
                <li key={p.url}>
                  <button
                    type="button"
                    onClick={() => setPhotoIndex(index)}
                    aria-label={`Afficher la photo ${index + 1} : ${p.altText}`}
                    aria-pressed={index === photoIndex}
                    className={cx(
                      'size-20 overflow-hidden rounded-lg border-2',
                      index === photoIndex ? 'border-brand-700' : 'border-transparent',
                    )}
                  >
                    <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <p className="text-sm font-medium text-ink-muted">
            {item.category?.name ? `${item.category.name} · ` : ''}
            {OFFERING_TYPE_LABELS[item.type]}
          </p>
          <h1 className="mt-2 font-display text-4xl font-semibold text-brand-800 sm:text-5xl">
            {item.name}
          </h1>
          <p className="mt-4 text-2xl font-semibold text-ink">
            {formatPrice(item.priceAmount, item.pricingUnit, settings.data?.currency)}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            {item.pricingUnit === 'ON_QUOTE'
              ? 'Le prix dépend de votre projet : il vous sera proposé dans un devis.'
              : 'Prix indicatif hors taxes, confirmé lors de notre appel.'}
          </p>

          <div className="mt-6 whitespace-pre-line text-ink">{item.description}</div>

          {(item.bookingConditions ||
            item.leadTimeDays > 0 ||
            item.minQuantity > 1 ||
            item.maxQuantityPerRequest) && (
            <div className="mt-6 space-y-2 rounded-card border border-line bg-surface p-4">
              <h2 className="flex items-center gap-2 font-semibold">
                <Info aria-hidden="true" className="size-5 text-brand-700" />
                Conditions
              </h2>
              <ul className="list-disc space-y-1 pl-6 text-ink-muted">
                {item.minQuantity > 1 && <li>Quantité minimale : {item.minQuantity}</li>}
                {item.maxQuantityPerRequest && (
                  <li>Quantité maximale par demande : {item.maxQuantityPerRequest}</li>
                )}
                {item.leadTimeDays > 0 && (
                  <li>
                    <CalendarClock aria-hidden="true" className="mr-1 inline size-4" />À demander au
                    moins {item.leadTimeDays} jour
                    {item.leadTimeDays > 1 ? 's' : ''} avant l’événement
                  </li>
                )}
                {item.bookingConditions && (
                  <li className="whitespace-pre-line">{item.bookingConditions}</li>
                )}
              </ul>
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-end gap-4 border-t border-line pt-6">
            <QuantityInput
              value={currentQuantity}
              onChange={(value) => {
                setQuantity(value);
                setAdded(false);
              }}
              min={item.minQuantity}
              max={item.maxQuantityPerRequest}
              itemName={item.name}
            />
            <Button size="lg" onClick={add}>
              Ajouter à ma demande
            </Button>
          </div>

          <div aria-live="polite" className="mt-4">
            {added && inSelection && (
              <Notice tone="success" title="Ajouté à votre demande">
                <p>
                  Quantité dans votre demande : <strong>{inSelection.quantity}</strong>.{' '}
                  <Link to="/ma-demande" className="font-medium text-brand-700 underline">
                    Voir ma demande
                  </Link>{' '}
                  ou continuer vos choix dans le{' '}
                  <Link to="/catalogue" className="font-medium text-brand-700 underline">
                    catalogue
                  </Link>
                  .
                </p>
              </Notice>
            )}
            {!added && inSelection && (
              <p className="flex items-center gap-2 text-ink-muted">
                <Check aria-hidden="true" className="size-4 text-status-success-fg" />
                Déjà dans votre demande ({inSelection.quantity}).{' '}
                <Link to="/ma-demande" className="font-medium text-brand-700 underline">
                  Voir ma demande
                </Link>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
