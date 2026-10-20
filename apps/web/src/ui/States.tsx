import { AlertTriangle, Inbox, Loader2, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button';

/** Chargement : texte explicite annoncé aux lecteurs d'écran. */
export function LoadingState({ label = 'Chargement en cours…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-16 text-ink-muted">
      <Loader2 aria-hidden="true" className="size-5 animate-spin" />
      <span>{label}</span>
    </div>
  );
}

/** Grille de cartes grisées pendant le chargement d'une liste. */
export function CardSkeletons({
  count = 6,
  label = 'Chargement du catalogue…',
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-label={label}>
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <li key={i} className="overflow-hidden rounded-card border border-line bg-surface">
            <div className="aspect-[4/3] animate-pulse bg-brand-50" />
            <div className="space-y-3 p-5">
              <div className="h-5 w-2/3 animate-pulse rounded bg-brand-50" />
              <div className="h-4 w-full animate-pulse rounded bg-brand-50" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-brand-50" />
            </div>
          </li>
        ))}
      </ul>
      <span className="sr-only">{label}</span>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}

/** État vide : explique la situation et propose l'action suivante. */
export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line bg-surface px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        {icon ?? <Inbox aria-hidden="true" className="size-6" />}
      </span>
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <div className="max-w-md text-ink-muted">{description}</div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  title?: string;
}

export function ErrorState({
  message,
  onRetry,
  title = 'Impossible d’afficher cette page',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-card border border-status-danger-bg bg-surface px-6 py-12 text-center"
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-status-danger-bg text-status-danger-fg">
        <AlertTriangle aria-hidden="true" className="size-6" />
      </span>
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <p className="max-w-md text-ink-muted">{message}</p>
      {onRetry && (
        <Button
          variant="secondary"
          onClick={onRetry}
          icon={<RotateCcw aria-hidden="true" className="size-4" />}
        >
          Réessayer
        </Button>
      )}
    </div>
  );
}
