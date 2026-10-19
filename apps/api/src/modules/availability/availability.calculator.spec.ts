import { toDayNumber } from '@chimi/shared';
import {
  type Allocation,
  type CapacityProfile,
  dailyCommitment,
  describeIssue,
  evaluateDemand,
  toPublicAvailability,
} from './availability.calculator.js';

const TODAY = '2026-05-01';

const chairs: CapacityProfile = {
  offeringId: 'chairs',
  name: 'Chaise pliante',
  kind: 'RENTAL',
  capacity: 100,
  bufferBeforeDays: 0,
  bufferAfterDays: 0,
  leadTimeDays: 0,
  bookable: true,
};

const decoration: CapacityProfile = {
  offeringId: 'deco',
  name: 'Décoration florale',
  kind: 'SERVICE',
  capacity: 2,
  bufferBeforeDays: 1,
  bufferAfterDays: 1,
  leadTimeDays: 14,
  bookable: true,
};

const alloc = (
  startDate: string,
  endDate: string,
  quantity: number,
  requestId = 'r',
): Allocation => ({
  requestId,
  startDate,
  endDate,
  quantity,
});

describe('evaluateDemand — matériel', () => {
  it('accepte une demande quand le stock suffit', () => {
    const result = evaluateDemand(
      chairs,
      { startDate: '2026-06-13', endDate: '2026-06-13', quantity: 60 },
      [alloc('2026-06-13', '2026-06-13', 40)],
      [],
      TODAY,
    );
    expect(result).toMatchObject({
      peakCommitted: 40,
      available: 60,
      sufficient: true,
      issues: [],
    });
  });

  it('refuse une demande qui dépasse le stock restant', () => {
    const result = evaluateDemand(
      chairs,
      { startDate: '2026-06-13', endDate: '2026-06-13', quantity: 61 },
      [alloc('2026-06-13', '2026-06-13', 40)],
      [],
      TODAY,
    );
    expect(result.sufficient).toBe(false);
    expect(result.issues).toEqual([
      { code: 'INSUFFICIENT', available: 60, requested: 61, peakDate: '2026-06-13' },
    ]);
  });

  it('prend le pire jour et non la somme de la période', () => {
    // Deux locations successives de 70 chaises : jamais plus de 70 sorties le même jour.
    const result = evaluateDemand(
      chairs,
      { startDate: '2026-06-12', endDate: '2026-06-15', quantity: 30 },
      [alloc('2026-06-12', '2026-06-13', 70, 'a'), alloc('2026-06-14', '2026-06-15', 70, 'b')],
      [],
      TODAY,
    );
    expect(result).toMatchObject({ peakCommitted: 70, available: 30, sufficient: true });
  });

  it('additionne les réservations qui se chevauchent', () => {
    const result = evaluateDemand(
      chairs,
      { startDate: '2026-06-13', endDate: '2026-06-13', quantity: 1 },
      [alloc('2026-06-12', '2026-06-13', 50, 'a'), alloc('2026-06-13', '2026-06-14', 50, 'b')],
      [],
      TODAY,
    );
    expect(result).toMatchObject({ peakCommitted: 100, available: 0, sufficient: false });
  });

  it('tient compte des jours de retour et de nettoyage', () => {
    const withTurnaround = { ...chairs, bufferBeforeDays: 1, bufferAfterDays: 1 };
    // Location le 13 → chaises occupées du 12 au 14 ; une demande le 15 occupe du 14 au 16.
    const result = evaluateDemand(
      withTurnaround,
      { startDate: '2026-06-15', endDate: '2026-06-15', quantity: 1 },
      [alloc('2026-06-13', '2026-06-13', 100)],
      [],
      TODAY,
    );
    expect(result.sufficient).toBe(false);
    // Sans marge, les mêmes dates ne se gênent pas.
    expect(
      evaluateDemand(
        chairs,
        { startDate: '2026-06-15', endDate: '2026-06-15', quantity: 1 },
        [alloc('2026-06-13', '2026-06-13', 100)],
        [],
        TODAY,
      ).sufficient,
    ).toBe(true);
  });

  it('refuse un article en entretien ou désactivé', () => {
    const result = evaluateDemand(
      { ...chairs, bookable: false },
      { startDate: '2026-06-13', endDate: '2026-06-13', quantity: 1 },
      [],
      [],
      TODAY,
    );
    expect(result.issues).toContainEqual({ code: 'NOT_BOOKABLE' });
  });

  it('applique les fermetures de l’entreprise et celles propres à l’article', () => {
    const blocks = [
      { offeringId: null, startDate: '2026-07-01', endDate: '2026-07-05', reason: 'Vacances' },
      {
        offeringId: 'autre',
        startDate: '2026-06-13',
        endDate: '2026-06-13',
        reason: 'Autre article',
      },
    ];
    expect(
      evaluateDemand(
        chairs,
        { startDate: '2026-07-03', endDate: '2026-07-03', quantity: 1 },
        [],
        blocks,
        TODAY,
      ).issues[0],
    ).toMatchObject({ code: 'BLOCKED', reason: 'Vacances' });
    expect(
      evaluateDemand(
        chairs,
        { startDate: '2026-06-13', endDate: '2026-06-13', quantity: 1 },
        [],
        blocks,
        TODAY,
      ).sufficient,
    ).toBe(true);
  });
});

