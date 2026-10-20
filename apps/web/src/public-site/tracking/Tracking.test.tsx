import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/routes';
import { mockApi, settingsFixture } from '../../test/mock-api';
import { renderRoutes } from '../../test/render';

afterEach(() => vi.unstubAllGlobals());

const tracking = {
  reference: 'CHM-7KQ2-9XHD',
  status: 'TO_CONTACT',
  statusLabel: 'À contacter',
  statusDescription: 'Demande examinée.',
  nextStep: 'Votre demande a été examinée. Nous allons vous appeler prochainement.',
  submittedAt: '2026-05-01T14:00:00.000Z',
  statusChangedAt: '2026-05-02T14:00:00.000Z',
  event: { type: 'Mariage', startDate: '2026-06-13', endDate: '2026-06-13', city: 'Montréal' },
  items: [{ name: 'Chaise Chiavari dorée', quantity: 40 }],
  history: [
    {
      status: 'PENDING_REVIEW',
      label: 'En attente de validation',
      date: '2026-05-01T14:00:00.000Z',
    },
    { status: 'TO_CONTACT', label: 'À contacter', date: '2026-05-02T14:00:00.000Z' },
  ],
  contact: { customerFirstName: 'Camille', maskedEmail: 'c***@example.test' },
  business: { name: 'Chimi Events', phone: '514 555-0100', email: null },
};

const base = { 'GET /settings/public': { body: settingsFixture } };

describe('suivi de demande', () => {
  it('affiche le statut et l’historique via le lien personnel', async () => {
    mockApi({ ...base, 'GET /tracking/jeton-valide': { body: tracking } });
    renderRoutes(routes, '/suivi/jeton-valide');
    expect(await screen.findByText('CHM-7KQ2-9XHD')).toBeInTheDocument();
    expect(screen.getAllByText('À contacter').length).toBeGreaterThan(0);
    expect(screen.getByText(tracking.nextStep)).toBeInTheDocument();
    expect(screen.getByText('Chaise Chiavari dorée × 40')).toBeInTheDocument();
    expect(screen.getByText('En attente de validation')).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: '514 555-0100' }),
    ).toHaveAttribute('href', 'tel:+15145550100');
  });

  it('explique qu’un lien est invalide et propose la recherche par référence', async () => {
    mockApi({
      ...base,
      'GET /tracking/jeton-invalide': {
        status: 404,
        body: { error: { code: 'TRACKING_NOT_FOUND', message: 'Aucune demande.' } },
      },
    });
    renderRoutes(routes, '/suivi/jeton-invalide');
    expect(await screen.findByText('Ce lien de suivi n’est pas valide')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rechercher ma demande' })).toHaveAttribute(
      'href',
      '/suivi',
    );
  });

  it('retrouve une demande par référence et adresse e-mail', async () => {
    const { calls } = mockApi({ ...base, 'POST /tracking/lookup': { body: tracking } });
    renderRoutes(routes, '/suivi?reference=chm-7kq2-9xhd');
    expect(screen.getByLabelText('Référence de la demande')).toHaveValue('chm-7kq2-9xhd');
    await userEvent.type(screen.getByLabelText('Adresse e-mail'), 'camille@example.test');
    await userEvent.click(screen.getByRole('button', { name: 'Afficher ma demande' }));
    expect(await screen.findByText(tracking.nextStep)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/tracking/lookup')?.body).toEqual({
      reference: 'CHM-7KQ2-9XHD',
      email: 'camille@example.test',
    });
  });

  it('indique quand aucune demande ne correspond', async () => {
    mockApi({
      ...base,
      'POST /tracking/lookup': {
        status: 404,
        body: {
          error: {
            code: 'TRACKING_NOT_FOUND',
            message: 'Aucune demande ne correspond à ces informations.',
          },
        },
      },
    });
    renderRoutes(routes, '/suivi');
    await userEvent.type(screen.getByLabelText('Référence de la demande'), 'CHM-2222-2222');
    await userEvent.type(screen.getByLabelText('Adresse e-mail'), 'x@example.test');
    await userEvent.click(screen.getByRole('button', { name: 'Afficher ma demande' }));
    expect(
      await screen.findByText('Aucune demande ne correspond à ces informations.'),
    ).toBeInTheDocument();
  });

  it('vérifie le format de la référence avant d’interroger le serveur', async () => {
    const { calls } = mockApi(base);
    renderRoutes(routes, '/suivi');
    await userEvent.type(screen.getByLabelText('Référence de la demande'), '1234');
    await userEvent.type(screen.getByLabelText('Adresse e-mail'), 'x@example.test');
    await userEvent.click(screen.getByRole('button', { name: 'Afficher ma demande' }));
    expect(await screen.findByText(/La référence ressemble à CHM-7KQ2-9XHD/)).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/tracking/lookup')).toBe(false);
  });
});
