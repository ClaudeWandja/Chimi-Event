import type { BookingStatus } from '@chimi/shared';

/** Ce que l'équipe doit faire ensuite, selon le statut. */
export const NEXT_STEP: Record<BookingStatus, string> = {
  PENDING_REVIEW:
    'Vérifiez les disponibilités ci-dessous, puis appelez le client pour confirmer les détails (dates, quantités, lieu, livraison).',
  TO_CONTACT: 'Appelez le client pour confirmer les détails, puis notez le résultat de l’appel.',
  AWAITING_CUSTOMER: 'Le client doit vous répondre. Relancez-le s’il ne donne pas de nouvelles.',
  CONFIRMED:
    'La réservation est confirmée. Préparez le devis ou la facture, et l’organisation du jour J.',
  REFUSED: 'Cette demande a été refusée. Aucune action n’est nécessaire.',
  CANCELLED: 'Cette demande a été annulée. Aucune action n’est nécessaire.',
  COMPLETED: 'L’événement a eu lieu. Vérifiez que la facture est réglée.',
};
