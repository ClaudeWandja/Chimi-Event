import type { BookingRequestCreated } from '../../lib/types';

/**
 * Dernière demande envoyée, gardée le temps de l'onglet (sessionStorage) pour que la page
 * de confirmation survive à un rechargement. Le jeton de suivi n'est jamais placé dans l'adresse
 * d'une autre page que celle du suivi, ni conservé au-delà de la session.
 */
const KEY = 'chimi.derniere-demande';

export function saveLastRequest(result: BookingRequestCreated): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(result));
  } catch {
    // Stockage indisponible : la page de confirmation affichera un message générique.
  }
}

export function readLastRequest(): BookingRequestCreated | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BookingRequestCreated>;
    return typeof parsed.reference === 'string' && typeof parsed.trackingToken === 'string'
      ? (parsed as BookingRequestCreated)
      : null;
  } catch {
    return null;
  }
}
