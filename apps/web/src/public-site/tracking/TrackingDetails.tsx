import { phoneHref } from '@chimi/shared';
import { CalendarDays, MapPin, Phone } from 'lucide-react';
import { formatDateRange, formatDateTime } from '../../lib/format';
import type { TrackingView } from '../../lib/types';
import { StatusBadge } from '../../ui/StatusBadge';

/** État d'une demande vu par le client (informations volontairement limitées). */
export function TrackingDetails({ tracking }: { tracking: TrackingView }) {
  return (
    <div className="space-y-6">
      <section className="rounded-card border border-line bg-surface p-6">
        <p className="text-sm text-ink-muted">Demande</p>
        <p className="font-mono text-2xl font-semibold tracking-wider">{tracking.reference}</p>
        <div className="mt-4">
          <StatusBadge status={tracking.status} />
        </div>
        <p className="mt-4 text-lg text-ink">{tracking.nextStep}</p>
        <p className="mt-2 text-sm text-ink-muted">
          Dernière mise à jour : {formatDateTime(tracking.statusChangedAt)}
        </p>
      </section>

      <section
        aria-labelledby="evenement"
        className="rounded-card border border-line bg-surface p-6"
      >
        <h2 id="evenement" className="text-lg font-semibold">
          {tracking.event.type}
        </h2>
        <p className="mt-2 flex items-center gap-2 text-ink-muted">
          <CalendarDays aria-hidden="true" className="size-4" />
          {formatDateRange(tracking.event.startDate, tracking.event.endDate)}
        </p>
        <p className="mt-1 flex items-center gap-2 text-ink-muted">
          <MapPin aria-hidden="true" className="size-4" />
          {tracking.event.city}
        </p>
        <h3 className="mt-5 font-semibold">Prestations demandées</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {tracking.items.map((item) => (
            <li key={item.name}>
              {item.name} × {item.quantity}
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="historique"
        className="rounded-card border border-line bg-surface p-6"
      >
        <h2 id="historique" className="text-lg font-semibold">
          Historique
        </h2>
        <ol className="mt-4 space-y-4 border-l-2 border-brand-100 pl-5">
          {tracking.history.map((entry, index) => (
            <li key={`${entry.date}-${index}`} className="relative">
              <span
                aria-hidden="true"
                className="absolute -left-[1.6rem] top-1.5 size-3 rounded-full bg-brand-600"
              />
              <p className="font-medium">{entry.label}</p>
              <p className="text-sm text-ink-muted">{formatDateTime(entry.date)}</p>
            </li>
          ))}
        </ol>
      </section>

      {(tracking.business.phone || tracking.business.email) && (
        <section className="rounded-card bg-brand-50 p-6">
          <h2 className="font-semibold">Une question sur votre demande ?</h2>
          <p className="mt-1 text-ink-muted">Rappelez la référence {tracking.reference}.</p>
          <div className="mt-3 flex flex-wrap gap-4">
            {tracking.business.phone && (
              <a
                href={phoneHref(tracking.business.phone)}
                className="inline-flex items-center gap-2 font-medium text-brand-700 underline"
              >
                <Phone aria-hidden="true" className="size-4" />
                {tracking.business.phone}
              </a>
            )}
            {tracking.business.email && (
              <a
                href={`mailto:${tracking.business.email}`}
                className="font-medium text-brand-700 underline"
              >
                {tracking.business.email}
              </a>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
