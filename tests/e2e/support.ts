import { addDays, todayInTimeZone } from '@chimi/shared';
import type { APIRequestContext } from '@playwright/test';

/** Mêmes valeurs que apps/api/prisma/seed/e2e.ts. */
export const E2E = {
  adminEmail: 'e2e@chimi-events.test',
  adminPassword: process.env['E2E_ADMIN_PASSWORD'] || 'phrase de passe e2e 2026',
  chairSlug: 'chaise-de-test-chiavari',
  chairName: 'Chaise de test Chiavari',
  chairStock: 10,
  chairBooked: 8,
  conflictInDays: 45,
};

export const inDays = (days: number) => addDays(todayInTimeZone('America/Toronto'), days);

let counter = 0;

/** Identité unique par test (les tests restent indépendants les uns des autres). */
export function uniqueCustomer(label: string) {
  counter += 1;
  const id = `${Date.now().toString(36)}${counter}`;
  return {
    fullName: `${label} ${id}`,
    email: `${label.toLowerCase().replace(/\W+/g, '')}-${id}@example.test`,
  };
}

/** Demande envoyée directement à l'API publique (comme le formulaire du site). */
export async function createRequest(
  request: APIRequestContext,
  options: { fullName: string; email: string; quantity: number; date: string },
): Promise<{ reference: string; trackingToken: string }> {
  const catalog = await request.get(`/api/v1/catalog/offerings/${E2E.chairSlug}`);
  const chair = (await catalog.json()) as { id: string };
  const response = await request.post('/api/v1/booking-requests', {
    data: {
      customer: { fullName: options.fullName, email: options.email, phone: '514 555-0123' },
      event: {
        type: 'Mariage',
        startDate: options.date,
        endDate: options.date,
        venueCity: 'Laval',
      },
      items: [{ offeringId: chair.id, quantity: options.quantity }],
      consent: true,
    },
  });
  if (response.status() !== 201)
    throw new Error(`Création de la demande impossible : ${await response.text()}`);
  return (await response.json()) as { reference: string; trackingToken: string };
}
