import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../app/routes';
import { mockApi, settingsFixture } from '../test/mock-api';
import { renderRoutes } from '../test/render';
import { centsToInput, parseMoney } from './ui/money';

afterEach(() => vi.unstubAllGlobals());

const admin = { id: 'adm1', email: 'gerante@example.test', name: 'Gérante', role: 'OWNER' };

const emptyDashboard = {
  today: '2026-10-19',
  demoMode: false,
  currency: 'CAD',
  todo: [
    { kind: 'NEW_REQUESTS', title: 'Nouvelles demandes à examiner', hint: '', count: 0, items: [] },
    { kind: 'FAILED_EMAILS', title: 'Courriels non envoyés', hint: '', count: 0, items: [] },
  ],
  upcomingEvents: [],
  activity: {
    requestsThisMonth: 0,
    confirmedThisMonth: 0,
    revenueThisMonth: 0,
    outstandingAmount: 0,
    openRequests: 0,
  },
};

const signedIn = {
  'GET /settings/public': { body: settingsFixture },
  'GET /auth/me': { body: { admin } },
  'GET /admin/dashboard': { body: emptyDashboard },
};

function requestDetail(overrides: Record<string, unknown> = {}) {
  return {
    id: 'req1',
    reference: 'CHM-7KQ2-9XHD',
    status: 'TO_CONTACT',
    statusLabel: 'À contacter',
    statusDescription: '',
    version: 3,
    allowedTransitions: ['AWAITING_CUSTOMER', 'CONFIRMED', 'REFUSED', 'CANCELLED'],
    customer: {
      id: 'cus1',
      fullName: 'Camille Tremblay',
      email: 'camille@example.test',
      phone: '514 555-1234',
      phoneNormalized: '+15145551234',
      phoneDisplay: '514 555-1234',
      organization: null,
      internalNotes: null,
      possibleDuplicates: [],
    },
    event: {
      type: 'Mariage',
      startDate: '2026-11-28',
      endDate: '2026-11-28',
      days: 1,
      venueName: null,
      venueAddress: null,
      venueCity: 'Laval',
      guestCount: 80,
      isPast: false,
    },
    customerMessage: null,
    internalNotes: null,
    estimatedTotal: 42_500,
    currency: 'CAD',
    items: [
      {
        id: 'it1',
        offering: {
          id: 'off1',
          name: 'Chaise Chiavari dorée',
          type: 'RENTAL',
          isActive: true,
          slug: 'chaise',
        },
        name: 'Chaise Chiavari dorée',
        type: 'RENTAL',
        quantity: 50,
        unitPrice: 850,
        pricingUnit: 'PER_ITEM_PER_DAY',
        startDate: '2026-11-28',
        endDate: '2026-11-28',
        notes: null,
        availability: { sufficient: true, available: 120, capacity: 120, messages: [] },
      },
    ],
    canBeConfirmed: true,
    history: [
      {
        id: 'h1',
        fromStatus: null,
        toStatus: 'PENDING_REVIEW',
        toLabel: 'En attente de validation',
        note: null,
        phoneConfirmed: false,
        customerNotified: false,
        adminName: null,
        createdAt: '2026-10-19T12:00:00.000Z',
      },
    ],
    contacts: [],
    quotes: [],
    invoices: [],
    notifications: [],
    submittedAt: '2026-10-19T12:00:00.000Z',
    consentAt: '2026-10-19T12:00:00.000Z',
    statusChangedAt: '2026-10-19T12:00:00.000Z',
    ...overrides,
  };
}

