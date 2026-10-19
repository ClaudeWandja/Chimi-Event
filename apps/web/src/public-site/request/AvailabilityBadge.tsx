import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import type { PublicAvailability } from '../../lib/types';
import { cx } from '../../ui/cx';

const STYLES: Record<PublicAvailability, { className: string; Icon: typeof CheckCircle2 }> = {
  AVAILABLE: { className: 'bg-status-success-bg text-status-success-fg', Icon: CheckCircle2 },
  LIMITED: { className: 'bg-status-warning-bg text-status-warning-fg', Icon: AlertTriangle },
  TO_CONFIRM: { className: 'bg-status-info-bg text-status-info-fg', Icon: HelpCircle },
  UNAVAILABLE: { className: 'bg-status-danger-bg text-status-danger-fg', Icon: XCircle },
};

/** Disponibilité indicative d'une prestation aux dates choisies (jamais une garantie). */
export function AvailabilityBadge({
  status,
  label,
}: {
  status: PublicAvailability;
  label: string;
}) {
  const { className, Icon } = STYLES[status];
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium',
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
      {label}
    </span>
  );
}
