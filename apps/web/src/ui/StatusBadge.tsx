import { BOOKING_STATUS_INFO, type BookingStatus, type StatusTone } from '@chimi/shared';
import {
  CheckCircle2,
  CircleDashed,
  Clock,
  Flag,
  type LucideIcon,
  MessageCircleQuestion,
  Phone,
  XCircle,
} from 'lucide-react';

const TONE_CLASSES: Record<StatusTone, string> = {
  warning: 'bg-status-warning-bg text-status-warning-fg',
  info: 'bg-status-info-bg text-status-info-fg',
  accent: 'bg-status-accent-bg text-status-accent-fg',
  success: 'bg-status-success-bg text-status-success-fg',
  danger: 'bg-status-danger-bg text-status-danger-fg',
  neutral: 'bg-status-neutral-bg text-status-neutral-fg',
  done: 'bg-status-done-bg text-status-done-fg',
};

const STATUS_ICONS: Record<BookingStatus, LucideIcon> = {
  PENDING_REVIEW: Clock,
  TO_CONTACT: Phone,
  AWAITING_CUSTOMER: MessageCircleQuestion,
  CONFIRMED: CheckCircle2,
  REFUSED: XCircle,
  CANCELLED: CircleDashed,
  COMPLETED: Flag,
};

interface StatusBadgeProps {
  status: BookingStatus;
}

/** Statut d'une demande : toujours un libellé textuel + une couleur + une icône. */
export function StatusBadge({ status }: StatusBadgeProps) {
  const info = BOOKING_STATUS_INFO[status];
  const Icon = STATUS_ICONS[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium ${TONE_CLASSES[info.tone]}`}
      title={info.description}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {info.label}
    </span>
  );
}
