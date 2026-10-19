import { beforeEach, describe, expect, it } from 'vitest';
import { type SelectedItem, selectionStore } from './selection';

const chair: SelectedItem = {
  offeringId: 'chaise',
  slug: 'chaise',
  name: 'Chaise',
  type: 'RENTAL',
  quantity: 10,
  priceAmount: 350,
  pricingUnit: 'PER_ITEM_PER_DAY',
  minQuantity: 2,
  maxQuantityPerRequest: 50,
  photoUrl: null,
};

beforeEach(() => {
  window.localStorage.clear();
  selectionStore.reload();
});

describe('Ma demande (sélection)', () => {
  it('ajoute une prestation et cumule les quantités si elle est déjà choisie', () => {
    selectionStore.add(chair);
    selectionStore.add({ ...chair, quantity: 5 });
    expect(selectionStore.get().items).toHaveLength(1);
    expect(selectionStore.get().items[0]?.quantity).toBe(15);
  });

  it('respecte les quantités minimale et maximale', () => {
    selectionStore.add({ ...chair, quantity: 1 });
    expect(selectionStore.get().items[0]?.quantity).toBe(2);
    selectionStore.setQuantity('chaise', 999);
    expect(selectionStore.get().items[0]?.quantity).toBe(50);
    selectionStore.setQuantity('chaise', 0);
    expect(selectionStore.get().items[0]?.quantity).toBe(2);
  });

  it('retire une prestation et vide la sélection', () => {
    selectionStore.add(chair);
    selectionStore.add({ ...chair, offeringId: 'table', slug: 'table', name: 'Table' });
    selectionStore.remove('chaise');
    expect(selectionStore.get().items.map((i) => i.offeringId)).toEqual(['table']);
    selectionStore.clear();
    expect(selectionStore.get()).toEqual({ items: [], startDate: '', endDate: '' });
  });

  it('survit à un rechargement de la page', () => {
    selectionStore.add(chair);
    selectionStore.setDates('2026-06-12', '2026-06-13');
    selectionStore.reload();
    expect(selectionStore.get()).toMatchObject({
      startDate: '2026-06-12',
      endDate: '2026-06-13',
      items: [{ offeringId: 'chaise' }],
    });
  });

  it('ignore un contenu de stockage illisible ou altéré', () => {
    window.localStorage.setItem('chimi.ma-demande.v1', '{pas du json');
    selectionStore.reload();
    expect(selectionStore.get().items).toEqual([]);
    window.localStorage.setItem(
      'chimi.ma-demande.v1',
      JSON.stringify({ items: [{ offeringId: 'x', quantity: -5 }], startDate: '', endDate: '' }),
    );
    selectionStore.reload();
    expect(selectionStore.get().items).toEqual([]);
  });
});
