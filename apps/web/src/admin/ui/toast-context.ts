import { createContext, useContext } from 'react';

export type ToastTone = 'success' | 'error';

export const ToastContext = createContext<((message: string, tone?: ToastTone) => void) | null>(
  null,
);

/** Affiche un message éphémère de succès ou d'erreur. */
export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error('useToast doit être utilisé dans ToastProvider');
  return toast;
}
