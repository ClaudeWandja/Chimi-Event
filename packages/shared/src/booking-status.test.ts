import { describe, expect, it } from 'vitest';
import {
  BOOKING_STATUSES,
  BOOKING_STATUS_INFO,
  BOOKING_TRANSITIONS,
  canTransition,
  isBookingStatus,
} from './booking-status.js';

describe('cycle de vie des demandes', () => {
  it('autorise le parcours nominal', () => {
    expect(canTransition('PENDING_REVIEW', 'TO_CONTACT')).toBe(true);
    expect(canTransition('TO_CONTACT', 'CONFIRMED')).toBe(true);
    expect(canTransition('CONFIRMED', 'COMPLETED')).toBe(true);
  });

  it('interdit de sortir d’un statut final', () => {
    for (const status of BOOKING_STATUSES.filter((s) => BOOKING_STATUS_INFO[s].isFinal)) {
      expect(BOOKING_TRANSITIONS[status]).toHaveLength(0);
      expect(canTransition(status, 'PENDING_REVIEW')).toBe(false);
    }
  });

  it('interdit de terminer une demande non confirmée', () => {
    expect(canTransition('PENDING_REVIEW', 'COMPLETED')).toBe(false);
    expect(canTransition('AWAITING_CUSTOMER', 'COMPLETED')).toBe(false);
  });

  it('interdit de revenir à « En attente de validation »', () => {
    for (const status of BOOKING_STATUSES) {
      expect(canTransition(status, 'PENDING_REVIEW')).toBe(false);
    }
  });

  it('a un libellé pour chaque statut', () => {
    for (const status of BOOKING_STATUSES) {
      expect(BOOKING_STATUS_INFO[status].label.length).toBeGreaterThan(0);
    }
  });

  it('reconnaît les statuts valides', () => {
    expect(isBookingStatus('CONFIRMED')).toBe(true);
    expect(isBookingStatus('confirmed')).toBe(false);
    expect(isBookingStatus(42)).toBe(false);
  });
});
