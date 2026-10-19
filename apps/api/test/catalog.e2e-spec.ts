import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './utils/create-test-app.js';
import {
  createAdmin,
  daysFromToday,
  loginAgent,
  resetDatabase,
  type TestAgent,
} from './utils/fixtures.js';

/** Plus petite image PNG valide (1 × 1 pixel). */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('Catalogue (services et matériel)', () => {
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

  const http = () => request(app.getHttpServer());

  it('crée du matériel et une prestation sans toucher au code', async () => {
    const { body: category } = await admin
      .post('/api/v1/admin/categories')
      .send({ name: 'Mobilier de réception' })
      .expect(201);
    expect(category.slug).toBe('mobilier-de-reception');

    const { body: chair } = await admin
      .post('/api/v1/admin/offerings')
      .send({
        type: 'RENTAL',
        name: 'Chaise Napoléon',
        shortDescription: 'Chaise transparente élégante',
        description: 'Chaise en polycarbonate transparent.',
        categoryId: category.id,
        priceAmount: 900,
        pricingUnit: 'PER_ITEM_PER_DAY',
        stockQuantity: 80,
        turnaroundDays: 1,
      })
      .expect(201);
    expect(chair).toMatchObject({
      slug: 'chaise-napoleon',
      stockQuantity: 80,
      dailyCapacity: null,
    });

    const { body: deco } = await admin
      .post('/api/v1/admin/offerings')
      .send({
        type: 'SERVICE',
        name: 'Décoration thème bohème',
        shortDescription: 'Décor bohème sur mesure',
        description: 'Macramé, pampas et bois flotté.',
        pricingUnit: 'ON_QUOTE',
        dailyCapacity: 1,
        setupDays: 1,
        stockQuantity: 999, // ignoré pour une prestation
      })
      .expect(201);
    expect(deco).toMatchObject({
      priceAmount: null,
      stockQuantity: null,
      dailyCapacity: 1,
      setupDays: 1,
    });
  });

  it('explique les champs obligatoires selon le type', async () => {
    const missingStock = await admin
      .post('/api/v1/admin/offerings')
      .send({
        type: 'RENTAL',
        name: 'Table',
        shortDescription: 'Table ronde',
        description: 'Table ronde',
        priceAmount: 100,
        pricingUnit: 'PER_ITEM',
      })
      .expect(400);
    expect(missingStock.body.error.details[0]).toMatchObject({
      field: 'stockQuantity',
      messages: ['Indiquez la quantité totale en stock.'],
    });

    const missingPrice = await admin
      .post('/api/v1/admin/offerings')
      .send({
        type: 'RENTAL',
        name: 'Table',
        shortDescription: 'Table ronde',
        description: 'Table ronde',
        pricingUnit: 'PER_ITEM',
        stockQuantity: 3,
      })
      .expect(400);
    expect(missingPrice.body.error.details[0].field).toBe('priceAmount');
  });

  it('le site public ne montre ni les éléments désactivés ni le stock', async () => {
    const offering = await prisma.offering.findFirstOrThrow({ where: { slug: 'chaise-napoleon' } });
    const list = await http().get('/api/v1/catalog/offerings').query({ q: 'napoléon' }).expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).not.toHaveProperty('stockQuantity');
    expect(list.body.data[0]).not.toHaveProperty('itemStatus');

    await admin
      .patch(`/api/v1/admin/offerings/${offering.id}`)
      .send({ isActive: false })
      .expect(200);
    expect(
      (await http().get('/api/v1/catalog/offerings').query({ q: 'napoléon' })).body.data,
    ).toHaveLength(0);
    await http().get('/api/v1/catalog/offerings/chaise-napoleon').expect(404);
    await admin
      .patch(`/api/v1/admin/offerings/${offering.id}`)
      .send({ isActive: true })
      .expect(200);

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: offering.id, action: 'offering.update' },
    });
    expect(audit.details).toMatchObject({ changes: { isActive: { before: true, after: false } } });
  });

  it('filtre par catégorie et par type', async () => {
    const byType = await http()
      .get('/api/v1/catalog/offerings')
      .query({ type: 'SERVICE' })
      .expect(200);
    expect(byType.body.data.every((o: { type: string }) => o.type === 'SERVICE')).toBe(true);
    const byCategory = await http()
      .get('/api/v1/catalog/offerings')
      .query({ category: 'mobilier-de-reception' })
      .expect(200);
    expect(byCategory.body.data.map((o: { name: string }) => o.name)).toEqual(['Chaise Napoléon']);
    const categories = await http().get('/api/v1/catalog/categories').expect(200);
    expect(categories.body).toEqual([expect.objectContaining({ slug: 'mobilier-de-reception' })]);
  });

  it('accepte une vraie image et refuse un fichier déguisé', async () => {
    const offering = await prisma.offering.findFirstOrThrow({ where: { slug: 'chaise-napoleon' } });
    const photoRes = await admin
      .post(`/api/v1/admin/offerings/${offering.id}/photos`)
      .field('altText', 'Chaise transparente devant une table dressée')
      .attach('file', PNG, { filename: 'chaise.png', contentType: 'image/png' });
    expect(photoRes.status).toBe(201);
    const photo = photoRes.body;
    expect(photo.url).toMatch(/^\/api\/v1\/media\/[a-f0-9]{32}\.png$/);

    const served = await http().get(photo.url).expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');

    const fake = await admin
      .post(`/api/v1/admin/offerings/${offering.id}/photos`)
      .field('altText', 'Fichier piégé')
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'photo.png',
        contentType: 'image/png',
      })
      .expect(400);
    expect(fake.body.error.code).toBe('FILE_TYPE');
    await http().get('/api/v1/media/..%2F..%2F.env').expect(404);
  });

  it('refuse de supprimer un élément déjà demandé (il faut le désactiver)', async () => {
    const offering = await prisma.offering.findFirstOrThrow({ where: { slug: 'chaise-napoleon' } });
    const customer = await prisma.customer.create({
      data: { fullName: 'Client', email: 'c@example.test', emailNormalized: 'c@example.test' },
    });
    await prisma.bookingRequest.create({
      data: {
        reference: 'CHM-TEST-0001',
        trackingTokenHash: 'x'.repeat(64),
        customerId: customer.id,
        eventType: 'Test',
        eventStartDate: new Date(`${daysFromToday(10)}T00:00:00Z`),
        eventEndDate: new Date(`${daysFromToday(10)}T00:00:00Z`),
        venueCity: 'Montréal',
        estimatedTotal: 0,
        currency: 'CAD',
        consentAt: new Date(),
        items: {
          create: {
            offeringId: offering.id,
            quantity: 1,
            pricingUnitSnapshot: 'PER_ITEM',
            nameSnapshot: offering.name,
            typeSnapshot: 'RENTAL',
            startDate: new Date(`${daysFromToday(10)}T00:00:00Z`),
            endDate: new Date(`${daysFromToday(10)}T00:00:00Z`),
          },
        },
      },
    });
    const refused = await admin.delete(`/api/v1/admin/offerings/${offering.id}`).expect(409);
    expect(refused.body.error.code).toBe('OFFERING_IN_USE');
  });

  it('donne une disponibilité indicative au client, sans chiffre exact', async () => {
    const offering = await prisma.offering.findFirstOrThrow({ where: { slug: 'chaise-napoleon' } });
    const { body } = await http()
      .post('/api/v1/availability/check')
      .send({
        startDate: daysFromToday(20),
        endDate: daysFromToday(20),
        items: [{ offeringId: offering.id, quantity: 79 }],
      })
      .expect(200);
    expect(body.notice).toContain('indicative');
    expect(body.items).toEqual([
      { offeringId: offering.id, status: 'LIMITED', label: 'Disponibilité limitée à ces dates' },
    ]);
    expect(JSON.stringify(body)).not.toContain('80');
  });

  it('gère les fermetures de l’entreprise', async () => {
    const offering = await prisma.offering.findFirstOrThrow({ where: { slug: 'chaise-napoleon' } });
    const { body: block } = await admin
      .post('/api/v1/admin/availability-blocks')
      .send({
        startDate: daysFromToday(100),
        endDate: daysFromToday(110),
        reason: 'Vacances annuelles',
      })
      .expect(201);
    const { body } = await http()
      .post('/api/v1/availability/check')
      .send({
        startDate: daysFromToday(105),
        endDate: daysFromToday(105),
        items: [{ offeringId: offering.id, quantity: 1 }],
      })
      .expect(200);
    expect(body.items[0].status).toBe('UNAVAILABLE');
    const calendar = await admin
      .get('/api/v1/admin/availability/calendar')
      .query({ offeringId: offering.id, from: daysFromToday(99), to: daysFromToday(101) })
      .expect(200);
    expect(calendar.body.days.map((d: { blocked: boolean }) => d.blocked)).toEqual([
      false,
      true,
      true,
    ]);
    await admin.delete(`/api/v1/admin/availability-blocks/${block.id}`).expect(204);
  });
});
