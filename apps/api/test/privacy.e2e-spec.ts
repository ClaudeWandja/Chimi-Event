import type { INestApplication } from '@nestjs/common';
import { addDays, todayInTimeZone } from '@chimi/shared';
import request from 'supertest';
import { toDbDate } from '../src/common/dates.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './utils/create-test-app.js';
import {
  bookingPayload,
  createAdmin,
  createRental,
  daysFromToday,
  resetDatabase,
  sessionAgent,
  submitBooking,
  type TestAgent,
} from './utils/fixtures.js';

describe('Protection des renseignements personnels (Loi 25)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestAgent;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await resetDatabase(prisma);
    await prisma.businessSettings.create({ data: { dataRetentionMonths: 24 } });
    await createAdmin(app);
    admin = await sessionAgent(app);
  });

  afterAll(async () => {
    await app.close();
  });

  /** Demande passée créée directement (le formulaire public refuse les dates passées). */
  async function pastRequest(
    customerId: string,
    daysAgo: number,
    status: 'COMPLETED' | 'REFUSED' = 'COMPLETED',
  ) {
    const date = addDays(todayInTimeZone('America/Toronto'), -daysAgo);
    const chairs = await createRental(prisma);
    return prisma.bookingRequest.create({
      data: {
        reference: `CHM-${Math.random().toString(36).slice(2, 6).toUpperCase()}-OLD${daysAgo % 10}`,
        trackingTokenHash: Math.random().toString(36).repeat(4),
        customerId,
        status,
        eventType: 'Mariage',
        eventStartDate: toDbDate(date),
        eventEndDate: toDbDate(date),
        venueName: 'Salle privée',
        venueAddress: '12, rue Secrète',
        venueCity: 'Montréal',
        customerMessage: 'Allergie aux arachides du marié',
        internalNotes: 'Client difficile',
        estimatedTotal: 1_000,
        currency: 'CAD',
        consentAt: new Date(),
        items: {
          create: {
            offeringId: chairs.id,
            quantity: 10,
            pricingUnitSnapshot: 'PER_ITEM',
            nameSnapshot: chairs.name,
            typeSnapshot: 'RENTAL',
            startDate: toDbDate(date),
            endDate: toDbDate(date),
            notes: 'Livrer chez M. Untel',
          },
        },
        statusChanges: { create: { toStatus: status, note: 'Payé en liquide' } },
        contactLogs: {
          create: { channel: 'PHONE', outcome: 'REACHED', note: 'A donné son adresse personnelle' },
        },
        notifications: {
          create: {
            type: 'BOOKING_RECEIVED',
            recipient: 'ancien@example.test',
            subject: 'Demande reçue',
            textBody: 'Bonjour Ancien Client',
            htmlBody: '<p>Bonjour</p>',
            status: 'SENT',
          },
        },
      },
    });
  }

  it('anonymise les demandes clôturées au-delà de la durée de conservation, en gardant les factures', async () => {
    const old = await prisma.customer.create({
      data: {
        fullName: 'Ancien Client',
        email: 'ancien@example.test',
        emailNormalized: 'ancien@example.test',
        phone: '514 555-0001',
        phoneNormalized: '+15145550001',
        internalNotes: 'VIP',
      },
    });
    const expired = await pastRequest(old.id, 800);
    const recent = await pastRequest(old.id, 100);

    // Facture émise liée à la demande expirée : elle doit rester intacte (obligation fiscale).
    const invoice = await prisma.invoice.create({
      data: {
        bookingRequestId: expired.id,
        currency: 'CAD',
        taxLines: [],
        subtotal: 1_000,
        discountTotal: 0,
        taxTotal: 0,
        total: 1_000,
        customerSnapshot: { fullName: 'Ancien Client', email: 'ancien@example.test' },
        lines: {
          create: { description: 'Chaises', quantity: 1, unitPrice: 1_000, lineTotal: 1_000 },
        },
      },
    });
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: 'ISSUED', number: 'FAC-2024-0001', issueDate: toDbDate('2024-08-01') },
    });

    const preview = await admin.get('/api/v1/admin/privacy').expect(200);
    expect(preview.body).toMatchObject({ retentionMonths: 24, eligibleRequests: 1 });

    const result = await admin.post('/api/v1/admin/privacy/anonymize').expect(200);
    expect(result.body).toMatchObject({ anonymizedRequests: 1, anonymizedCustomers: 0 });

    const scrubbed = await prisma.bookingRequest.findUniqueOrThrow({
      where: { id: expired.id },
      include: { items: true, contactLogs: true, statusChanges: true, notifications: true },
    });
    expect(scrubbed).toMatchObject({
      venueName: null,
      venueAddress: null,
      customerMessage: null,
      internalNotes: null,
      venueCity: 'Montréal',
    });
    expect(scrubbed.anonymizedAt).not.toBeNull();
    expect(scrubbed.items[0]?.notes).toBeNull();
    expect(scrubbed.contactLogs[0]?.note).toBeNull();
    expect(scrubbed.statusChanges.every((c) => c.note === null)).toBe(true);
    expect(scrubbed.notifications).toHaveLength(0);

    // La demande récente et le client (qui a encore une demande non anonymisée) sont conservés.
    expect(
      (await prisma.bookingRequest.findUniqueOrThrow({ where: { id: recent.id } })).customerMessage,
    ).not.toBeNull();
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: old.id } })).fullName).toBe(
      'Ancien Client',
    );

    const keptInvoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(keptInvoice.customerSnapshot).toEqual({
      fullName: 'Ancien Client',
      email: 'ancien@example.test',
    });
    expect(await prisma.auditLog.count({ where: { action: 'privacy.anonymize_expired' } })).toBe(1);
  });

  it('anonymise le client quand toutes ses demandes le sont', async () => {
    const customer = await prisma.customer.create({
      data: {
        fullName: 'Client Parti',
        email: 'parti@example.test',
        emailNormalized: 'parti@example.test',
        phone: '514 555-0002',
        phoneNormalized: '+15145550002',
      },
    });
    await pastRequest(customer.id, 900, 'REFUSED');
    await admin.post('/api/v1/admin/privacy/anonymize').expect(200);
    expect(await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).toMatchObject({
      fullName: 'Client anonymisé',
      email: null,
      emailNormalized: null,
      phone: null,
      phoneNormalized: null,
    });
  });

  it('efface un client sur demande, sauf s’il a une demande en cours', async () => {
    const chairs = await createRental(prisma, { stockQuantity: 50 });
    const { id } = await submitBooking(
      app,
      bookingPayload([{ offeringId: chairs.id, quantity: 2 }], {
        email: 'droit@example.test',
        startDate: daysFromToday(20),
      }),
    );
    const { customerId, reference } = await prisma.bookingRequest.findUniqueOrThrow({
      where: { id },
    });

    const refused = await admin.post(`/api/v1/admin/customers/${customerId}/anonymize`).expect(409);
    expect(refused.body.error.code).toBe('CUSTOMER_HAS_ACTIVE_REQUESTS');

    await admin
      .post(`/api/v1/admin/booking-requests/${id}/status`)
      .send({ toStatus: 'CANCELLED', version: 0, note: 'Le client a renoncé' })
      .expect(200);
    await admin.post(`/api/v1/admin/customers/${customerId}/anonymize`).expect(200);

    const customer = await admin.get(`/api/v1/admin/customers/${customerId}`).expect(200);
    expect(customer.body).toMatchObject({ fullName: 'Client anonymisé', email: null, phone: null });
    // Le suivi par référence + e-mail ne fonctionne plus : l'adresse a été effacée.
    await request(app.getHttpServer())
      .post('/api/v1/tracking/lookup')
      .send({ reference, email: 'droit@example.test' })
      .expect(404);
    expect(await prisma.notificationOutbox.count({ where: { bookingRequestId: id } })).toBe(0);
  });
});
