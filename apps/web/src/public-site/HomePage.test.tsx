import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app/routes';
import { mockApi, offeringFixture, page, settingsFixture } from '../test/mock-api';
import { renderRoutes } from '../test/render';

afterEach(() => vi.unstubAllGlobals());

describe('page d’accueil', () => {
  it('présente le principe et les prestations mises en avant', async () => {
    mockApi({
      'GET /settings/public': { body: settingsFixture },
      'GET /catalog/offerings': { body: page([offeringFixture()]) },
      'GET /catalog/categories': {
        body: [{ name: 'Mobilier', slug: 'mobilier', description: 'Chaises et tables' }],
      },
    });
    renderRoutes(routes);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('sans compte à créer');
    expect(screen.getByRole('heading', { name: 'Comment ça marche ?' })).toBeInTheDocument();
    expect(
      screen.getByText(/ne devient une réservation qu’après confirmation par téléphone/),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Chaise Chiavari dorée' })).toHaveAttribute(
      'href',
      '/catalogue/chaise-chiavari-doree',
    );
    expect(await screen.findByRole('link', { name: /Mobilier/ })).toHaveAttribute(
      'href',
      '/catalogue?categorie=mobilier',
    );
  });

  it('signale clairement le mode démonstration', async () => {
    mockApi({
      'GET /settings/public': { body: { ...settingsFixture, demoMode: true } },
      'GET /catalog/offerings': { body: page([]) },
      'GET /catalog/categories': { body: [] },
    });
    renderRoutes(routes);
    expect(await screen.findByText(/Site de démonstration/)).toBeInTheDocument();
    expect(await screen.findByText(/catalogue est en cours de préparation/)).toBeInTheDocument();
  });

  it('affiche une page claire pour une adresse inconnue', async () => {
    mockApi({ 'GET /settings/public': { body: settingsFixture } });
    renderRoutes(routes, '/adresse-inconnue');
    expect(await screen.findByRole('heading', { name: 'Page introuvable' })).toBeInTheDocument();
  });

  it('propose un lien d’évitement vers le contenu pour la navigation au clavier', () => {
    mockApi({
      'GET /settings/public': { body: settingsFixture },
      'GET /catalog/offerings': { body: page([]) },
      'GET /catalog/categories': { body: [] },
    });
    renderRoutes(routes);
    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toHaveAttribute(
      'href',
      '#contenu',
    );
  });
});
