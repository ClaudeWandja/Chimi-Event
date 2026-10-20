import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { FormEvent, ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Ce qui va se passer, en une ou deux phrases. */
  description: ReactNode;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => void | Promise<void>;
  loading?: boolean;
  error?: string | null;
  /** Champs complémentaires (motif, case à cocher…). */
  children?: ReactNode;
  /** Désactive le bouton de confirmation (ex. case non cochée). */
  confirmDisabled?: boolean;
}

/**
 * Confirmation avant une action importante ou irréversible.
 * Accessible : focus piégé dans la boîte, Échap pour fermer, titre et description annoncés.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  tone = 'primary',
  onConfirm,
  loading = false,
  error,
  children,
  confirmDisabled = false,
}: ConfirmDialogProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // L'erreur éventuelle est affichée via la propriété `error` : on évite un rejet non traité.
    Promise.resolve()
      .then(onConfirm)
      .catch(() => undefined);
  };
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-brand-900/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card bg-surface p-6 shadow-xl">
          <form onSubmit={submit} className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <Dialog.Title className="text-xl font-semibold text-ink">{title}</Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-lg p-1 text-ink-muted hover:bg-brand-50"
                  aria-label="Fermer sans rien faire"
                  disabled={loading}
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Description asChild>
              <div className="text-ink-muted">{description}</div>
            </Dialog.Description>
            {children}
            {error && <Notice tone="error">{error}</Notice>}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Dialog.Close asChild>
                <Button variant="secondary" disabled={loading}>
                  Annuler
                </Button>
              </Dialog.Close>
              <Button
                type="submit"
                variant={tone === 'danger' ? 'danger' : 'primary'}
                loading={loading}
                disabled={confirmDisabled}
              >
                {confirmLabel}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
