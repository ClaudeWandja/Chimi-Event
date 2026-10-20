import { useSyncExternalStore } from 'react';
import type { OfferingType, PricingUnit } from '@chimi/shared';

/**
 * « Ma demande » : prestations choisies par le visiteur avant l'envoi.
 * Conservée dans le navigateur (localStorage) pour survivre à un rechargement.
 * C'est une commodité : les prix et disponibilités font foi côté serveur.
 */

export interface SelectedItem {
  offeringId: string;
  slug: string;
  name: string;
  type: OfferingType;
  quantity: number;
  priceAmount: number | null;
  pricingUnit: PricingUnit;
  minQuantity: number;
  maxQuantityPerRequest: number | null;
  photoUrl: string | null;
}

export interface Selection {
  items: SelectedItem[];
  startDate: string;
  endDate: string;
}

const STORAGE_KEY = 'chimi.ma-demande.v1';
const EMPTY: Selection = { items: [], startDate: '', endDate: '' };

function isSelection(value: unknown): value is Selection {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Selection;
  return (
    Array.isArray(candidate.items) &&
    typeof candidate.startDate === 'string' &&
    typeof candidate.endDate === 'string' &&
    candidate.items.every(
      (item) =>
        typeof item?.offeringId === 'string' &&
        typeof item.name === 'string' &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0,
    )
  );
}

function read(): Selection {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    return isSelection(parsed) ? parsed : EMPTY;
  } catch {
    // Stockage indisponible (navigation privée…) ou contenu illisible : on repart de zéro.
    return EMPTY;
  }
}

let state: Selection = typeof window === 'undefined' ? EMPTY : read();
const listeners = new Set<() => void>();

function write(next: Selection): void {
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Sans stockage, la sélection reste valable jusqu'à la fermeture de l'onglet.
  }
  listeners.forEach((listener) => listener());
}

function clampQuantity(
  item: Pick<SelectedItem, 'minQuantity' | 'maxQuantityPerRequest'>,
  quantity: number,
) {
  const atLeast = Math.max(item.minQuantity, Math.round(quantity));
  return item.maxQuantityPerRequest ? Math.min(item.maxQuantityPerRequest, atLeast) : atLeast;
}

export const selectionStore = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Ajoute une prestation, ou augmente sa quantité si elle est déjà choisie. */
  add(item: SelectedItem) {
    const existing = state.items.find((i) => i.offeringId === item.offeringId);
    const items = existing
      ? state.items.map((i) =>
          i.offeringId === item.offeringId
            ? { ...i, quantity: clampQuantity(i, i.quantity + item.quantity) }
            : i,
        )
      : [...state.items, { ...item, quantity: clampQuantity(item, item.quantity) }];
    write({ ...state, items });
  },
  setQuantity(offeringId: string, quantity: number) {
    write({
      ...state,
      items: state.items.map((i) =>
        i.offeringId === offeringId ? { ...i, quantity: clampQuantity(i, quantity) } : i,
      ),
    });
  },
  remove(offeringId: string) {
    write({ ...state, items: state.items.filter((i) => i.offeringId !== offeringId) });
  },
  setDates(startDate: string, endDate: string) {
    write({ ...state, startDate, endDate });
  },
  clear() {
    write(EMPTY);
  },
  /** Relit le stockage (tests, ou autre onglet). */
  reload() {
    state = read();
    listeners.forEach((listener) => listener());
  },
};

// Synchronisation entre onglets.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) selectionStore.reload();
  });
}

export function useSelection(): Selection {
  return useSyncExternalStore(selectionStore.subscribe, selectionStore.get, selectionStore.get);
}

export function selectionCount(selection: Selection): number {
  return selection.items.length;
}
