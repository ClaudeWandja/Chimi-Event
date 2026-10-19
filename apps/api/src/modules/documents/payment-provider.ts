import { Injectable } from '@nestjs/common';

/**
 * Point d'extension pour un prestataire de paiement en ligne (Stripe prévu, décision D11).
 *
 * Règles imposées à toute implémentation :
 * - aucune donnée de carte ne transite par l'application (paiement sur la page du prestataire) ;
 * - un paiement n'est enregistré « Reçu » qu'à réception d'un webhook dont la signature est vérifiée ;
 * - le mode test du prestataire est utilisé en développement.
 */
export interface PaymentProvider {
  readonly name: string;
  readonly enabled: boolean;
  /** Crée une session de paiement et renvoie l'adresse de la page sécurisée du prestataire. */
  createCheckout(input: {
    invoiceId: string;
    amount: number;
    currency: string;
    customerEmail: string | null;
  }): Promise<{ url: string; reference: string }>;
  /** Vérifie la signature et interprète une notification du prestataire. */
  parseWebhook(
    rawBody: Buffer,
    signature: string | undefined,
  ): Promise<{ reference: string; invoiceId: string; amount: number; succeeded: boolean }>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

/** Implémentation par défaut : aucun paiement en ligne n'est proposé ni simulé. */
@Injectable()
export class DisabledPaymentProvider implements PaymentProvider {
  readonly name = 'aucun';
  readonly enabled = false;

  createCheckout(): Promise<never> {
    return Promise.reject(new Error('Aucun prestataire de paiement en ligne n’est configuré.'));
  }

  parseWebhook(): Promise<never> {
    return Promise.reject(new Error('Aucun prestataire de paiement en ligne n’est configuré.'));
  }
}