describe('connexion à l’administration', () => {
  it('redirige vers la connexion en conservant la page demandée', async () => {
    mockApi({
      'GET /settings/public': { body: settingsFixture },
      'GET /auth/me': {
        status: 401,
        body: { error: { code: 'UNAUTHENTICATED', message: 'Veuillez vous connecter.' } },
      },
    });
    const { router } = renderRoutes(routes, '/admin/demandes');
    expect(
      await screen.findByRole('heading', { name: 'Connexion à l’administration' }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe('?suite=%2Fadmin%2Fdemandes');
  });

  it('explique un échec puis ouvre le tableau de bord', async () => {
    let attempts = 0;
    let loggedIn = false;
    mockApi({
      'GET /settings/public': { body: settingsFixture },
      'GET /auth/me': () =>
        loggedIn
          ? { body: { admin } }
          : {
              status: 401,
              body: { error: { code: 'UNAUTHENTICATED', message: 'Veuillez vous connecter.' } },
            },
      'POST /auth/login': () => {
        attempts += 1;
        if (attempts === 1)
          return {
            status: 401,
            body: {
              error: {
                code: 'INVALID_CREDENTIALS',
                message: 'Adresse e-mail ou mot de passe incorrect.',
              },
            },
          };
        loggedIn = true;
        return { body: { admin } };
      },
      'GET /admin/dashboard': { body: emptyDashboard },
    });
    renderRoutes(routes, '/admin/connexion');
    await userEvent.type(await screen.findByLabelText('Adresse e-mail'), 'gerante@example.test');
    await userEvent.type(screen.getByLabelText('Mot de passe'), 'mauvais');
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(
      await screen.findByText('Adresse e-mail ou mot de passe incorrect.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Mot de passe')).toHaveValue('');

    await userEvent.type(screen.getByLabelText('Mot de passe'), 'phrase de passe correcte');
    await userEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('heading', { name: 'Bonjour !' })).toBeInTheDocument();
    expect(screen.getByText(/Rien d’urgent/)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Menu de l’administration' })).toHaveTextContent(
      'AccueilDemandesRéservationsServicesMatérielClientsDevis et facturesStatistiquesParamètres',
    );
  });
});

describe('tableau de bord', () => {
  it('liste les actions du jour avec les boutons Appeler et Voir la demande', async () => {
    mockApi({
      ...signedIn,
      'GET /admin/dashboard': {
        body: {
          ...emptyDashboard,
          todo: [
            {
              kind: 'NEW_REQUESTS',
              title: 'Nouvelles demandes à examiner',
              hint: 'Vérifiez les disponibilités puis appelez le client.',
              count: 1,
              items: [
                {
                  id: 'req1',
                  reference: 'CHM-7KQ2-9XHD',
                  status: 'PENDING_REVIEW',
                  statusLabel: '',
                  customerName: 'Camille Tremblay',
                  customerPhone: '514 555-1234',
                  customerPhoneHref: 'tel:+15145551234',
                  eventType: 'Mariage',
                  eventStartDate: '2026-11-28',
                  eventEndDate: '2026-11-28',
                  venueCity: 'Laval',
                  submittedAt: '',
                  statusChangedAt: '',
                },
              ],
            },
          ],
        },
      },
    });
    renderRoutes(routes, '/admin');
    expect(await screen.findByText('Nouvelles demandes à examiner')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Appeler Camille Tremblay au 514 555-1234' }),
    ).toHaveAttribute('href', 'tel:+15145551234');
    expect(
      screen.getByRole('link', { name: 'Voir la demande de Camille Tremblay' }),
    ).toHaveAttribute('href', '/admin/demandes/req1');
  });
});

describe('traitement d’une demande', () => {
  it('exige la confirmation téléphonique, envoie la version lue et affiche le succès', async () => {
    const { calls } = mockApi({
      ...signedIn,
      'GET /admin/booking-requests/req1': { body: requestDetail() },
      'POST /admin/booking-requests/req1/status': (body) => ({
        body: requestDetail({
          status: 'CONFIRMED',
          version: 4,
          allowedTransitions: ['AWAITING_CUSTOMER', 'CANCELLED', 'COMPLETED'],
          ...(body as object),
        }),
      }),
    });
    renderRoutes(routes, '/admin/demandes/req1');
    expect(await screen.findByRole('heading', { name: /Camille Tremblay/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Appeler le client · 514 555-1234' })).toHaveAttribute(
      'href',
      'tel:+15145551234',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Confirmer la réservation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirmer la réservation' });
    const confirm = within(dialog).getByRole('button', { name: 'Confirmer la réservation' });
    expect(confirm).toBeDisabled();
    await userEvent.click(
      within(dialog).getByRole('checkbox', { name: /J’ai confirmé les détails par téléphone/ }),
    );
    await userEvent.type(within(dialog).getByRole('textbox'), 'Livraison la veille');
    await userEvent.click(confirm);

    expect(await screen.findByText('Statut mis à jour : Confirmée.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      toStatus: 'CONFIRMED',
      version: 3,
      note: 'Livraison la veille',
      phoneConfirmed: true,
      notifyCustomer: true,
    });
  });

  it('affiche le refus du serveur quand le stock ne suffit plus', async () => {
    mockApi({
      ...signedIn,
      'GET /admin/booking-requests/req1': { body: requestDetail() },
      'POST /admin/booking-requests/req1/status': {
        status: 409,
        body: {
          error: {
            code: 'AVAILABILITY_CONFLICT',
            message: 'Impossible de confirmer cette réservation : il ne reste que 10 chaises.',
          },
        },
      },
    });
    renderRoutes(routes, '/admin/demandes/req1');
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmer la réservation' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /J’ai confirmé/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmer la réservation' }));
    expect(await within(dialog).findByText(/il ne reste que 10 chaises/)).toBeInTheDocument();
  });

  it('exige un motif pour refuser la demande', async () => {
    const { calls } = mockApi({
      ...signedIn,
      'GET /admin/booking-requests/req1': { body: requestDetail() },
    });
    renderRoutes(routes, '/admin/demandes/req1');
    await userEvent.click(await screen.findByRole('button', { name: 'Refuser la demande' }));
    const dialog = await screen.findByRole('dialog', { name: 'Refuser la demande' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Refuser la demande' }));
    expect(await within(dialog).findByText(/Indiquez le motif/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('signale clairement un manque de disponibilité', async () => {
    mockApi({
      ...signedIn,
      'GET /admin/booking-requests/req1': {
        body: requestDetail({
          canBeConfirmed: false,
          items: [
            {
              ...requestDetail().items[0],
              availability: {
                sufficient: false,
                available: 10,
                capacity: 120,
                messages: [
                  '« Chaise Chiavari dorée » : il ne reste que 10 disponibles autour du 28 novembre 2026, alors que 50 sont demandés.',
                ],
              },
            },
          ],
        }),
      },
    });
    renderRoutes(routes, '/admin/demandes/req1');
    expect(await screen.findByText('Disponibilités insuffisantes')).toBeInTheDocument();
    expect(screen.getByText('Insuffisant')).toBeInTheDocument();
    expect(
      screen.getByText(/il ne reste que 10 disponibles autour du 28 novembre 2026/),
    ).toBeInTheDocument();
  });
});

describe('catalogue', () => {
  it('guide la saisie d’un article et envoie le prix en cents', async () => {
    const { calls } = mockApi({
      ...signedIn,
      'GET /admin/categories': { body: [] },
      'POST /admin/offerings': (body) => ({
        status: 201,
        body: { id: 'off9', ...(body as object), name: 'Nappe ivoire' },
      }),
      'GET /admin/offering/off9': { status: 404, body: {} },
    });
    renderRoutes(routes, '/admin/catalogue/nouveau?type=RENTAL');
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter l’article' }));
    expect(await screen.findByText('Indiquez le nom (2 caractères minimum).')).toBeInTheDocument();
    expect(screen.getByText('Indiquez la quantité totale que vous possédez.')).toBeInTheDocument();
    expect(
      screen.getByText('Indiquez un prix (ex. 12,50) ou choisissez « sur devis ».'),
    ).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Nom'), 'Nappe ivoire');
    await userEvent.type(screen.getByLabelText('Description courte'), 'Nappe ronde en polyester.');
    await userEvent.type(
      screen.getByLabelText('Description complète'),
      'Nappe ronde lavée et repassée.',
    );
    await userEvent.type(screen.getByLabelText(/^Prix/), '12,50');
    await userEvent.type(screen.getByLabelText('Quantité totale possédée'), '60');
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter l’article' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      type: 'RENTAL',
      name: 'Nappe ivoire',
      priceAmount: 1250,
      pricingUnit: 'PER_ITEM_PER_DAY',
      stockQuantity: 60,
      isActive: true,
    });
  });
});

const taxLines = [
  { code: 'TPS', label: 'TPS', ratePerMillion: 50_000, registrationNumber: null, amount: 0 },
  { code: 'TVQ', label: 'TVQ', ratePerMillion: 99_750, registrationNumber: null, amount: 0 },
];

describe('devis', () => {
  it('recalcule l’aperçu TPS + TVQ et bloque l’envoi tant que le brouillon n’est pas enregistré', async () => {
    mockApi({
      ...signedIn,
      'GET /admin/quotes/q1': {
        body: {
          id: 'q1',
          number: 'DEV-2026-0001',
          status: 'DRAFT',
          statusLabel: 'Brouillon',
          isExpired: false,
          isEditable: true,
          bookingRequest: { id: 'req1', reference: 'CHM-7KQ2-9XHD', status: 'CONFIRMED' },
          customer: { id: 'cus1', fullName: 'Camille Tremblay', email: 'camille@example.test' },
          validUntil: '2026-11-18',
          currency: 'CAD',
          lines: [
            {
              id: 'l1',
              description: 'Chaise Chiavari dorée',
              quantity: 100,
              unitPrice: 850,
              lineTotal: 85_000,
            },
          ],
          discountType: 'NONE',
          discountValue: 0,
          subtotal: 85_000,
          discountTotal: 0,
          taxLines,
          taxTotal: 0,
          total: 85_000,
          terms: null,
          notes: null,
          warnings: [],
          sentAt: null,
          respondedAt: null,
          createdAt: '2026-10-19T12:00:00.000Z',
        },
      },
    });
    renderRoutes(routes, '/admin/devis/q1');
    // 850 $ : TPS 42,50 $, TVQ 84,79 $, total 977,29 $
    expect(await screen.findByText(/977,29/)).toBeInTheDocument();
    expect(screen.getByText(/84,79/)).toBeInTheDocument();
    const send = screen.getByRole('button', { name: 'Envoyer au client par courriel' });
    expect(send).toBeEnabled();

    await userEvent.clear(screen.getByLabelText('Quantité de la ligne 1'));
    await userEvent.type(screen.getByLabelText('Quantité de la ligne 1'), '10');
    // 85 $ : TPS 4,25 $, TVQ 8,48 $, total 97,73 $
    expect(await screen.findByText(/97,73/)).toBeInTheDocument();
    expect(send).toBeDisabled();
    expect(
      screen.getByText('Enregistrez vos modifications avant d’envoyer le devis.'),
    ).toBeInTheDocument();
  });
});

describe('factures et paiements', () => {
  const issued = {
    id: 'inv1',
    number: 'FAC-2026-0001',
    kind: 'INVOICE',
    kindLabel: 'Facture',
    status: 'ISSUED',
    statusLabel: 'Émise — en attente de paiement',
    isEditable: false,
    isOverdue: false,
    bookingRequest: { id: 'req1', reference: 'CHM-7KQ2-9XHD' },
    customer: { id: 'cus1', fullName: 'Camille Tremblay' },
    quote: null,
    correctsInvoice: null,
    creditNote: null,
    issueDate: '2026-10-19',
    dueDate: '2026-11-18',
    currency: 'CAD',
    lines: [{ id: 'l1', description: 'Chaise', quantity: 10, unitPrice: 1000, lineTotal: 10_000 }],
    discountType: 'NONE',
    discountValue: 0,
    subtotal: 10_000,
    discountTotal: 0,
    taxLines: [
      { ...taxLines[0], amount: 500 },
      { ...taxLines[1], amount: 998 },
    ],
    taxTotal: 1_498,
    total: 11_498,
    amountPaid: 0,
    balance: 11_498,
    payments: [],
    notes: null,
    cancellationNote: null,
    warnings: [],
    createdAt: '2026-10-19T12:00:00.000Z',
  };

  it('enregistre un paiement reçu, en cents, sans aucune donnée de carte', async () => {
    const { calls } = mockApi({
      ...signedIn,
      'GET /admin/invoices/inv1': { body: issued },
      'GET /admin/payments/provider': {
        body: { enabled: false, name: null, message: 'Le paiement en ligne n’est pas activé.' },
      },
      'POST /admin/invoices/inv1/payments': {
        status: 201,
        body: { ...issued, status: 'PARTIALLY_PAID', amountPaid: 5_000, balance: 6_498 },
      },
    });
    renderRoutes(routes, '/admin/factures/inv1');
    expect(await screen.findByText('Facture FAC-2026-0001')).toBeInTheDocument();
    const amount = screen.getByLabelText('Montant reçu');
    expect(amount).toHaveValue('114,98');
    await userEvent.clear(amount);
    await userEvent.type(amount, '50');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer le paiement' }));
    expect(await screen.findByText('Paiement enregistré.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      amount: 5_000,
      method: 'INTERAC',
    });
    expect(
      screen.getByText('Aucun numéro de carte bancaire n’est demandé ni conservé.'),
    ).toBeInTheDocument();
  });

  it('n’annule une facture émise que par un avoir, avec un motif', async () => {
    mockApi({
      ...signedIn,
      'GET /admin/invoices/inv1': { body: issued },
      'GET /admin/payments/provider': { body: { enabled: false, name: null, message: '' } },
    });
    renderRoutes(routes, '/admin/factures/inv1');
    expect(
      await screen.findByText(/Pour la corriger, annulez-la par un avoir/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Enregistrer le brouillon' }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler par un avoir' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Émettre l’avoir' })).toBeDisabled();
  });
});

describe('saisie des montants', () => {
  it('convertit les dollars en cents, avec virgule ou point', () => {
    expect(parseMoney('12,50')).toBe(1250);
    expect(parseMoney('12.5')).toBe(1250);
    expect(parseMoney(' 1 200 $')).toBe(120_000);
    expect(parseMoney('12,345')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(centsToInput(98)).toBe('0,98');
    expect(centsToInput(null)).toBe('');
  });
});
