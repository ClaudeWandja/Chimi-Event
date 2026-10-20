import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { NumberingService } from '../src/modules/documents/numbering.service.js';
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

describe('Devis, factures, avoirs et paiements', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestAgent;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await resetDatabase(prisma);
    await createAdmin(app);
    admin = await loginAgent(app);
  });

  afterAll(async () => {
    await app.close();
  });

  async function confirmedRequest() {
    const chairs = await createRental(prisma, {
      name: `Chaise ${Math.random()}`,
      stockQuantity: 500,
      priceAmount: 350,
    });
    const deco = await createService(prisma, {
      name: `Déco ${Math.random()}`,
      priceAmount: 65_000,
      dailyCapacity: 50,
    });
    const start = daysFromToday(30);
    const { id } = await submitBooking(
      app,
      bookingPayload(
        [
          { offeringId: chairs.id, quantity: 100 },
          { offeringId: deco.id, quantity: 1 },
        ],
        { startDate: start, endDate: daysFromToday(31) },
      ),
    );
    await admin
      .post(`/api/v1/admin/booking-requests/${id}/status`)
      .send({ toStatus: 'CONFIRMED', version: 0, phoneConfirmed: true })
      .expect(200);
    return id;
  }

  async function setTaxNumbers() {
    await prisma.taxRate.update({
      where: { code: 'TPS' },
      data: { registrationNumber: '123456789 RT0001' },
    });
    await prisma.taxRate.update({
      where: { code: 'TVQ' },
      data: { registrationNumber: '1234567890 TQ0001' },
    });
  }

  describe('devis', () => {
    it('prépare un devis avec la TPS et la TVQ calculées séparément', async () => {
      const requestId = await confirmedRequest();
      const quote = await admin
        .post(`/api/v1/admin/booking-requests/${requestId}/quotes`)
        .expect(201);
      // 100 chaises × 3,50 $ × 2 jours = 700 $ ; décoration 650 $ ; sous-total 1 350 $
      expect(quote.body).toMatchObject({
        number: expect.stringMatching(/^DEV-\d{4}-\d{4}$/),
        status: 'DRAFT',
        isEditable: true,
        subtotal: 135_000,
        taxLines: [
          expect.objectContaining({ code: 'TPS', amount: 6_750 }),
          expect.objectContaining({ code: 'TVQ', amount: 13_466 }), // 9,975 % de 1 350 $ = 134,6625 $
        ],
        taxTotal: 20_216,
        total: 155_216,
      });
      expect(quote.body.lines[0]).toMatchObject({
        description: expect.stringContaining('location 2 jours'),
        quantity: 100,
        unitPrice: 700,
      });
    });

    it('recalcule les totaux côté serveur quand le brouillon est modifié', async () => {
      const requestId = await confirmedRequest();
      const { body: quote } = await admin
        .post(`/api/v1/admin/booking-requests/${requestId}/quotes`)
        .expect(201);
      const updated = await admin
        .patch(`/api/v1/admin/quotes/${quote.id}`)
        .send({
          lines: [
            { description: 'Forfait décoration', quantity: 1, unitPrice: 100_000 },
            { description: 'Livraison', quantity: 1, unitPrice: 5_000 },
          ],
          discountType: 'PERCENT',
          discountValue: 1000,
        })
        .expect(200);
      // 1 050 $ − 10 % = 945 $ ; TPS 47,25 $ ; TVQ 94,26 $
      expect(updated.body).toMatchObject({
        subtotal: 105_000,
        discountTotal: 10_500,
        taxTotal: 4_725 + 9_426,
        total: 94_500 + 14_151,
      });
    });

    it('envoie le devis avec le PDF, puis le verrouille', async () => {
      const requestId = await confirmedRequest();
      const { body: quote } = await admin
        .post(`/api/v1/admin/booking-requests/${requestId}/quotes`)
        .expect(201);
      await admin.post(`/api/v1/admin/quotes/${quote.id}/send`).expect(200);
      const mail = await prisma.notificationOutbox.findFirstOrThrow({
        where: { type: 'QUOTE_SENT', bookingRequestId: requestId },
      });
      expect(mail.attachments).toEqual({ quotePdf: quote.id });
      const locked = await admin
        .patch(`/api/v1/admin/quotes/${quote.id}`)
        .send({ notes: 'x' })
        .expect(409);
      expect(locked.body.error.code).toBe('QUOTE_LOCKED');

      const pdf = await admin.get(`/api/v1/admin/quotes/${quote.id}/pdf`).buffer(true).expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('n’accepte pas un devis expiré', async () => {
      const requestId = await confirmedRequest();
      const { body: quote } = await admin
        .post(`/api/v1/admin/booking-requests/${requestId}/quotes`)
        .expect(201);
      await admin
        .patch(`/api/v1/admin/quotes/${quote.id}`)
        .send({ validUntil: daysFromToday(-1) })
        .expect(200);
      const expired = await admin.post(`/api/v1/admin/quotes/${quote.id}/accept`).expect(409);
      expect(expired.body.error.code).toBe('QUOTE_EXPIRED');
      const copy = await admin.post(`/api/v1/admin/quotes/${quote.id}/duplicate`).expect(201);
      expect(copy.body).toMatchObject({ status: 'DRAFT', isExpired: false, total: quote.total });
      expect(copy.body.number).not.toBe(quote.number);
    });
  });

  describe('factures', () => {
    it('émet une facture numérotée depuis un devis accepté, puis la protège', async () => {
      await setTaxNumbers();
      const requestId = await confirmedRequest();
      const { body: quote } = await admin
        .post(`/api/v1/admin/booking-requests/${requestId}/quotes`)
        .expect(201);
      await admin.post(`/api/v1/admin/quotes/${quote.id}/accept`).expect(200);

      const { body: draft } = await admin
        .post('/api/v1/admin/invoices')
        .send({ bookingRequestId: requestId, quoteId: quote.id })
        .expect(201);
      expect(draft).toMatchObject({ status: 'DRAFT', number: null, total: quote.total });
      await admin
        .post('/api/v1/admin/invoices')
        .send({ bookingRequestId: requestId, quoteId: quote.id })
        .expect(409);

      const { body: issued } = await admin
        .post(`/api/v1/admin/invoices/${draft.id}/issue`)
        .expect(200);
      expect(issued).toMatchObject({
        status: 'ISSUED',
        number: expect.stringMatching(/^FAC-\d{4}-\d{4}$/),
        issueDate: daysFromToday(0),
        dueDate: daysFromToday(30),
        balance: quote.total,
      });
      expect(
        issued.taxLines.map((t: { registrationNumber: string }) => t.registrationNumber),
      ).toEqual(['123456789 RT0001', '1234567890 TQ0001']);

      const patch = await admin
        .patch(`/api/v1/admin/invoices/${draft.id}`)
        .send({ notes: 'modification' })
        .expect(409);
      expect(patch.body.error.code).toBe('INVOICE_IMMUTABLE');
      await admin.delete(`/api/v1/admin/invoices/${draft.id}`).expect(409);
    });

    it('la base de données elle-même refuse de modifier une facture émise', async () => {
      await setTaxNumbers();
      const requestId = await confirmedRequest();
      const { body: draft } = await admin
        .post('/api/v1/admin/invoices')
        .send({ bookingRequestId: requestId })
        .expect(201);
      await admin.post(`/api/v1/admin/invoices/${draft.id}/issue`).expect(200);

      await expect(
        prisma.invoice.update({ where: { id: draft.id }, data: { total: 1 } }),
      ).rejects.toThrow(/INVOICE_IMMUTABLE/);
      await expect(
        prisma.invoiceLine.updateMany({
          where: { invoiceId: draft.id },
          data: { description: 'falsifié' },
        }),
      ).rejects.toThrow(/INVOICE_IMMUTABLE/);
      await expect(prisma.invoice.delete({ where: { id: draft.id } })).rejects.toThrow(
        /INVOICE_IMMUTABLE/,
      );
    });

    it('refuse d’émettre sans les numéros de TPS et de TVQ', async () => {
      await prisma.taxRate.updateMany({ data: { registrationNumber: null } });
      const requestId = await confirmedRequest();
      const { body: draft } = await admin
        .post('/api/v1/admin/invoices')
        .send({ bookingRequestId: requestId })
        .expect(201);
      const refused = await admin.post(`/api/v1/admin/invoices/${draft.id}/issue`).expect(400);
      expect(refused.body.error).toMatchObject({
        code: 'TAX_NUMBER_MISSING',
        message: expect.stringContaining('TPS et TVQ'),
      });
    });

    it('refuse de facturer une demande non confirmée sans devis accepté', async () => {
      const chairs = await createRental(prisma, { stockQuantity: 50 });
      const { id } = await submitBooking(
        app,
        bookingPayload([{ offeringId: chairs.id, quantity: 1 }]),
      );
      const refused = await admin
        .post('/api/v1/admin/invoices')
        .send({ bookingRequestId: id })
        .expect(409);
      expect(refused.body.error.code).toBe('REQUEST_NOT_CONFIRMED');
    });

    it('numérote sans doublon ni trou, même en parallèle', async () => {
      const service = app.get(NumberingService);
      const numbers = await Promise.all(
        Array.from({ length: 10 }, () =>
          prisma.$transaction((tx) => service.next(tx, 'INVOICE', 2099)),
        ),
      );
      expect(new Set(numbers).size).toBe(10);
      expect([...numbers].sort()).toEqual(
        Array.from({ length: 10 }, (_, i) => `FAC-2099-${String(i + 1).padStart(4, '0')}`),
      );
      // Un numéro tiré dans une transaction annulée n'est pas consommé.
      await expect(
        prisma.$transaction(async (tx) => {
          await service.next(tx, 'INVOICE', 2099);
          throw new Error('annulation');
        }),
      ).rejects.toThrow('annulation');
      expect(await prisma.$transaction((tx) => service.next(tx, 'INVOICE', 2099))).toBe(
        'FAC-2099-0011',
      );
    });
  });

  describe('paiements et avoirs', () => {
    async function issuedInvoice() {
      await setTaxNumbers();
      const requestId = await confirmedRequest();
      const { body: draft } = await admin
        .post('/api/v1/admin/invoices')
        .send({ bookingRequestId: requestId })
        .expect(201);
      const { body } = await admin.post(`/api/v1/admin/invoices/${draft.id}/issue`).expect(200);
      return body as { id: string; number: string; total: number };
    }

    it('suit les paiements partiels puis complets', async () => {
      const invoice = await issuedInvoice();
      const first = await admin
        .post(`/api/v1/admin/invoices/${invoice.id}/payments`)
        .send({ amount: 50_000, method: 'INTERAC', receivedOn: daysFromToday(0), note: 'Acompte' })
        .expect(201);
      expect(first.body).toMatchObject({
        status: 'PARTIALLY_PAID',
        amountPaid: 50_000,
        balance: invoice.total - 50_000,
      });

      const over = await admin
        .post(`/api/v1/admin/invoices/${invoice.id}/payments`)
        .send({ amount: invoice.total, method: 'CASH', receivedOn: daysFromToday(0) })
        .expect(400);
      expect(over.body.error.code).toBe('OVERPAYMENT');

      const paid = await admin
        .post(`/api/v1/admin/invoices/${invoice.id}/payments`)
        .send({ amount: invoice.total - 50_000, method: 'CHECK', receivedOn: daysFromToday(0) })
        .expect(201);
      expect(paid.body).toMatchObject({ status: 'PAID', balance: 0 });

      const cancelled = await admin
        .post(`/api/v1/admin/payments/${paid.body.payments[1].id}/cancel`)
        .send({ reason: 'Chèque refusé par la banque' })
        .expect(200);
      expect(cancelled.body).toMatchObject({ status: 'PARTIALLY_PAID', amountPaid: 50_000 });
      expect(cancelled.body.payments[1]).toMatchObject({
        status: 'CANCELLED',
        statusLabel: 'Annulé',
      });
    });

    it('n’accepte pas la saisie d’un paiement en ligne à la main', async () => {
      const invoice = await issuedInvoice();
      await admin
        .post(`/api/v1/admin/invoices/${invoice.id}/payments`)
        .send({ amount: 100, method: 'PROVIDER', receivedOn: daysFromToday(0) })
        .expect(400);
      const status = await admin.get('/api/v1/admin/payments/provider').expect(200);
      expect(status.body).toMatchObject({ enabled: false, name: null });
    });

    it('annule une facture émise par un avoir numéroté', async () => {
      const invoice = await issuedInvoice();
      await admin.post(`/api/v1/admin/invoices/${invoice.id}/credit-note`).send({}).expect(400);
      const { body: creditNote } = await admin
        .post(`/api/v1/admin/invoices/${invoice.id}/credit-note`)
        .send({ reason: 'Erreur sur la quantité' })
        .expect(201);
      expect(creditNote).toMatchObject({
        kind: 'CREDIT_NOTE',
        status: 'ISSUED',
        number: expect.stringMatching(/^AVO-\d{4}-\d{4}$/),
        total: invoice.total,
        correctsInvoice: { id: invoice.id, number: invoice.number },
      });
      const original = await admin.get(`/api/v1/admin/invoices/${invoice.id}`).expect(200);
      expect(original.body).toMatchObject({
        status: 'CANCELLED',
        cancellationNote: 'Erreur sur la quantité',
        creditNote: { id: creditNote.id },
      });
      await admin
        .post(`/api/v1/admin/invoices/${invoice.id}/credit-note`)
        .send({ reason: 'encore' })
        .expect(409);
      await admin
        .post(`/api/v1/admin/invoices/${invoice.id}/payments`)
        .send({ amount: 100, method: 'CASH', receivedOn: daysFromToday(0) })
        .expect(409);

      const pdf = await admin
        .get(`/api/v1/admin/invoices/${creditNote.id}/pdf`)
        .buffer(true)
        .expect(200);
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });
  });
});
