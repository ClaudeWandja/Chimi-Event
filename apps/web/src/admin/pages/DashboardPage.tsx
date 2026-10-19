import { formatDateLong } from '@chimi/shared';
import { AlertTriangle, ArrowRight, CalendarDays, CheckCircle2, Phone } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateRange, money } from '../../lib/format';
import { ErrorState, LoadingState } from '../../ui/States';
import { useDashboard } from '../hooks';
import type { Conflict, RequestCard, TodoSection } from '../types';
import { Card, PageHeader } from '../ui/PageHeader';

/** Lien vers la liste complète de chaque rubrique « À faire ». */
const SECTION_LINKS: Partial<Record<TodoSection['kind'], { to: string; label: string }>> = {
  NEW_REQUESTS: {
    to: '/admin/demandes?statut=PENDING_REVIEW',
    label: 'Voir toutes les nouvelles demandes',
  },
  CALL_CUSTOMERS: {
    to: '/admin/demandes?statut=TO_CONTACT',
    label: 'Voir tous les clients à appeler',
  },
  FOLLOW_UP: {
    to: '/admin/demandes?statut=AWAITING_CUSTOMER',
    label: 'Voir les demandes en attente',
  },
  QUOTES_EXPIRING: {
    to: '/admin/documents?onglet=devis&statut=SENT',
    label: 'Voir les devis envoyés',
  },
  INVOICES_OVERDUE: { to: '/admin/documents?onglet=factures', label: 'Voir les factures' },
  FAILED_EMAILS: { to: '/admin/parametres/courriels', label: 'Voir les courriels non envoyés' },
};

function RequestRow({ item }: { item: RequestCard }) {
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium text-ink">
          {item.customerName} <span className="font-normal text-ink-muted">· {item.eventType}</span>
        </p>
        <p className="text-sm text-ink-muted">
          {formatDateRange(item.eventStartDate, item.eventEndDate)} · {item.venueCity} ·{' '}
          {item.reference}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {item.customerPhoneHref && (
          <a
            href={item.customerPhoneHref}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-medium hover:bg-brand-50"
            aria-label={`Appeler ${item.customerName} au ${item.customerPhone}`}
          >
            <Phone aria-hidden="true" className="size-4" />
            Appeler
          </a>
        )}
        <Link
          to={`/admin/demandes/${item.id}`}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-brand-700 px-3 text-sm font-medium text-white hover:bg-brand-800"
          aria-label={`Voir la demande de ${item.customerName}`}
        >
          Voir la demande
        </Link>
      </div>
    </li>
  );
}