describe('evaluateDemand — prestations', () => {
  it('compte un événement par réservation, quelle que soit la quantité', () => {
    const result = evaluateDemand(
      decoration,
      { startDate: '2026-06-20', endDate: '2026-06-20', quantity: 12 },
      [alloc('2026-06-20', '2026-06-20', 30)],
      [],
      TODAY,
    );
    expect(result).toMatchObject({ capacity: 2, peakCommitted: 1, required: 1, sufficient: true });
  });

  it('bloque quand la capacité journalière est atteinte, marges d’installation comprises', () => {
    // Deux décorations le 19 : l'équipe est occupée du 18 au 20 (installation et démontage).
    const result = evaluateDemand(
      decoration,
      { startDate: '2026-06-21', endDate: '2026-06-21', quantity: 1 },
      [alloc('2026-06-19', '2026-06-19', 1, 'a'), alloc('2026-06-19', '2026-06-19', 1, 'b')],
      [],
      TODAY,
    );
    expect(result.sufficient).toBe(false);
    expect(result.issues[0]).toMatchObject({ code: 'INSUFFICIENT', peakDate: '2026-06-20' });
  });

  it('exige le délai minimal de commande', () => {
    const result = evaluateDemand(
      decoration,
      { startDate: '2026-05-10', endDate: '2026-05-10', quantity: 1 },
      [],
      [],
      TODAY,
    );
    expect(result.issues).toEqual([{ code: 'LEAD_TIME', leadTimeDays: 14 }]);
  });
});

describe('affichage', () => {
  it('ne révèle jamais le stock exact au client', () => {
    const base = { startDate: '2026-06-13', endDate: '2026-06-13' };
    expect(
      toPublicAvailability(evaluateDemand(chairs, { ...base, quantity: 10 }, [], [], TODAY)),
    ).toBe('AVAILABLE');
    expect(
      toPublicAvailability(evaluateDemand(chairs, { ...base, quantity: 90 }, [], [], TODAY)),
    ).toBe('LIMITED');
    expect(
      toPublicAvailability(evaluateDemand(chairs, { ...base, quantity: 101 }, [], [], TODAY)),
    ).toBe('TO_CONFIRM');
    expect(
      toPublicAvailability(
        evaluateDemand({ ...chairs, bookable: false }, { ...base, quantity: 1 }, [], [], TODAY),
      ),
    ).toBe('UNAVAILABLE');
  });

  it('explique les problèmes en français simple', () => {
    expect(
      describeIssue('Chaise pliante', {
        code: 'INSUFFICIENT',
        available: 3,
        requested: 10,
        peakDate: '2026-06-13',
      }),
    ).toBe(
      '« Chaise pliante » : il ne reste que 3 disponibles autour du 13 juin 2026, alors que 10 sont demandés.',
    );
  });

  it('calcule l’engagement jour par jour pour le calendrier', () => {
    const perDay = dailyCommitment(chairs, [alloc('2026-06-12', '2026-06-13', 20)], {
      start: toDayNumber('2026-06-11'),
      end: toDayNumber('2026-06-13'),
    });
    expect([...perDay.values()]).toEqual([0, 20, 20]);
  });
});
