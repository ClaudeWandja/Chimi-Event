/** Libellés en français des énumérations affichées dans l'administration et sur les documents. */

export const ITEM_STATUS_LABELS = {
  AVAILABLE: 'Disponible',
  MAINTENANCE: 'En réparation ou entretien',
  RETIRED: 'Retiré de la location',
} as const;
export type ItemStatus = keyof typeof ITEM_STATUS_LABELS;

export const CONTACT_CHANNEL_LABELS = {
  PHONE: 'Téléphone',
  EMAIL: 'Courriel',
  IN_PERSON: 'En personne',
  OTHER: 'Autre',
} as const;
export type ContactChannel = keyof typeof CONTACT_CHANNEL_LABELS;

export const CONTACT_OUTCOME_LABELS = {
  REACHED: 'Client joint',
  NO_ANSWER: 'Pas de réponse',
  LEFT_MESSAGE: 'Message laissé',
} as const;
export type ContactOutcome = keyof typeof CONTACT_OUTCOME_LABELS;

export const QUOTE_STATUS_LABELS = {
  DRAFT: 'Brouillon',
  SENT: 'Envoyé au client',
  ACCEPTED: 'Accepté',
  DECLINED: 'Refusé par le client',
} as const;
export type QuoteStatus = keyof typeof QUOTE_STATUS_LABELS;

export const INVOICE_STATUS_LABELS = {
  DRAFT: 'Brouillon',
  ISSUED: 'Émise — en attente de paiement',
  PARTIALLY_PAID: 'Partiellement payée',
  PAID: 'Payée',
  CANCELLED: 'Annulée par un avoir',
} as const;
export type InvoiceStatus = keyof typeof INVOICE_STATUS_LABELS;

export const INVOICE_KIND_LABELS = {
  INVOICE: 'Facture',
  CREDIT_NOTE: 'Avoir',
} as const;
export type InvoiceKind = keyof typeof INVOICE_KIND_LABELS;

export const PAYMENT_METHOD_LABELS = {
  CASH: 'Comptant',
  BANK_TRANSFER: 'Virement bancaire',
  INTERAC: 'Virement Interac',
  CHECK: 'Chèque',
  CARD_TERMINAL: 'Carte (terminal de paiement)',
  PROVIDER: 'Paiement en ligne',
  OTHER: 'Autre',
} as const;
export type PaymentMethod = keyof typeof PAYMENT_METHOD_LABELS;

/** Moyens qu'un administrateur peut enregistrer à la main (le paiement en ligne est réservé au prestataire). */
export const MANUAL_PAYMENT_METHODS = [
  'CASH',
  'BANK_TRANSFER',
  'INTERAC',
  'CHECK',
  'CARD_TERMINAL',
  'OTHER',
] as const satisfies readonly PaymentMethod[];

export const PAYMENT_STATUS_LABELS = {
  PENDING: 'En attente de confirmation',
  CONFIRMED: 'Reçu',
  FAILED: 'Échoué',
  CANCELLED: 'Annulé',
} as const;
export type PaymentStatus = keyof typeof PAYMENT_STATUS_LABELS;

export const EVENT_TYPE_SUGGESTIONS = [
  'Mariage',
  'Anniversaire',
  'Baptême',
  'Fête d’entreprise',
  'Conférence ou séminaire',
  'Gala',
  'Fête de famille',
  'Autre',
] as const;