function SectionItems({ section }: { section: TodoSection }) {
  if (section.kind === 'AVAILABILITY_CONFLICTS') {
    return (
      <ul className="divide-y divide-line">
        {(section.items as unknown as Conflict[]).map((conflict, index) => (
          <li key={index} className="py-3">
            <p className="text-sm text-ink">{conflict.messages[0]}</p>
            {conflict.bookingRequestId && (
              <Link
                to={`/admin/demandes/${conflict.bookingRequestId}`}
                className="text-sm font-medium text-brand-700 hover:underline"
              >
                Voir la demande {conflict.reference} ({conflict.customerName})
              </Link>
            )}
            {conflict.offeringId && (
              <Link
                to={`/admin/catalogue/${conflict.offeringId}`}
                className="text-sm font-medium text-brand-700 hover:underline"
              >
                Voir le calendrier de « {conflict.offeringName} »
              </Link>
            )}
          </li>
        ))}
      </ul>
    );
  }
  if (section.kind === 'QUOTES_EXPIRING') {
    return (
      <ul className="divide-y divide-line">
        {section.items.map((item) => {
          const quote = item as {
            id: string;
            number: string;
            validUntil: string;
            customerName: string;
          };
          return (
            <li key={quote.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="text-sm">
                {quote.number} · {quote.customerName} · expire le {formatDateLong(quote.validUntil)}
              </span>
              <Link
                to={`/admin/devis/${quote.id}`}
                className="text-sm font-medium text-brand-700 hover:underline"
              >
                Voir le devis
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  if (section.kind === 'INVOICES_OVERDUE') {
    return (
      <ul className="divide-y divide-line">
        {section.items.map((item) => {
          const invoice = item as {
            id: string;
            number: string;
            dueDate: string;
            balance: number;
            customerName: string;
          };
          return (
            <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="text-sm">
                {invoice.number} · {invoice.customerName} · {money(invoice.balance)} restant
              </span>
              <Link
                to={`/admin/factures/${invoice.id}`}
                className="text-sm font-medium text-brand-700 hover:underline"
              >
                Voir la facture
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  if (section.items.length === 0) return null;
  return (
    <ul className="divide-y divide-line">
      {(section.items as unknown as RequestCard[]).map((item) => (
        <RequestRow key={item.id} item={item} />
      ))}
    </ul>
  );
}

export function DashboardPage() {
  const dashboard = useDashboard();
  if (dashboard.isPending) return <LoadingState label="Chargement du tableau de bord…" />;
  if (dashboard.isError)
    return (
      <ErrorState message={dashboard.error.message} onRetry={() => void dashboard.refetch()} />
    );

  const data = dashboard.data;
  const todo = data.todo.filter((section) => section.count > 0);
  const currency = data.currency;

  return (
    <>
      <PageHeader
        title="Bonjour !"
        description={`Voici ce qui demande votre attention aujourd’hui, ${formatDateLong(data.today)}.`}
      />

      <section aria-labelledby="a-faire" className="space-y-4">
        <h2 id="a-faire" className="text-xl font-semibold">
          À faire aujourd’hui
        </h2>
        {todo.length === 0 ? (
          <div className="flex items-center gap-3 rounded-card border border-status-success-bg bg-surface p-5">
            <CheckCircle2 aria-hidden="true" className="size-6 text-status-success-fg" />
            <p>Rien d’urgent : toutes les demandes sont traitées. Bonne journée !</p>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {todo.map((section) => {
              const link = SECTION_LINKS[section.kind];
              const urgent = [
                'AVAILABILITY_CONFLICTS',
                'EVENTS_SOON_UNCONFIRMED',
                'FAILED_EMAILS',
              ].includes(section.kind);
              return (
                <Card
                  key={section.kind}
                  className={urgent ? 'border-status-warning-bg' : undefined}
                  title={
                    <span className="flex items-center gap-2">
                      {urgent && (
                        <AlertTriangle
                          aria-hidden="true"
                          className="size-5 text-status-warning-fg"
                        />
                      )}
                      {section.title}
                      <span className="rounded-full bg-brand-50 px-2.5 text-base font-semibold text-brand-800">
                        {section.count}
                      </span>
                    </span>
                  }
                  description={section.hint}
                >
                  <SectionItems section={section} />
                  {link && (
                    <Link
                      to={link.to}
                      className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
                    >
                      {link.label}
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card
          title="Événements confirmés des 14 prochains jours"
          actions={
            <Link
              to="/admin/reservations"
              className="text-sm font-medium text-brand-700 hover:underline"
            >
              Toutes les réservations
            </Link>
          }
        >
          {data.upcomingEvents.length === 0 ? (
            <p className="text-ink-muted">Aucun événement confirmé dans les 14 prochains jours.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.upcomingEvents.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div>
                    <p className="flex items-center gap-2 font-medium">
                      <CalendarDays aria-hidden="true" className="size-4 text-brand-700" />
                      {formatDateRange(event.eventStartDate, event.eventEndDate)}
                    </p>
                    <p className="text-ink">
                      {event.customerName} · {event.eventType} · {event.venueCity}
                    </p>
                    <p className="text-sm text-ink-muted">
                      {event.items.map((item) => `${item.name} × ${item.quantity}`).join(', ')}
                    </p>
                  </div>
                  <Link
                    to={`/admin/demandes/${event.id}`}
                    className="shrink-0 text-sm font-medium text-brand-700 hover:underline"
                  >
                    Voir la réservation
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Ce mois-ci">
          <dl className="space-y-4">
            <div>
              <dt className="text-sm text-ink-muted">Demandes reçues</dt>
              <dd className="text-2xl font-semibold">{data.activity.requestsThisMonth}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Réservations confirmées</dt>
              <dd className="text-2xl font-semibold">{data.activity.confirmedThisMonth}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Montant facturé (taxes incluses)</dt>
              <dd className="text-2xl font-semibold">
                {money(data.activity.revenueThisMonth, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Reste à encaisser (toutes factures)</dt>
              <dd className="text-2xl font-semibold">
                {money(data.activity.outstandingAmount, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Demandes en cours de traitement</dt>
              <dd className="text-2xl font-semibold">{data.activity.openRequests}</dd>
            </div>
          </dl>
          <Link
            to="/admin/statistiques"
            className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
          >
            Voir les statistiques
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </Card>
      </div>
    </>
  );
}
