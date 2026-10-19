import { addDays } from '@chimi/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/routes';
import { todayIso } from '../../lib/format';
import { type SelectedItem, selectionStore } from '../../lib/selection';
import { mockApi, settingsFixture } from '../../test/mock-api';
import { renderRoutes } from '../../test/render';

const DATE = addDays(todayIso(), 30);

const chairs: SelectedItem = {
  offeringId: 'off-chaise',
  slug: 'chaise-chiavari-doree',
  name: 'Chaise Chiavari dorée',
  type: 'RENTAL',
  quantity: 40,
  priceAmount: 850,
  pricingUnit: 'PER_ITEM_PER_DAY',
  minQuantity: 1,
  maxQuantityPerRequest: null,
  photoUrl: null,
};
const deco: SelectedItem = {
  ...chairs,
  offeringId: 'off-deco',
  slug: 'deco',
  name: 'Décoration à thème',
  type: 'SERVICE',
  quantity: 1,
  priceAmount: null,
  pricingUnit: 'ON_QUOTE',
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  selectionStore.reload();
});
afterEach(() => vi.unstubAllGlobals());

const base = { 'GET /settings/public': { body: settingsFixture } };

describe('Ma demande', () => {
  it('guide vers le catalogue quand la demande est vide', async () => {
    mockApi(base);
    renderRoutes(routes, '/ma-demande');
    expect(await screen.findByText('Votre demande est vide')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Parcourir le catalogue' })).toHaveAttribute(
      'href',
      '/catalogue',
    );
  });

  it('estime le montant, signale les prestations sur devis et les disponibilités', async () => {
    selectionStore.add(chairs);
    selectionStore.add(deco);
    mockApi({
      ...base,
      'POST /availability/check': {
        body: {
          notice: 'Disponibilité indicative.',
          items: [
            {
              offeringId: 'off-chaise',
              status: 'LIMITED',
              label: 'Disponibilité limitée à ces dates',
            },
            { offeringId: 'off-deco', status: 'AVAILABLE', label: 'Disponible à ces dates' },
          ],
        },
      },
    });
    renderRoutes(routes, '/ma-demande');
    // 40 × 8,50 $ = 340 $ ; la décoration sur devis n'est pas comptée.
    expect(screen.getByText(/340,00/)).toBeInTheDocument();
    expect(screen.getByText(/sur devis : elles ne sont pas comprises/)).toBeInTheDocument();
    // Sans dates, impossible de continuer.
    expect(screen.getByText('Indiquez vos dates pour continuer.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continuer' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    fireEvent.change(screen.getByLabelText('Date de début'), { target: { value: DATE } });
    expect(await screen.findByText('Disponibilité limitée à ces dates')).toBeInTheDocument();
    expect(screen.getByText('Disponible à ces dates')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continuer' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  it('permet d’annuler le retrait d’une prestation', async () => {
    selectionStore.add(chairs);
    mockApi(base);
    renderRoutes(routes, '/ma-demande');
    await userEvent.click(
      screen.getByRole('button', { name: 'Retirer Chaise Chiavari dorée de ma demande' }),
    );
    expect(screen.getByText(/a été retiré de votre demande/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(selectionStore.get().items).toHaveLength(1);
  });
});

async function fillEventStep() {
  await userEvent.type(screen.getByLabelText('Type d’événement'), 'Mariage');
  await userEvent.type(screen.getByLabelText('Ville'), 'Montréal');
  await userEvent.click(screen.getByRole('button', { name: 'Étape suivante' }));
  await screen.findByRole('heading', { name: 'Vos coordonnées' });
}

async function fillContactStep() {
  await userEvent.type(screen.getByLabelText('Nom complet'), 'Camille Tremblay');
  await userEvent.type(screen.getByLabelText('Adresse e-mail'), 'camille@example.test');
  await userEvent.type(screen.getByLabelText('Téléphone'), '514 555-1234');
  await userEvent.click(screen.getByRole('button', { name: 'Étape suivante' }));
  await screen.findByRole('heading', { name: 'Vérification et envoi' });
}

describe('envoi de la demande', () => {
  beforeEach(() => {
    selectionStore.add(chairs);
    selectionStore.setDates(DATE, DATE);
  });

  it('bloque chaque étape tant qu’elle est incomplète, et place le curseur sur le premier champ', async () => {
    mockApi(base);
    renderRoutes(routes, '/ma-demande/envoyer');
    await userEvent.click(screen.getByRole('button', { name: 'Étape suivante' }));
    expect(await screen.findByText('Indiquez le type d’événement.')).toBeInTheDocument();
    expect(screen.getByText('Indiquez la ville de l’événement.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Type d’événement')).toHaveFocus());
    expect(screen.getByLabelText('Type d’événement')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('heading', { name: 'Votre événement' })).toBeInTheDocument();
  });

  it('envoie la demande sans compte, vide la sélection et affiche la référence', async () => {
    const { calls } = mockApi({
      ...base,
      'POST /booking-requests': {
        status: 201,
        body: {
          reference: 'CHM-7KQ2-9XHD',
          trackingToken: 'jeton-secret-de-suivi-assez-long',
          status: 'PENDING_REVIEW',
          statusLabel: 'En attente de validation',
          estimatedTotal: 34_000,
          hasItemsOnQuote: false,
          currency: 'CAD',
          nextStep: 'Notre équipe va l’examiner et vous appellera.',
        },
      },
    });
    const { router } = renderRoutes(routes, '/ma-demande/envoyer');
    await fillEventStep();
    await fillContactStep();
    expect(screen.getByText('Chaise Chiavari dorée × 40')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }));
    expect(
      await screen.findByText(/acceptez que nous utilisions vos coordonnées/),
    ).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }));

    expect(await screen.findByText('CHM-7KQ2-9XHD')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/demande-envoyee');
    expect(screen.getByText('Ce n’est pas encore une réservation confirmée.')).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Suivre ma demande' }),
    ).toHaveAttribute('href', '/suivi/jeton-secret-de-suivi-assez-long');
    expect(selectionStore.get().items).toEqual([]);

    const sent = calls.find((c) => c.method === 'POST' && c.path === '/booking-requests')!.body;
    expect(sent).toMatchObject({
      consent: true,
      customer: {
        fullName: 'Camille Tremblay',
        email: 'camille@example.test',
        phone: '514 555-1234',
      },
      event: { type: 'Mariage', startDate: DATE, endDate: DATE, venueCity: 'Montréal' },
      items: [{ offeringId: 'off-chaise', quantity: 40 }],
    });
  });

  it('ramène au bon champ quand le serveur refuse une information', async () => {
    mockApi({
      ...base,
      'POST /booking-requests': {
        status: 400,
        body: {
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Certaines informations sont manquantes ou incorrectes.',
            details: [
              {
                field: 'customer.email',
                messages: ['Ce domaine de messagerie n’accepte pas de courriels.'],
              },
            ],
          },
        },
      },
    });
    renderRoutes(routes, '/ma-demande/envoyer');
    await fillEventStep();
    await fillContactStep();
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }));
    expect(await screen.findByRole('heading', { name: 'Vos coordonnées' })).toBeInTheDocument();
    expect(
      screen.getByText('Ce domaine de messagerie n’accepte pas de courriels.'),
    ).toBeInTheDocument();
  });

  it('explique un refus métier (prestation retirée) sans perdre la saisie', async () => {
    mockApi({
      ...base,
      'POST /booking-requests': {
        status: 400,
        body: {
          error: {
            code: 'OFFERING_UNAVAILABLE',
            message: '« Chaise Chiavari dorée » n’est plus proposé. Retirez-le de votre demande.',
          },
        },
      },
    });
    renderRoutes(routes, '/ma-demande/envoyer');
    await fillEventStep();
    await fillContactStep();
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }));
    expect(await screen.findByText('Votre demande n’a pas pu être envoyée')).toBeInTheDocument();
    expect(screen.getByText(/n’est plus proposé/)).toBeInTheDocument();
    expect(selectionStore.get().items).toHaveLength(1);
  });

  it('signale une coupure réseau de façon compréhensible', async () => {
    mockApi(base);
    renderRoutes(routes, '/ma-demande/envoyer');
    await fillEventStep();
    await fillContactStep();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer ma demande' }));
    expect(await screen.findByText(/Vérifiez votre connexion internet/)).toBeInTheDocument();
  });
});
