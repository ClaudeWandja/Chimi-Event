import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money } from '../../lib/format';
import { ErrorState, LoadingState } from '../../ui/States';
import { StatusBadge } from '../../ui/StatusBadge';
import { useStatistics } from '../hooks';
import type { Statistics } from '../types';
import { Card, PageHeader } from '../ui/PageHeader';
import { FilterChips } from '../ui/widgets';

const PERIODS = [
  { value: '6', label: '6 derniers mois' },
  { value: '12', label: '12 derniers mois' },
  { value: '24', label: '24 derniers mois' },
] as const;

/** Couleur des barres (validée : contraste ≥ 3:1 sur la surface). Le texte reste en couleurs d'encre. */
const BAR = 'var(--color-brand-600)';
const GRID = 'var(--color-line)';
const MUTED = 'var(--color-ink-muted)';

type Metric = 'requestsReceived' | 'eventsConfirmed' | 'invoicedAmount';

/** Abréviations usuelles des mois en français. */
const MONTH_ABBREVIATIONS: Record<string, string> = {
  janvier: 'janv.',
  février: 'févr.',
  mars: 'mars',
  avril: 'avr.',
  mai: 'mai',
  juin: 'juin',
  juillet: 'juil.',
  août: 'août',
  septembre: 'sept.',
  octobre: 'oct.',
  novembre: 'nov.',
  décembre: 'déc.',
};

interface ChartProps {
  data: Statistics['monthly'];
  metric: Metric;
  title: string;
  description: string;
  period: string;
  format: (value: number) => string;
}

/** Histogramme d'une seule série : titre explicite, période, infobulle au survol et tableau des chiffres. */
function MonthlyChart({ data, metric, title, description, period, format }: ChartProps) {
  const short = (label: string) => {
    const [month, year] = label.split(' ');
    return `${MONTH_ABBREVIATIONS[month!] ?? month} ${year!.slice(2)}`;
  };
  const compact = (value: number) =>
    metric === 'invoicedAmount'
      ? value >= 100_000
        ? `${Math.round(value / 100_000)} k$`
        : `${Math.round(value / 100)} $`
      : String(value);
  return (
    <Card title={title} description={`${description} — ${period}.`}>
      <div
        className="h-64"
        role="img"
        aria-label={`${title}, ${period}. Les valeurs détaillées sont dans le tableau ci-dessous.`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID} strokeWidth={1} />
            <XAxis
              dataKey="label"
              tickFormatter={short}
              tick={{ fill: MUTED, fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: GRID }}
              interval="preserveStartEnd"
            />
            <YAxis
              allowDecimals={false}
              tickFormatter={compact}
              tick={{ fill: MUTED, fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={48}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-brand-50)' }}
              formatter={(value) => [format(Number(value)), title]}
              labelStyle={{ color: 'var(--color-ink)', fontWeight: 600 }}
              contentStyle={{ borderRadius: 8, borderColor: 'var(--color-line)' }}
            />
            <Bar
              dataKey={metric}
              fill={BAR}
              maxBarSize={24}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium text-brand-700">
          Voir les chiffres mois par mois
        </summary>
        <table className="mt-2 w-full text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="border-b border-line text-left text-ink-muted">
              <th scope="col" className="py-1 font-medium">
                Mois
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Valeur
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.month} className="border-b border-line/60">
                <th scope="row" className="py-1 text-left font-normal">
                  {row.label}
                </th>
                <td className="py-1 text-right">{format(row[metric])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Card>
  );
}

export function StatisticsPage() {
  const [months, setMonths] = useState<'6' | '12' | '24'>('12');
  const stats = useStatistics(Number(months));

  return (
    <>
      <PageHeader
        title="Statistiques"
        description="L’évolution de votre activité, mois par mois. Les montants incluent les taxes et tiennent compte des avoirs."
      />
      <div className="mb-6">
        <FilterChips label="Période" options={PERIODS} value={months} onChange={setMonths} />
      </div>
      {stats.isPending && <LoadingState label="Calcul des statistiques…" />}
      {stats.isError && (
        <ErrorState message={stats.error.message} onRetry={() => void stats.refetch()} />
      )}
      {stats.data && <StatisticsView stats={stats.data} />}
    </>
  );
}

function StatisticsView({ stats }: { stats: Statistics }) {
  const period = stats.period.label;
  const invoiced = stats.monthly.reduce((sum, m) => sum + m.invoicedAmount, 0);
  return (
    <div className="space-y-6">
      <section
        aria-label={`Chiffres clés ${period}`}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Tile label="Demandes reçues" value={String(stats.totals.requestsReceived)} />
        <Tile
          label="Demandes devenues réservations"
          value={String(stats.totals.requestsConfirmed)}
        />
        <Tile
          label="Taux de confirmation"
          value={
            stats.totals.confirmationRate === null ? '—' : `${stats.totals.confirmationRate} %`
          }
          hint="Parmi les demandes confirmées, refusées ou annulées."
        />
        <Tile label="Montant facturé" value={money(invoiced, stats.currency)} />
      </section>
      <p className="text-sm text-ink-muted">Période : {period}.</p>

      <div className="grid gap-6 xl:grid-cols-2">
        <MonthlyChart
          data={stats.monthly}
          metric="requestsReceived"
          title="Demandes reçues par mois"
          description="Nombre de demandes envoyées par vos clients"
          period={period}
          format={(v) => `${v} demande${v > 1 ? 's' : ''}`}
        />
        <MonthlyChart
          data={stats.monthly}
          metric="eventsConfirmed"
          title="Événements confirmés par mois"
          description="Réservations confirmées, comptées au mois de l’événement"
          period={period}
          format={(v) => `${v} événement${v > 1 ? 's' : ''}`}
        />
        <MonthlyChart
          data={stats.monthly}
          metric="invoicedAmount"
          title="Montant facturé par mois"
          description="Factures émises moins avoirs, taxes comprises"
          period={period}
          format={(v) => money(v, stats.currency)}
        />

        <Card
          title="Prestations les plus réservées"
          description={`Réservations confirmées ou terminées — ${period}.`}
        >
          {stats.topOfferings.length === 0 ? (
            <p className="text-ink-muted">Pas encore de réservation sur cette période.</p>
          ) : (
            <ol className="space-y-3">
              {stats.topOfferings.map((offering, index) => (
                <li key={offering.name} className="flex items-baseline justify-between gap-3">
                  <span>
                    <span className="mr-2 font-semibold text-ink-muted">{index + 1}.</span>
                    {offering.name}
                  </span>
                  <span className="text-sm text-ink-muted">
                    {offering.bookings} réservation{offering.bookings > 1 ? 's' : ''} ·{' '}
                    {offering.quantity} unités
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card
        title="Où en sont les demandes"
        description={`Statut actuel des demandes reçues — ${period}.`}
      >
        {stats.requestsByStatus.length === 0 ? (
          <p className="text-ink-muted">Aucune demande sur cette période.</p>
        ) : (
          <ul className="flex flex-wrap gap-4">
            {stats.requestsByStatus.map((row) => (
              <li key={row.status} className="flex items-center gap-2">
                <StatusBadge status={row.status} />
                <span className="font-semibold">{row.count}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-card border border-line bg-surface p-5">
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}
