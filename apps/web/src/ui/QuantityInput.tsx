import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';

interface QuantityInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number | null;
  /** Nom de l'élément, pour des boutons explicites (« Retirer une chaise »). */
  itemName: string;
  label?: string;
}

/** Choix d'une quantité avec boutons − / + et saisie directe. */
export function QuantityInput({
  value,
  onChange,
  min = 1,
  max,
  itemName,
  label = 'Quantité',
}: QuantityInputProps) {
  const id = useId();
  const clamp = (next: number) => Math.max(min, max ? Math.min(max, next) : next);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="inline-flex items-stretch rounded-lg border border-line bg-surface">
        <button
          type="button"
          onClick={() => onChange(clamp(value - 1))}
          disabled={value <= min}
          aria-label={`Diminuer la quantité de ${itemName}`}
          className="flex w-11 items-center justify-center rounded-l-lg text-brand-700 hover:bg-brand-50 disabled:text-ink-muted/50"
        >
          <Minus aria-hidden="true" className="size-4" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max ?? undefined}
          value={value}
          onChange={(event) => {
            const parsed = Number.parseInt(event.target.value, 10);
            if (!Number.isNaN(parsed)) onChange(clamp(parsed));
          }}
          className="w-20 border-x border-line text-center text-lg font-medium [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button
          type="button"
          onClick={() => onChange(clamp(value + 1))}
          disabled={max !== null && max !== undefined && value >= max}
          aria-label={`Augmenter la quantité de ${itemName}`}
          className="flex w-11 items-center justify-center rounded-r-lg text-brand-700 hover:bg-brand-50 disabled:text-ink-muted/50"
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  );
}
