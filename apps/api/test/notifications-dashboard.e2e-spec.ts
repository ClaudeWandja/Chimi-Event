import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { MAIL_TRANSPORT } from '../src/modules/notifications/mail-transport.js';
import {
  MAX_ATTEMPTS,
  NotificationsService,
} from '../src/modules/notifications/notifications.service.js';
import { createTestApp } from './utils/create-test-app.js';
import { FakeMailTransport } from './utils/fake-mail.js';
import {
  bookingPayload,
  createAdmin,
  createRental,
  daysFromToday,
  loginAgent,
  resetDatabase,
  submitBooking,
  type TestAgent,
} from './utils/fixtures.js';

describe('Notifications et tableau de bord', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestAgent;
  let transport: FakeMailTransport;
  let notifications: NotificationsService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    transport = app.get<FakeMailTransport>(MAIL_TRANSPORT);
    notifications = app.get(NotificationsService);
    await resetDatabase(prisma);
    await createAdmin(app);
    admin = await loginAgent(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('une panne du serveur de courriel n’empêche pas d’enregistrer la demande', async () => {
    transport.down = true;
    const chairs = await createRental(prisma, { stockQuantity: 20 });
    const { id } = await submitBooking(
      app,
      bookingPayload([{ offeringId: chairs.id, quantity: 2 }]),
    );
    expect(await prisma.bookingRequest.count({ where: { id } })).toBe(1);

    const result = await notifications.processDue();
    expect(result.failed).toBeGreaterThan(0);
    const pending = await prisma.notificationOutbox.findFirstOrThrow({
      where: { bookingRequestId: id },
    });
    expect(pending).toMatchObject({
      status: 'PENDING',
      attempts: 1,
      lastError: 'Connexion SMTP refusée',
    });
    expect(pending.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

    // Le service revient : le message part à la tentative suivante.
    transport.down = false;
    await prisma.notificationOutbox.updateMany({ data: { nextAttemptAt: new Date() } });
    await notifications.processDue();
    expect(
      await prisma.notificationOutbox.findFirstOrThrow({ where: { id: pending.id } }),
    ).toMatchObject({ status: 'SENT' });
    const mail = transport.sent.find((m) => m.to === 'camille.tremblay@example.test');
    expect(mail?.subject).toContain('reçue');
    expect(mail?.text).toContain('n’est pas encore une réservation confirmée');
    expect(mail?.html).toContain('/suivi/');
  });

  it('abandonne après plusieurs échecs et permet de relancer depuis l’administration', async () => {
    transport.down = true;
    const chairs = await createRental(prisma, { stockQuantity: 20 });
    const { id } = await submitBooking(
      app,
      bookingPayload([{ offeringId: chairs.id, quantity: 1 }], { email: 'echec@example.test' }),
    );
    const message = await prisma.notificationOutbox.findFirstOrThrow({
      where: { bookingRequestId: id },
    });
    await prisma.notificationOutbox.update({
      where: { id: message.id },
      data: { attempts: MAX_ATTEMPTS - 1 },
    });
    await notifications.processDue();
    expect(
      await prisma.notificationOutbox.findUniqueOrThrow({ where: { id: message.id } }),
    ).toMatchObject({ status: 'FAILED' });

    const failed = await admin
      .get('/api/v1/admin/notifications')
      .query({ status: 'FAILED' })
      .expect(200);
    expect(failed.body.data.some((n: { id: string }) => n.id === message.id)).toBe(true);
    transport.down = false;
    await admin.post(`/api/v1/admin/notifications/${message.id}/retry`).expect(204);
    await notifications.processDue();
    expect(
      await prisma.notificationOutbox.findUniqueOrThrow({ where: { id: message.id } }),
    ).toMatchObject({ status: 'SENT' });
  });

  it('joint le PDF du devis au courriel', async () => {
    const chairs = await createRental(prisma, { stockQuantity: 50 });
    const { id } = await submitBooking(
      app,
      bookingPayload([{ offeringId: chairs.id, quantity: 10 }], { email: 'devis@example.test' }),
    );
    const { body: quote } = await admin
      .post(`/api/v1/admin/booking-requests/${id}/quotes`)
      .expect(201);
    await admin.post(`/api/v1/admin/quotes/${quote.id}/send`).expect(200);
    await notifications.processDue();
    const mail = transport.sent.find((m) => m.subject.includes(quote.number));
    expect(mail?.attachments?.[0]).toMatchObject({
      filename: `${quote.number}.pdf`,
      contentType: 'application/pdf',
    });
    expect(mail!.attachments![0]!.content.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('le tableau de bord répond aux questions du quotidien', async () => {
    const chairs = await createRental(prisma, {
      name: 'Chaise du tableau de bord',
      stockQuantity: 10,
    });
    const soon = await submitBooking(
      app,
      bookingPayload([{ offeringId: chairs.id, quantity: 8 }], {
        startDate: daysFromToday(3),
        email: 'bientot@example.test',
      }),
    );
    const other = await submitBooking(
      app,
      bookingPayload([{ offeringId: chairs.id, quantity: 8 }], {
        startDate: daysFromToday(3),
        email: 'autre@example.test',
      }),
    );
    await admin
      .post(`/api/v1/admin/booking-requests/${soon.id}/status`)
      .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
      .expect(200);

    const { body } = await admin.get('/api/v1/admin/dashboard').expect(200);
    const todo = Object.fromEntries(body.todo.map((t: { kind: string }) => [t.kind, t]));
    expect(todo['NEW_REQUESTS'].count).toBeGreaterThan(0);
    expect(todo['NEW_REQUESTS'].items[0]).toMatchObject({
      customerPhone: '514 555-1234',
      customerPhoneHref: 'tel:+15145551234',
    });
    expect(todo['EVENTS_SOON_UNCONFIRMED'].items.map((i: { id: string }) => i.id)).toContain(
      other.id,
    );
    expect(
      todo['AVAILABILITY_CONFLICTS'].items.some(
        (c: { bookingRequestId?: string }) => c.bookingRequestId === other.id,
      ),
    ).toBe(true);
    expect(body.upcomingEvents.map((e: { id: string }) => e.id)).toContain(soon.id);
    expect(body.activity).toMatchObject({
      confirmedThisMonth: expect.any(Number),
      openRequests: expect.any(Number),
    });
  });

  it('les statistiques ont une période et des libellés lisibles', async () => {
    const { body } = await admin.get('/api/v1/admin/statistics').query({ months: 6 }).expect(200);
    expect(body.period.label).toMatch(/^de \S+ \d{4} à \S+ \d{4}$/);
    expect(body.monthly).toHaveLength(6);
    expect(body.monthly[5]).toMatchObject({
      month: daysFromToday(0).slice(0, 7),
      label: expect.stringMatching(/\d{4}$/),
    });
    expect(body.monthly[5].requestsReceived).toBeGreaterThan(0);
    expect(body.topOfferings.length).toBeGreaterThan(0);
  });
});
