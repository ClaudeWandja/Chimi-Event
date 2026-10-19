import { BOOKING_STATUSES } from '@chimi/shared';
import { checkTransition, generateReference, REFERENCE_PATTERN } from './booking-rules.js';

const base = {
  today: '2026-05-01',
  eventStartDate: '2026-06-13',
  eventEndDate: '2026-06-13',
};

describe('checkTransition', () => {
  it('autorise le parcours nominal', () => {
    expect(checkTransition({ ...base, from: 'PENDING_REVIEW', to: 'TO_CONTACT' })).toBeNull();
    expect(checkTransition({ ...base, from: 'TO_CONTACT', to: 'AWAITING_CUSTOMER' })).toBeNull();
    expect(
      checkTransition({
        ...base,
        from: 'AWAITING_CUSTOMER',
        to: 'CONFIRMED',
        phoneConfirmed: true,
      }),
    ).toBeNull();
  });

  it('exige la confirmation téléphonique avant de confirmer', () => {
    expect(checkTransition({ ...base, from: 'TO_CONTACT', to: 'CONFIRMED' })?.code).toBe(
      'PHONE_CONFIRMATION_REQUIRED',
    );
    expect(
      checkTransition({ ...base, from: 'TO_CONTACT', to: 'CONFIRMED', phoneConfirmed: false })
        ?.code,
    ).toBe('PHONE_CONFIRMATION_REQUIRED');
  });

  it('exige un motif pour refuser ou annuler', () => {
    expect(checkTransition({ ...base, from: 'PENDING_REVIEW', to: 'REFUSED' })?.code).toBe(
      'REASON_REQUIRED',
    );
    expect(
      checkTransition({ ...base, from: 'CONFIRMED', to: 'CANCELLED', note: '   ' })?.code,
    ).toBe('REASON_REQUIRED');
    expect(
      checkTransition({ ...base, from: 'PENDING_REVIEW', to: 'REFUSED', note: 'Date complète' }),
    ).toBeNull();
  });

  it('refuse toute sortie d’un statut final', () => {
    for (const from of ['REFUSED', 'CANCELLED', 'COMPLETED'] as const) {
      for (const to of BOOKING_STATUSES.filter((s) => s !== from)) {
        expect(checkTransition({ ...base, from, to, note: 'x', phoneConfirmed: true })?.code).toBe(
          'FINAL_STATUS',
        );
      }
    }
  });

  it('refuse les raccourcis non prévus', () => {
    const violation = checkTransition({ ...base, from: 'PENDING_REVIEW', to: 'COMPLETED' });
    expect(violation?.code).toBe('TRANSITION_NOT_ALLOWED');
    expect(violation?.message).toBe(
      'Une demande « En attente de validation » ne peut pas passer directement à « Terminée ».',
    );
  });

  it('refuse de confirmer un événement passé', () => {
    expect(
      checkTransition({
        ...base,
        today: '2026-06-14',
        from: 'TO_CONTACT',
        to: 'CONFIRMED',
        phoneConfirmed: true,
      })?.code,
    ).toBe('EVENT_IN_PAST');
  });

  it('ne marque « Terminée » qu’à partir du dernier jour de l’événement', () => {
    expect(checkTransition({ ...base, from: 'CONFIRMED', to: 'COMPLETED' })?.code).toBe(
      'EVENT_NOT_FINISHED',
    );
    expect(
      checkTransition({ ...base, today: '2026-06-13', from: 'CONFIRMED', to: 'COMPLETED' }),
    ).toBeNull();
  });

  it('signale un statut inchangé', () => {
    expect(checkTransition({ ...base, from: 'TO_CONTACT', to: 'TO_CONTACT' })?.code).toBe(
      'SAME_STATUS',
    );
  });
});

describe('generateReference', () => {
  it('produit des références lisibles et sans caractères ambigus', () => {
    const references = new Set(Array.from({ length: 500 }, generateReference));
    for (const reference of references) expect(reference).toMatch(REFERENCE_PATTERN);
    // 31^8 combinaisons : aucune collision attendue sur 500 tirages.
    expect(references.size).toBe(500);
  });
});
