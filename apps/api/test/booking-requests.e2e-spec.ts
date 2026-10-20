import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './utils/create-test-app.js';
import {
  bookingPayload,
  createAdmin,
  createRental,
  createService,
  daysFromToday,
  loginAgent,
  resetDatabase,
  submitBooking,
  type TestAgent,
} from './utils/fixtures.js';

describe('Demandes de réservation (API, base PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestAgent;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await resetDatabase(prisma);
    await prisma.businessSettings.create({ data: { notifyEmail: 'equipe@example.test' } });
    await createAdmin(app);
    admin = await loginAgent(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  describe('envoi par un client sans compte', () => {
    it('enregistre la demande « En attente de validation » avec une référence unique', async () => {
      const chairs = await createRental(prisma, { stockQuantity: 200 });
      const response = await http()
        .post('/api/v1/booking-requests')
        .send(bookingPayload([{ offeringId: chairs.id, quantity: 100 }]))
        .expect(201);

      expect(response.body).toMatchObject({
        reference: expect.stringMatching(/^CHM-[A-Z0-9]{4}-[A-Z0-9]{4}$/),
        trackingToken: expect.any(String),
        status: 'PENDING_REVIEW',
        statusLabel: 'En attente de validation',
        estimatedTotal: 35_000, // 100 × 3,50 $ × 1 jour
        currency: 'CAD',
      });

      const saved = await prisma.bookingRequest.findUniqueOrThrow({
        where: { reference: response.body.reference },
        include: { items: true, statusChanges: true, notifications: true, customer: true },
      });
      expect(saved.status).toBe('PENDING_REVIEW');
      expect(saved.confirmedAt).toBeNull();
      // Le jeton n'est jamais stocké en clair.
      expect(saved.trackingTokenHash).not.toBe(response.body.trackingToken);
      expect(saved.customer.phoneNormalized).toBe('+15145551234');
      expect(saved.items[0]).toMatchObject({ quantity: 100, unitPriceSnapshot: 350 });
      expect(saved.statusChanges).toHaveLength(1);
      // Accusé de réception au client et alerte à l'équipe, mis en file d'envoi.
      expect(saved.notifications.map((n) => [n.type, n.recipient]).sort()).toEqual([
        ['BOOKING_NEW_ADMIN', 'equipe@example.test'],
        ['BOOKING_RECEIVED', 'camille.tremblay@example.test'],
      ]);
    });

    it('rattache une nouvelle demande au même client (sans doublon)', async () => {
      const chairs = await createRental(prisma, { stockQuantity: 50 });
      await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 1 }], { email: 'Dup@Example.test' }),
      );
      await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 2 }], { email: 'dup@example.TEST' }),
      );
      expect(await prisma.customer.count({ where: { emailNormalized: 'dup@example.test' } })).toBe(
        1,
      );
    });

    it('ne rattache jamais une demande à un autre client sur la seule base du téléphone', async () => {
      const chairs = await createRental(prisma, { stockQuantity: 50 });
      const victim = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 1 }], {
          email: 'victime@example.test',
          phone: '438 555-0000',
        }),
      );
      const other = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 1 }], {
          email: 'autre@example.test',
          phone: '(438) 555-0000',
        }),
      );
      const [a, b] = await Promise.all(
        [victim.id, other.id].map((id) =>
          prisma.bookingRequest.findUniqueOrThrow({
            where: { id },
            include: { notifications: true },
          }),
        ),
      );
      expect(a!.customerId).not.toBe(b!.customerId);
      // Chaque accusé de réception part à l'adresse saisie dans le formulaire.
      expect(b!.notifications.find((n) => n.type === 'BOOKING_RECEIVED')?.recipient).toBe(
        'autre@example.test',
      );
      // L'équipe est prévenue du doublon possible.
      const detail = await admin.get(`/api/v1/admin/booking-requests/${other.id}`).expect(200);
      expect(detail.body.customer.possibleDuplicates).toEqual([
        expect.objectContaining({ id: a!.customerId, email: 'victime@example.test' }),
      ]);
    });

    it('explique chaque champ manquant ou incorrect', async () => {
      const response = await http()
        .post('/api/v1/booking-requests')
        .send({
          customer: { fullName: 'A', email: 'pas-un-email', phone: 'abc' },
          event: {},
          items: [],
          consent: false,
        })
        .expect(400);
      expect(response.body.error.code).toBe('VALIDATION_FAILED');
      const fields = response.body.error.details.map((d: { field: string }) => d.field);
      expect(fields).toEqual(
        expect.arrayContaining([
          'customer.fullName',
          'customer.email',
          'customer.phone',
          'event.startDate',
          'event.venueCity',
          'items',
          'consent',
        ]),
      );
      const consent = response.body.error.details.find(
        (d: { field: string }) => d.field === 'consent',
      );
      expect(consent.messages[0]).toContain('acceptez');
    });

    it('refuse une date passée, une prestation désactivée ou une quantité hors limites', async () => {
      const chairs = await createRental(prisma, { maxQuantityPerRequest: 20 });
      const inactive = await createRental(prisma, { isActive: false });

      const past = await http()
        .post('/api/v1/booking-requests')
        .send(
          bookingPayload([{ offeringId: chairs.id, quantity: 1 }], {
            startDate: daysFromToday(-1),
          }),
        )
        .expect(400);
      expect(past.body.error.code).toBe('DATE_IN_PAST');

      const disabled = await http()
        .post('/api/v1/booking-requests')
        .send(bookingPayload([{ offeringId: inactive.id, quantity: 1 }]))
        .expect(400);
      expect(disabled.body.error.code).toBe('OFFERING_UNAVAILABLE');

      const tooMany = await http()
        .post('/api/v1/booking-requests')
        .send(bookingPayload([{ offeringId: chairs.id, quantity: 21 }]))
        .expect(400);
      expect(tooMany.body.error).toMatchObject({
        code: 'QUANTITY_TOO_HIGH',
        message: expect.stringContaining('20'),
      });
    });

    it('limite les envois répétés depuis une même adresse (10 par heure)', async () => {
      // Application neuve : compteur de limitation remis à zéro.
      const fresh = await createTestApp();
      try {
        const chairs = await createRental(prisma, { stockQuantity: 500 });
        const statuses: number[] = [];
        for (let i = 0; i < 11; i += 1) {
          const res = await request(fresh.getHttpServer())
            .post('/api/v1/booking-requests')
            .send(
              bookingPayload([{ offeringId: chairs.id, quantity: 1 }], {
                email: `limite${i}@example.test`,
              }),
            );
          statuses.push(res.status);
        }
        expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
        expect(statuses[10]).toBe(429);
      } finally {
        await fresh.close();
      }
    });

    it('ignore les envois automatisés (champ piège rempli)', async () => {
      const chairs = await createRental(prisma);
      const before = await prisma.bookingRequest.count();
      await http()
        .post('/api/v1/booking-requests')
        .send({
          ...bookingPayload([{ offeringId: chairs.id, quantity: 1 }]),
          website: 'http://spam.example',
        })
        .expect(400);
      expect(await prisma.bookingRequest.count()).toBe(before);
    });
  });

  describe('suivi sécurisé', () => {
    it('affiche l’état de la demande via le lien secret, sans données sensibles', async () => {
      const chairs = await createRental(prisma, { stockQuantity: 100 });
      const { trackingToken, reference } = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 10 }], { email: 'suivi@example.test' }),
      );
      const response = await http().get(`/api/v1/tracking/${trackingToken}`).expect(200);
      expect(response.body).toMatchObject({
        reference,
        status: 'PENDING_REVIEW',
        event: { city: 'Montréal' },
        contact: { customerFirstName: 'Camille', maskedEmail: 's***@example.test' },
      });
      const json = JSON.stringify(response.body);
      for (const secret of [
        '514',
        '5551234',
        'suivi@example.test',
        'rue Principale',
        'housses',
        'trackingTokenHash',
      ]) {
        expect(json).not.toContain(secret);
      }
    });

    it('la référence seule ne suffit pas : il faut aussi l’adresse e-mail', async () => {
      const chairs = await createRental(prisma);
      const { reference } = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 1 }], { email: 'proprio@example.test' }),
      );
      const wrong = await http()
        .post('/api/v1/tracking/lookup')
        .send({ reference, email: 'intrus@example.test' })
        .expect(404);
      const unknown = await http()
        .post('/api/v1/tracking/lookup')
        .send({ reference: 'CHM-2222-2222', email: 'proprio@example.test' })
        .expect(404);
      // Réponse identique : impossible de savoir si la référence existe.
      expect(wrong.body).toEqual(unknown.body);
      await http()
        .post('/api/v1/tracking/lookup')
        .send({ reference: reference.toLowerCase(), email: 'PROPRIO@example.test' })
        .expect(200);
      await http().get('/api/v1/tracking/jeton-invente-mais-assez-long-pour-passer').expect(404);
    });
  });

  describe('traitement par l’administration', () => {
    it('exige une connexion pour consulter les demandes', async () => {
      await http().get('/api/v1/admin/booking-requests').expect(401);
    });

    it('liste et affiche la demande avec la disponibilité de chaque prestation', async () => {
      const chairs = await createRental(prisma, { name: 'Chaise Napoléon', stockQuantity: 80 });
      const { id, reference } = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 30 }]),
      );

      const list = await admin
        .get('/api/v1/admin/booking-requests')
        .query({ q: reference })
        .expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({
        reference,
        status: 'PENDING_REVIEW',
        customer: { fullName: 'Camille Tremblay' },
      });

      const detail = await admin.get(`/api/v1/admin/booking-requests/${id}`).expect(200);
      expect(detail.body).toMatchObject({
        reference,
        version: 0,
        allowedTransitions: [
          'TO_CONTACT',
          'AWAITING_CUSTOMER',
          'CONFIRMED',
          'REFUSED',
          'CANCELLED',
        ],
        customer: { phoneDisplay: '514 555-1234', email: 'camille.tremblay@example.test' },
        canBeConfirmed: true,
      });
      expect(detail.body.items[0].availability).toMatchObject({
        sufficient: true,
        available: 80,
        capacity: 80,
      });
    });

    it('exige l’appel téléphonique pour confirmer, puis prévient le client', async () => {
      const chairs = await createRental(prisma, { stockQuantity: 20 });
      const { id } = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 5 }]),
      );

      const refused = await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0 })
        .expect(400);
      expect(refused.body.error.code).toBe('PHONE_CONFIRMATION_REQUIRED');

      const confirmed = await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true, note: 'Livraison à 9 h' })
        .expect(200);
      expect(confirmed.body).toMatchObject({ status: 'CONFIRMED', version: 1 });
      expect(confirmed.body.history.at(-1)).toMatchObject({
        toStatus: 'CONFIRMED',
        phoneConfirmed: true,
        adminName: 'Gérante Test',
        customerNotified: true,
      });
      const mail = await prisma.notificationOutbox.findFirstOrThrow({
        where: { bookingRequestId: id, type: 'BOOKING_STATUS_CHANGED' },
      });
      expect(mail.subject).toContain('Confirmée');
      expect(
        await prisma.auditLog.count({
          where: { entityId: id, action: 'booking.status.confirmed' },
        }),
      ).toBe(1);
    });

    it('exige un motif pour refuser et interdit les transitions non prévues', async () => {
      const chairs = await createRental(prisma);
      const { id } = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 1 }]),
      );
      const noReason = await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'REFUSED', version: 0 })
        .expect(400);
      expect(noReason.body.error.code).toBe('REASON_REQUIRED');

      const shortcut = await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'COMPLETED', version: 0 })
        .expect(409);
      expect(shortcut.body.error.code).toBe('TRANSITION_NOT_ALLOWED');

      await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'REFUSED', version: 0, note: 'Date déjà complète' })
        .expect(200);
      const reopen = await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'TO_CONTACT', version: 1 })
        .expect(409);
      expect(reopen.body.error.code).toBe('FINAL_STATUS');
    });

    it('refuse une modification faite sur une version périmée', async () => {
      const chairs = await createRental(prisma);
      const { id } = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 1 }]),
      );
      await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'TO_CONTACT', version: 0 })
        .expect(200);
      // Une autre personne avait encore la version 0 à l'écran.
      const stale = await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'AWAITING_CUSTOMER', version: 0 })
        .expect(409);
      expect(stale.body.error.code).toBe('STALE_VERSION');
    });

    it('note les appels et modifie la demande après échange avec le client', async () => {
      const chairs = await createRental(prisma, { stockQuantity: 100 });
      const tables = await createRental(prisma, {
        name: 'Table ronde',
        stockQuantity: 10,
        priceAmount: 1_500,
      });
      const { id } = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 10 }]),
      );

      const contact = await admin
        .post(`/api/v1/admin/booking-requests/${id}/contacts`)
        .send({ channel: 'PHONE', outcome: 'REACHED', note: 'Ajouter 2 tables rondes' })
        .expect(201);
      expect(contact.body).toMatchObject({
        channel: 'PHONE',
        outcome: 'REACHED',
        adminName: 'Gérante Test',
      });

      const updated = await admin
        .patch(`/api/v1/admin/booking-requests/${id}`)
        .send({
          version: 0,
          items: [
            { offeringId: chairs.id, quantity: 12 },
            { offeringId: tables.id, quantity: 2 },
          ],
          internalNotes: 'Client fidèle',
        })
        .expect(200);
      expect(updated.body).toMatchObject({
        version: 1,
        internalNotes: 'Client fidèle',
        estimatedTotal: 12 * 350 + 2 * 1_500,
      });
      expect(updated.body.items).toHaveLength(2);
      expect(updated.body.contacts[0].note).toBe('Ajouter 2 tables rondes');
    });
  });

  describe('prévention des conflits de disponibilité', () => {
    it('empêche de confirmer une demande qui dépasse le stock restant', async () => {
      const chairs = await createRental(prisma, { name: 'Chaise Tiffany', stockQuantity: 10 });
      const date = daysFromToday(40);
      const first = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 6 }], { startDate: date }),
      );
      const second = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 6 }], { startDate: date }),
      );

      await admin
        .post(`/api/v1/admin/booking-requests/${first.id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
        .expect(200);

      const detail = await admin.get(`/api/v1/admin/booking-requests/${second.id}`).expect(200);
      expect(detail.body.canBeConfirmed).toBe(false);
      expect(detail.body.items[0].availability).toMatchObject({ sufficient: false, available: 4 });

      const conflict = await admin
        .post(`/api/v1/admin/booking-requests/${second.id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
        .expect(409);
      expect(conflict.body.error.code).toBe('AVAILABILITY_CONFLICT');
      expect(conflict.body.error.message).toContain('il ne reste que 4 disponibles');
      expect(
        (await prisma.bookingRequest.findUniqueOrThrow({ where: { id: second.id } })).status,
      ).toBe('PENDING_REVIEW');

      const conflicts = await admin.get('/api/v1/admin/availability/conflicts').expect(200);
      expect(
        conflicts.body.some((c: { bookingRequestId?: string }) => c.bookingRequestId === second.id),
      ).toBe(true);
    });

    it('deux confirmations simultanées ne peuvent pas dépasser le stock', async () => {
      const chairs = await createRental(prisma, { name: 'Chaise Chiavari', stockQuantity: 10 });
      const date = daysFromToday(50);
      const requests = await Promise.all(
        [1, 2, 3].map(() =>
          submitBooking(
            app,
            bookingPayload([{ offeringId: chairs.id, quantity: 6 }], { startDate: date }),
          ),
        ),
      );
      const results = await Promise.all(
        requests.map((r) =>
          admin
            .post(`/api/v1/admin/booking-requests/${r.id}/status`)
            .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
      const confirmed = await prisma.bookingItem.aggregate({
        where: { offeringId: chairs.id, bookingRequest: { status: 'CONFIRMED' } },
        _sum: { quantity: true },
      });
      expect(confirmed._sum.quantity).toBe(6);
    });

    it('limite une prestation au nombre d’événements possibles par jour', async () => {
      const deco = await createService(prisma, { name: 'Décoration Prestige', dailyCapacity: 1 });
      const date = daysFromToday(60);
      const a = await submitBooking(
        app,
        bookingPayload([{ offeringId: deco.id, quantity: 1 }], { startDate: date }),
      );
      const b = await submitBooking(
        app,
        bookingPayload([{ offeringId: deco.id, quantity: 1 }], { startDate: date }),
      );
      await admin
        .post(`/api/v1/admin/booking-requests/${a.id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
        .expect(200);
      await admin
        .post(`/api/v1/admin/booking-requests/${b.id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
        .expect(409);
    });

    it('libère le stock quand une réservation est annulée', async () => {
      const chairs = await createRental(prisma, { stockQuantity: 5 });
      const date = daysFromToday(70);
      const a = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 5 }], { startDate: date }),
      );
      const b = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 5 }], { startDate: date }),
      );
      await admin
        .post(`/api/v1/admin/booking-requests/${a.id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
        .expect(200);
      await admin
        .post(`/api/v1/admin/booking-requests/${b.id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
        .expect(409);
      await admin
        .post(`/api/v1/admin/booking-requests/${a.id}/status`)
        .send({ toStatus: 'CANCELLED', version: 1, note: 'Client a annulé' })
        .expect(200);
      await admin
        .post(`/api/v1/admin/booking-requests/${b.id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
        .expect(200);
    });

    it('interdit de modifier une réservation confirmée sans la rouvrir', async () => {
      const chairs = await createRental(prisma, { stockQuantity: 50 });
      const { id } = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 5 }]),
      );
      await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
        .expect(200);
      const edit = await admin
        .patch(`/api/v1/admin/booking-requests/${id}`)
        .send({ version: 1, items: [{ offeringId: chairs.id, quantity: 8 }] })
        .expect(409);
      expect(edit.body.error.code).toBe('NOT_EDITABLE');
      const done = await admin
        .post(`/api/v1/admin/booking-requests/${id}/status`)
        .send({ toStatus: 'COMPLETED', version: 1 })
        .expect(409);
      expect(done.body.error.code).toBe('EVENT_NOT_FINISHED');
    });
  });
});
