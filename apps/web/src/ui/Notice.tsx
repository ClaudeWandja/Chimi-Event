import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from './cx';

type Tone = 'info' | 'success' | 'warning' | 'error';

const STYLES: Record<Tone, { box: string; icon: ReactNode }> = {
  info: {
    box: 'border-status-info-bg bg-status-info-bg/60 text-status-info-fg',
    icon: <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" />,
  },
  success: {
    box: 'border-status-success-bg bg-status-success-bg/70 text-status-success-fg',
    icon: <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />,
  },
  warning: {
    box: 'border-status-warning-bg bg-status-warning-bg/70 text-status-warning-fg',
    icon: <AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />,
  },
  error: {
    box: 'border-status-danger-bg bg-status-danger-bg/70 text-status-danger-fg',
    icon: <XCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0" />,
  },
};

interface NoticeProps {
  tone?: Tone;
  title?: string;
  children: ReactNode;
  className?: string;
}

/** Message contextuel (information, succès, avertissement, erreur), toujours avec texte + icône. */
export function Notice({ tone = 'info', title, children, className }: NoticeProps) {
  const style = STYLES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx('flex gap-3 rounded-lg border px-4 py-3', style.box, className)}
    >
      {style.icon}
      <div className="space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className="text-ink">{children}</div>
      </div>
    </div>
  );
}
