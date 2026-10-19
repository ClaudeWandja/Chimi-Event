import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app/routes';
import { renderRoutes } from '../test/render';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('page d’accueil (phase 1)', () => {
  it('indique la vérification en cours puis le bon fonctionnement du serveur', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status: 'ok', database: 'ok' }),
      }),
    );
    renderRoutes(routes);
    expect(screen.getByText('Vérification en cours…')).toBeInTheDocument();
    expect(await screen.findByText(/serveur et la base de données répondent/)).toBeInTheDocument();
  });

  it('explique le problème et propose de réessayer si le serveur est injoignable', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: 'ok' }) });
    vi.stubGlobal('fetch', fetchMock);
    renderRoutes(routes);

    expect(await screen.findByText(/Vérifiez votre connexion internet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText(/serveur et la base de données répondent/)).toBeInTheDocument();
  });

  it('affiche une page claire pour une adresse inconnue', async () => {
    vi.stubGlobal('fetch', vi.fn());
    renderRoutes(routes, '/adresse-inconnue');
    expect(await screen.findByRole('heading', { name: 'Page introuvable' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Revenir à l’accueil' })).toHaveAttribute('href', '/');
  });

  it('propose un lien d’évitement vers le contenu pour la navigation au clavier', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
    renderRoutes(routes);
    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toHaveAttribute(
      'href',
      '#contenu',
    );
  });
});
