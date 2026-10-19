import {
  INVOICE_STATUS_LABELS,
  type InvoiceStatus,
  QUOTE_STATUS_LABELS,
  type QuoteStatus,
  type StatusTone,
} from '@chimi/shared';
import { Mail, Phone } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { centsToInput, parseMoney } from './money';

const TONES: Record<StatusTone, string> = {
  warning: 'bg-status-warning-bg text-status-warning-fg',
  info: 'bg-status-info-bg text-status-info-fg',
  accent: 'bg-status-accent-bg text-status-accent-fg',
  success: 'bg-status-success-bg text-status-success-fg',
  danger: 'bg-status-danger-bg text-status-danger-fg',
  neutral: 'bg-status-neutral-bg text-status-neutral-fg',
  done: 'bg-status-done-bg text-status-done-fg',
};

export function ToneBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-medium',
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

const QUOTE_TONES: Record<QuoteStatus, StatusTone> = {
  DRAFT: 'neutral',
  SENT: 'info',
  ACCEPTED: 'success',
  DECLINED: 'danger',
};
const INVOICE_TONES: Record<InvoiceStatus, StatusTone> = {
  DRAFT: 'neutral',
  ISSUED: 'warning',
  PARTIALLY_PAID: 'info',
  PAID: 'success',
  CANCELLED: 'danger',
};

export function QuoteStatusBadge({ status, expired }: { status: QuoteStatus; expired?: boolean }) {
  return expired ? (
    <ToneBadge tone="danger">Expiré</ToneBadge>
  ) : (
    <ToneBadge tone={QUOTE_TONES[status]}>{QUOTE_STATUS_LABELS[status]}</ToneBadge>
  );
}

export function InvoiceStatusBadge({
  status,
  overdue,
}: {
  status: InvoiceStatus;
  overdue?: boolean;
}) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <ToneBadge tone={INVOICE_TONES[status]}>{INVOICE_STATUS_LABELS[status]}</ToneBadge>
      {overdue && <ToneBadge tone="danger">En retard</ToneBadge>}
    </span>
  );
}

/** Bouton « Appeler le client » : ouvre le téléphone sur mobile. */
export function CallButton({
  phoneHref,
  phoneDisplay,
  label = 'Appeler le client',
}: {
  phoneHref: string | null;
  phoneDisplay: string | null;
  label?: string;
}) {
  if (!phoneHref || !phoneDisplay) return null;
  return (
    <a
      href={phoneHref}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-status-success-fg px-4 font-medium text-white hover:bg-[#155a2f]"
    >
      <Phone aria-hidden="true" className="size-4" />
      {label} · {phoneDisplay}
    </a>
  );
}

export function EmailLink({ email }: { email: string | null }) {
  if (!email) return null;
  return (
    <a
      href={`mailto:${email}`}
      className="inline-flex items-center gap-2 font-medium text-brand-700 hover:underline"
    >
      <Mail aria-hidden="true" className="size-4" />
      {email}
    </a>
  );
}

export function Pagination({
  page,
  pageCount,
  onChange,
}: {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-3">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Précédent
      </Button>
      <span className="text-sm text-ink-muted">
        Page {page} sur {pageCount}
      </span>
      <Button
        variant="secondary"
        size="sm"
        disabled={page >= pageCount}
        onClick={() => onChange(page + 1)}
      >
        Suivant
      </Button>
    </nav>
  );
}

/** Boutons de filtre (un seul actif). */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ReadonlyArray<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cx(
            'min-h-10 rounded-full border px-4 text-sm font-medium',
            value === option.value
              ? 'border-brand-700 bg-brand-700 text-white'
              : 'border-line bg-surface hover:bg-brand-50',
          )}
        >
          {option.label}
          {option.count !== undefined && (
            <span className="ml-1.5 opacity-80">({option.count})</span>
          )}
        </button>
      ))}
    </div>
  );
}

interface MoneyInputProps {
  id?: string;
  value: number | null;
  onChange: (cents: number | null) => void;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'aria-label'?: string;
  className?: string;
}

/** Saisie d'un montant en dollars (« 12,50 ») stocké en cents. */
export function MoneyInput({ value, onChange, className, ...rest }: MoneyInputProps) {
  const [text, setText] = useState(centsToInput(value));
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    // Valeur modifiée de l'extérieur (rechargement de la fiche).
    setLastValue(value);
    if (parseMoney(text) !== value) setText(centsToInput(value));
  }
  return (
    <div className={cx('relative', className)}>
      <input
        {...rest}
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const cents = event.target.value.trim() === '' ? null : parseMoney(event.target.value);
          setLastValue(cents);
          onChange(cents);
        }}
        className="min-h-11 w-full rounded-lg border border-line bg-surface pl-3 pr-8 text-right aria-[invalid=true]:border-status-danger-fg"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
      >
        $
      </span>
    </div>
  );
}
