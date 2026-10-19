import { vi } from 'vitest';

type Handler = (
  body: unknown,
  url: URL,
) => { status?: number; body?: unknown } | Promise<{ status?: number; body?: unknown }>;

/**
 * API simulée pour les tests : associe « MÉTHODE /chemin » à une réponse.
 * Toute requête non prévue échoue bruyamment (aucun appel réseau réel).
 */
export function mockApi(routes: Record<string, Handler | { status?: number; body?: unknown }>) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    const route = routes[`${method} ${path}`] ?? routes[`${method} ${path}${url.search}`];
    if (!route)
      throw new Error(`Appel API non prévu dans le test : ${method} ${path}${url.search}`);
    const result = typeof route === 'function' ? await route(body, url) : route;
    const status = result.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => result.body,
    } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, calls };
}

export const settingsFixture = {
  businessName: 'Chimi Events',
  phone: '514 555-0100',
  email: 'bonjour@chimi-events.test',
  website: null,
  addressLines: null,
  currency: 'CAD',
  timezone: 'America/Toronto',
  taxes: [],
  demoMode: false,
};

export function offeringFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'off-chaise',
    type: 'RENTAL',
    name: 'Chaise Chiavari dorée',
    slug: 'chaise-chiavari-doree',
    shortDescription: 'La chaise de réception classique.',
    description: 'Chaise Chiavari dorée en résine.',
    category: { name: 'Mobilier', slug: 'mobilier' },
    priceAmount: 850,
    pricingUnit: 'PER_ITEM_PER_DAY',
    minQuantity: 1,
    maxQuantityPerRequest: 120,
    bookingConditions: null,
    leadTimeDays: 0,
    isFeatured: true,
    photos: [],
    ...overrides,
  };
}

export function page<T>(data: T[]) {
  return { data, meta: { page: 1, pageSize: 12, total: data.length, pageCount: 1 } };
}
