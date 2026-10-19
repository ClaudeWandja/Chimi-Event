/**
 * Cycle de vie d'une demande de réservation.
 * Source unique des statuts, libellés et transitions autorisées.
 * Le serveur applique ces règles ; le site s'en sert pour l'affichage.
 */
export const BOOKING_STATUSES = [
  'PENDING_REVIEW',
  'TO_CONTACT',
  'AWAITING_CUSTOMER',
  'CONFIRMED',
  'REFUSED',
  'CANCELLED',
  'COMPLETED',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Repère visuel associé à un statut (couleur sémantique, toujours accompagnée du libellé). */
export type StatusTone = 'warning' | 'info' | 'accent' | 'success' | 'danger' | 'neutral' | 'done';

export interface BookingStatusInfo {
  label: string;
  /** Phrase courte expliquant le statut à un utilisateur non technicien. */
  description: string;
  tone: StatusTone;
  /** Statut final : plus aucune transition possible. */
  isFinal: boolean;
}

export const BOOKING_STATUS_INFO: Record<BookingStatus, BookingStatusInfo> = {
  PENDING_REVIEW: {
    label: 'En attente de validation',
    description: 'Nouvelle demande : personne ne l’a encore examinée.',
    tone: 'warning',
    isFinal: false,
  },
  TO_CONTACT: {
    label: 'À contacter',
    description: 'Demande examinée : il faut appeler le client pour confirmer les détails.',
    tone: 'info',
    isFinal: false,
  },
  AWAITING_CUSTOMER: {
    label: 'En attente de réponse du client',
    description: 'Le client a été contacté, on attend son retour.',
    tone: 'accent',
    isFinal: false,
  },
  CONFIRMED: {
    label: 'Confirmée',
    description: 'Réservation ferme : le matériel est bloqué pour ces dates.',
    tone: 'success',
    isFinal: false,
  },
  REFUSED: {
    label: 'Refusée',
    description: 'L’entreprise ne peut pas honorer cette demande.',
    tone: 'danger',
    isFinal: true,
  },
  CANCELLED: {
    label: 'Annulée',
    description: 'La demande a été annulée.',
    tone: 'neutral',
    isFinal: true,
  },
  COMPLETED: {
    label: 'Terminée',
    description: 'L’événement a eu lieu.',
    tone: 'done',
    isFinal: true,
  },
};

export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  PENDING_REVIEW: ['TO_CONTACT', 'AWAITING_CUSTOMER', 'CONFIRMED', 'REFUSED', 'CANCELLED'],
  TO_CONTACT: ['AWAITING_CUSTOMER', 'CONFIRMED', 'REFUSED', 'CANCELLED'],
  AWAITING_CUSTOMER: ['TO_CONTACT', 'CONFIRMED', 'REFUSED', 'CANCELLED'],
  CONFIRMED: ['AWAITING_CUSTOMER', 'CANCELLED', 'COMPLETED'],
  REFUSED: [],
  CANCELLED: [],
  COMPLETED: [],
};

/** Statuts pour lesquels le stock est réellement engagé. */
export const STOCK_COMMITTING_STATUSES: readonly BookingStatus[] = ['CONFIRMED'];

/** Statuts qui exigent un motif écrit. */
export const STATUSES_REQUIRING_REASON: readonly BookingStatus[] = ['REFUSED', 'CANCELLED'];

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return BOOKING_TRANSITIONS[from].includes(to);
}

export function isBookingStatus(value: unknown): value is BookingStatus {
  return typeof value === 'string' && (BOOKING_STATUSES as readonly string[]).includes(value);
}
