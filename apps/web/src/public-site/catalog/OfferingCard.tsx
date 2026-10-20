import { OFFERING_TYPE_LABELS } from '@chimi/shared';
import { Link } from 'react-router';
import { formatPrice } from '../../lib/format';
import type { Offering } from '../../lib/types';
import { OfferingImage } from '../../ui/OfferingImage';

/** Carte d'une prestation dans le catalogue : toute la carte mène à la fiche. */
export function OfferingCard({ offering, currency }: { offering: Offering; currency?: string }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-card border border-line bg-surface transition-shadow focus-within:ring-2 focus-within:ring-brand-600 hover:shadow-lg">
      <div className="aspect-[4/3] overflow-hidden">
        <OfferingImage
          photo={offering.photos[0]}
          name={offering.name}
          type={offering.type}
          className="transition-transform duration-300 group-hover:scale-105"
        />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <p className="text-sm text-ink-muted">
          {offering.category?.name ?? OFFERING_TYPE_LABELS[offering.type]}
        </p>
        <h3 className="text-lg font-semibold text-ink">
          <Link
            to={`/catalogue/${offering.slug}`}
            className="after:absolute after:inset-0 focus:outline-none"
          >
            {offering.name}
          </Link>
        </h3>
        <p className="text-ink-muted">{offering.shortDescription}</p>
        <p className="mt-auto pt-2 font-semibold text-brand-800">
          {formatPrice(offering.priceAmount, offering.pricingUnit, currency)}
        </p>
      </div>
    </article>
  );
}
