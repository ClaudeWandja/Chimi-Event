/**
 * Données des tests de bout en bout (Playwright) — base `chimi_e2e` UNIQUEMENT.
 *
 * Vide entièrement la base puis crée un jeu de données connu et minimal :
 * un administrateur de test, un petit catalogue et une réservation déjà confirmée
 * qui épuise presque le stock d'un article (pour le parcours « conflit de disponibilité »).
 */
import { addDays, todayInTimeZone } from '@chimi/shared';
import { PrismaPg } from '@prisma/adapter-pg';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { PasswordService } from '../../src/modules/auth/password.service.js';

const url = process.env['DATABASE_URL'];
if (!url || !/\/chimi_e2e(\?|$)/.test(url)) {
  throw new Error('Ce script ne s’exécute que sur la base chimi_e2e (DATABASE_URL).');
}

export const E2E = {
  adminEmail: 'e2e@chimi-events.test',
  adminPassword: process.env['E2E_ADMIN_PASSWORD'] || 'phrase de passe e2e 2026',
  /** Stock de la chaise de test et quantité déjà réservée à la date de conflit. */
  chairStock: 10,
  chairBooked: 8,
  conflictInDays: 45,
};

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

async function main(): Promise<void> {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
    await prisma.taxRate.updateMany({ data: { isActive: true } });
    await prisma.taxRate.update({
      where: { code: 'TPS' },
      data: { registrationNumber: '000000000 RT0001' },
    });
    await prisma.taxRate.update({
      where: { code: 'TVQ' },
      data: { registrationNumber: '0000000000 TQ0001' },
    });
    await prisma.businessSettings.create({
      data: {
        businessName: 'Chimi Events',
        phone: '514 555-0100',
        email: 'bonjour@chimi-events.test',
      },
    });

    await prisma.admin.create({
      data: {
        email: E2E.adminEmail,
        name: 'Équipe de test',
        passwordHash: await new PasswordService().hash(E2E.adminPassword),
        passwordChangedAt: new Date(),
      },
    });

    const category = await prisma.category.create({ data: { name: 'Mobilier', slug: 'mobilier' } });
    const chair = await prisma.offering.create({
      data: {
        type: 'RENTAL',
        name: 'Chaise de test Chiavari',
        slug: 'chaise-de-test-chiavari',
        shortDescription: 'Chaise dorée pour les tests automatisés.',
        description: 'Chaise Chiavari dorée utilisée par les tests de bout en bout.',
        categoryId: category.id,
        priceAmount: 500,
        pricingUnit: 'PER_ITEM_PER_DAY',
        stockQuantity: E2E.chairStock,
        isFeatured: true,
      },
    });
    await prisma.offering.create({
      data: {
        type: 'RENTAL',
        name: 'Table ronde de test',
        slug: 'table-ronde-de-test',
        shortDescription: 'Table ronde pour 8 personnes.',
        description: 'Table ronde utilisée par les tests de bout en bout.',
        categoryId: category.id,
        priceAmount: 1_500,
        pricingUnit: 'PER_ITEM_PER_DAY',
        stockQuantity: 20,
      },
    });
    await prisma.offering.create({
      data: {
        type: 'SERVICE',
        name: 'Décoration florale de test',
        slug: 'decoration-florale-de-test',
        shortDescription: 'Décoration réalisée sur place.',
        description: 'Prestation utilisée par les tests de bout en bout.',
        pricingUnit: 'ON_QUOTE',
        dailyCapacity: 2,
      },
    });

    // Réservation déjà confirmée : 8 chaises sur 10 à la date de conflit.
    const date = addDays(todayInTimeZone('America/Toronto'), E2E.conflictInDays);
    const day = new Date(`${date}T00:00:00Z`);
    const customer = await prisma.customer.create({
      data: {
        fullName: 'Client déjà confirmé',
        email: 'confirme@example.test',
        emailNormalized: 'confirme@example.test',
        phone: '514 555-0199',
        phoneNormalized: '+15145550199',
      },
    });
    await prisma.bookingRequest.create({
      data: {
        reference: 'CHM-E2E2-CNF8',
        trackingTokenHash: createHash('sha256').update(randomBytes(32)).digest('hex'),
        customerId: customer.id,
        status: 'CONFIRMED',
        eventType: 'Gala',
        eventStartDate: day,
        eventEndDate: day,
        venueCity: 'Montréal',
        estimatedTotal: E2E.chairBooked * 500,
        currency: 'CAD',
        consentAt: new Date(),
        confirmedAt: new Date(),
        items: {
          create: {
            offeringId: chair.id,
            quantity: E2E.chairBooked,
            unitPriceSnapshot: 500,
            pricingUnitSnapshot: 'PER_ITEM_PER_DAY',
            nameSnapshot: chair.name,
            typeSnapshot: 'RENTAL',
            startDate: day,
            endDate: day,
          },
        },
        statusChanges: {
          create: [
            { toStatus: 'PENDING_REVIEW' },
            { fromStatus: 'PENDING_REVIEW', toStatus: 'CONFIRMED', phoneConfirmed: true },
          ],
        },
      },
    });
    console.log('Données de test e2e prêtes.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
