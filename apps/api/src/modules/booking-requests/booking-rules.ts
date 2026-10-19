import { randomInt } from 'node:crypto';
import {
  BOOKING_STATUS_INFO,
  type BookingStatus,
  canTransition,
  formatDateLong,
  STATUSES_REQUIRING_REASON,
} from '@chimi/shared';

export interface TransitionContext {
  from: BookingStatus;
  to: BookingStatus;
  today: string;
  eventStartDate: string;
  eventEndDate: string;
  note?: string | null;
  phoneConfirmed?: boolean;
}

export interface RuleViolation {
  code: string;
  message: string;
}

/**
 * Règles métier d'un changement de statut, vérifiées côté serveur.
 * Renvoie null si le changement est autorisé, sinon une explication claire.
 */
export function checkTransition(ctx: TransitionContext): RuleViolation | null {
  const fromLabel = BOOKING_STATUS_INFO[ctx.from].label;
  const toLabel = BOOKING_STATUS_INFO[ctx.to].label;

  if (ctx.from === ctx.to) {
    return { code: 'SAME_STATUS', message: `La demande est déjà au statut « ${toLabel} ».` };
  }
  if (BOOKING_STATUS_INFO[ctx.from].isFinal) {
    return {
      code: 'FINAL_STATUS',
      message: `Une demande « ${fromLabel} » est clôturée et ne peut plus changer de statut.`,
    };
  }
  if (!canTransition(ctx.from, ctx.to)) {
    return {
      code: 'TRANSITION_NOT_ALLOWED',
      message: `Une demande « ${fromLabel} » ne peut pas passer directement à « ${toLabel} ».`,
    };
  }
  if (STATUSES_REQUIRING_REASON.includes(ctx.to) && !ctx.note?.trim()) {
    return {
      code: 'REASON_REQUIRED',
      message: `Indiquez la raison (« ${toLabel} ») : elle sera conservée dans l’historique.`,
    };
  }
  if (ctx.to === 'CONFIRMED') {
    if (ctx.phoneConfirmed !== true) {
      return {
        code: 'PHONE_CONFIRMATION_REQUIRED',
        message:
          'Avant de confirmer, appelez le client pour vérifier les détails, puis cochez « J’ai confirmé les détails par téléphone ».',
      };
    }
    if (ctx.eventEndDate < ctx.today) {
      return {
        code: 'EVENT_IN_PAST',
        message: 'Cet événement est déjà passé : il ne peut plus être confirmé.',
      };
    }
  }
  if (ctx.to === 'COMPLETED' && ctx.today < ctx.eventEndDate) {
    return {
      code: 'EVENT_NOT_FINISHED',
      message: `L’événement n’est pas encore terminé (fin prévue le ${formatDateLong(ctx.eventEndDate)}).`,
    };
  }
  return null;
}

/** Caractères sans ambiguïté à l'oral ou à l'écrit (ni 0/O, ni 1/I/L). */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** Référence lisible au téléphone, ex. CHM-7KQ2-9XHD (non devinable mais non secrète). */
export function generateReference(): string {
  const block = () =>
    Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `CHM-${block()}-${block()}`;
}

export const REFERENCE_PATTERN = /^CHM-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/;

/** Prochaine étape expliquée au client sur sa page de suivi. */
export const CUSTOMER_NEXT_STEP: Record<BookingStatus, string> = {
  PENDING_REVIEW:
    'Votre demande a bien été reçue. Notre équipe va l’examiner et vous appellera pour confirmer les détails.',
  TO_CONTACT: 'Votre demande a été examinée. Nous allons vous appeler prochainement.',
  AWAITING_CUSTOMER:
    'Nous attendons votre réponse pour finaliser votre demande. N’hésitez pas à nous contacter.',
  CONFIRMED:
    'Votre réservation est confirmée. Nous vous recontacterons pour l’organisation pratique.',
  REFUSED: 'Nous ne pouvons malheureusement pas donner suite à cette demande.',
  CANCELLED: 'Cette demande a été annulée.',
  COMPLETED: 'Votre événement a eu lieu. Merci de votre confiance !',
};
