import { Check } from 'lucide-react';
import { cx } from './cx';

interface StepperProps {
  steps: readonly string[];
  /** Index (0) de l'étape en cours. */
  current: number;
}

/** Progression d'un formulaire en plusieurs étapes. */
export function Stepper({ steps, current }: StepperProps) {
  return (
    <nav aria-label="Étapes de la demande">
      <ol className="flex flex-wrap gap-x-6 gap-y-2">
        {steps.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li
              key={step}
              aria-current={active ? 'step' : undefined}
              className={cx(
                'flex items-center gap-2 text-sm',
                active ? 'font-semibold text-brand-800' : 'text-ink-muted',
              )}
            >
              <span
                className={cx(
                  'flex size-7 items-center justify-center rounded-full border text-sm',
                  done && 'border-brand-700 bg-brand-700 text-white',
                  active && 'border-brand-700 text-brand-800',
                  !done && !active && 'border-line',
                )}
              >
                {done ? <Check aria-hidden="true" className="size-4" /> : index + 1}
              </span>
              <span>
                {step}
                {done && <span className="sr-only"> (terminée)</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
