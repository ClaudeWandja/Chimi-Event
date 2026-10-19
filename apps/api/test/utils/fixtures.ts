import type { INestApplication } from '@nestjs/common';
import { addDays, todayInTimeZone } from '@chimi/shared';
import request from 'supertest';
import type { Offering } from '../../src/generated/prisma/client.js';
import { AdminsService } from '../../src/modules/admins/admins.service.js';
import { SessionService } from '../../src/modules/auth/session.service.js';
import type { CreateBookingRequestDto } from '../../src/modules/booking-requests/booking-requests.dto.js';
import { BookingRequestsService } from '../../src/modules/booking-requests/booking-requests.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

/** Tables métier vidées entre les fichiers de test (les taxes de référence sont conservées). */
const TABLES = [
  'AuditLog',
  'AdminSession',
  'NotificationOutbox',
  'Payment',
  'InvoiceLine',
  'Invoice',
  'QuoteLine',
  'Quote',
  'DocumentCounter',
  'ContactLog',
  'StatusChange',
  'BookingItem',
  'BookingRequest',
  'Customer',
  'AvailabilityBlock',
  'OfferingPhoto',
  'Offering',
  'Category',
  'Admin',
  'BusinessSettings',
];

export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${TABLES.map((table) => `"${table}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  await prisma.taxRate.deleteMany({ where: { code: { notIn: ['TPS', 'TVQ'] } } });
  await prisma.taxRate.update({
    where: { code: 'TPS' },
    data: { label: 'TPS', ratePerMillion: 50_000, isActive: true, registrationNumber: null },
  });
  await prisma.taxRate.update({
    where: { code: 'TVQ' },
    data: { label: 'TVQ', ratePerMillion: 99_750, isActive: true, registrationNumber: null },
  });
}

/** Date relative à aujourd'hui dans le fuseau de l'entreprise. */
export function daysFromToday(days: number): string {
  return addDays(todayInTimeZone('America/Toronto'), days);
}

export type TestAgent = ReturnType<typeof request.agent>;

export const ADMIN_PASSWORD = 'phrase de passe de test 2026';

export async function createAdmin(
  app: INestApplication,
  email = 'gerante@example.test',
  name = 'Gérante Test',
): Promise<string> {
  const admin = await app
    .get(AdminsService)
    .create({ email, name, password: ADMIN_PASSWORD }, { adminId: null });
  return admin.id;
}

/** Client HTTP qui conserve le cookie de session (comme un navigateur). */
export async function loginAgent(
  app: INestApplication,
  email = 'gerante@example.test',
): Promise<TestAgent> {
  const agent = request.agent(app.getHttpServer());
  await agent.post('/api/v1/auth/login').send({ email, password: ADMIN_PASSWORD }).expect(200);
  return agent;
}

/**
 * Session ouverte directement par le service (sans passer par le formulaire de connexion,
 * limité à 5 tentatives par minute). Le parcours de connexion HTTP est testé à part.
 */
export async function sessionAgent(
  app: INestApplication,
  email = 'gerante@example.test',
): Promise<TestAgent> {
  const admin = await app.get(PrismaService).admin.findUniqueOrThrow({ where: { email } });
  const { token } = await app
    .get(SessionService)
    .create(admin.id, { ipAddress: null, userAgent: 'jest' });
  return request.agent(app.getHttpServer()).set('Cookie', `chimi_session=${token}`);
}

export async function createRental(
  prisma: PrismaService,
  overrides: Partial<Offering> = {},
): Promise<Offering> {
  const name = overrides.name ?? `Chaise ${Math.random().toString(36).slice(2, 8)}`;
  return prisma.offering.create({
    data: {
      type: 'RENTAL',
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      shortDescription: 'Chaise pliante blanche',
      description: 'Chaise pliante en résine blanche.',
      priceAmount: 350,
      pricingUnit: 'PER_ITEM_PER_DAY',
      stockQuantity: 10,
      ...overrides,
    } as never,
  });
}

export async function createService(
  prisma: PrismaService,
  overrides: Partial<Offering> = {},
): Promise<Offering> {
  const name = overrides.name ?? `Décoration ${Math.random().toString(36).slice(2, 8)}`;
  return prisma.offering.create({
    data: {
      type: 'SERVICE',
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      shortDescription: 'Décoration florale sur mesure',
      description: 'Décoration florale réalisée sur place.',
      priceAmount: 65_000,
      pricingUnit: 'PER_EVENT',
      dailyCapacity: 1,
      setupDays: 0,
      teardownDays: 0,
      ...overrides,
    } as never,
  });
}

export function bookingPayload(
  items: Array<{ offeringId: string; quantity: number }>,
  overrides: { email?: string; startDate?: string; endDate?: string; phone?: string } = {},
) {
  const startDate = overrides.startDate ?? daysFromToday(30);
  return {
    customer: {
      fullName: 'Camille Tremblay',
      email: overrides.email ?? 'camille.tremblay@example.test',
      phone: overrides.phone ?? '514 555-1234',
    },
    event: {
      type: 'Mariage',
      startDate,
      endDate: overrides.endDate ?? startDate,
      venueName: 'Salle Les Érables',
      venueAddress: '123, rue Principale',
      venueCity: 'Montréal',
      guestCount: 120,
    },
    items,
    message: 'Nous aimerions des housses blanches.',
    consent: true,
  };
}

/**
 * Crée une demande comme le ferait le formulaire public, en appelant directement le service.
 * (Les envois HTTP sont limités à 10 par heure et par adresse IP : les tests qui ont besoin
 * de nombreuses demandes les préparent ainsi ; le parcours HTTP est testé à part.)
 */
export async function submitBooking(
  app: INestApplication,
  payload: ReturnType<typeof bookingPayload>,
): Promise<{ id: string; reference: string; trackingToken: string }> {
  const result = await app
    .get(BookingRequestsService)
    .createPublic(payload as unknown as CreateBookingRequestDto, {
      ipAddress: null,
      userAgent: null,
    });
  const created = await app.get(PrismaService).bookingRequest.findUniqueOrThrow({
    where: { reference: result.reference },
  });
  return { id: created.id, reference: result.reference, trackingToken: result.trackingToken };
}
