import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/routes';
import { selectionStore } from '../../lib/selection';
import { mockApi, offeringFixture, page, settingsFixture } from '../../test/mock-api';
import { renderRoutes } from '../../test/render';

beforeEach(() => {
  window.localStorage.clear();
  selectionStore.reload();
});
afterEach(() => vi.unstubAllGlobals());

const base = {
  'GET /settings/public': { body: settingsFixture },
  'GET /catalog/categories': { body: [{ name: 'Mobilier', slug: 'mobilier', description: null }] },
};

describe('catalogue', () => {
  it('affiche un chargement, puis les prestations avec leur prix', async () => {
    mockApi({
      ...base,
      'GET /catalog/offerings': {
        body: page([
          offeringFixture(),
          offeringFixture({
            id: 'deco',
            slug: 'deco',
            name: 'Décoration florale',
            type: 'SERVICE',
            priceAmount: null,
            pricingUnit: 'ON_QUOTE',
          }),
        ]),
      },
    });
    renderRoutes(routes, '/catalogue');
    expect(screen.getByRole('status', { name: 'Chargement du catalogue…' })).toBeInTheDocument();
    const cards = await screen.findAllByRole('article');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByText('8,50 $ par article et par jour')).toBeInTheDocument();
    expect(within(cards[1]!).getByText('Sur devis')).toBeInTheDocument();
    expect(screen.getByText('2 prestations au catalogue')).toBeInTheDocument();
  });

  it('filtre par type et par recherche via l’adresse de la page', async () => {
    const { calls } = mockApi({
      ...base,
      'GET /catalog/offerings': (_body, url) => ({
        body: page(url.searchParams.get('q') === 'lustre' ? [] : [offeringFixture()]),
      }),
    });
    const { router } = renderRoutes(routes, '/catalogue');
    await screen.findAllByRole('article');

    await userEvent.click(screen.getByRole('button', { name: 'Prestations sur place' }));
    expect(router.state.location.search).toBe('?type=SERVICE');
    expect(screen.getByRole('button', { name: 'Prestations sur place' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Rechercher dans le catalogue' }),
      'lustre',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
    expect(
      await screen.findByText('Aucune prestation ne correspond à votre recherche'),
    ).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/catalog/offerings')).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Voir tout le catalogue' }));
    expect(router.state.location.search).toBe('');
    expect(await screen.findAllByRole('article')).toHaveLength(1);
  });

  it('explique une panne et permet de réessayer', async () => {
    let attempts = 0;
    mockApi({
      ...base,
      'GET /catalog/offerings': () => {
        attempts += 1;
        return attempts === 1
          ? {
              status: 503,
              body: {
                error: {
                  code: 'DATABASE_UNAVAILABLE',
                  message: 'Le service est momentanément indisponible.',
                },
              },
            }
          : { body: page([offeringFixture()]) };
      },
    });
    renderRoutes(routes, '/catalogue');
    expect(
      await screen.findByText('Le service est momentanément indisponible.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findAllByRole('article')).toHaveLength(1);
  });
});

describe('fiche d’une prestation', () => {
  it('ajoute la quantité choisie à « Ma demande »', async () => {
    mockApi({
      ...base,
      'GET /catalog/offerings/chaise-chiavari-doree': {
        body: offeringFixture({ minQuantity: 10 }),
      },
    });
    renderRoutes(routes, '/catalogue/chaise-chiavari-doree');
    expect(
      await screen.findByRole('heading', { name: 'Chaise Chiavari dorée' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Quantité minimale : 10')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Quantité' })).toHaveValue(10);

    await userEvent.click(
      screen.getByRole('button', { name: 'Augmenter la quantité de Chaise Chiavari dorée' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter à ma demande' }));
    expect(await screen.findByText('Ajouté à votre demande')).toBeInTheDocument();
    expect(selectionStore.get().items).toEqual([
      expect.objectContaining({ offeringId: 'off-chaise', quantity: 11 }),
    ]);
    expect(
      screen.getByRole('link', { name: 'Ma demande, 1 prestation choisie' }),
    ).toBeInTheDocument();
  });

  it('indique clairement qu’une prestation n’existe plus', async () => {
    mockApi({
      ...base,
      'GET /catalog/offerings/ancienne': {
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'Cette prestation est introuvable.' } },
      },
    });
    renderRoutes(routes, '/catalogue/ancienne');
    expect(await screen.findByText('Cette prestation n’est plus proposée')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir le catalogue' })).toHaveAttribute(
      'href',
      '/catalogue',
    );
  });
});
