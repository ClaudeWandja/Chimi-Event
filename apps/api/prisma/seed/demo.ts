/**
 * Données de DÉMONSTRATION (développement uniquement).
 *
 *   npm run db:seed:demo -w @chimi/api
 *
 * - Refuse de s'exécuter en production, ou si la base contient déjà des demandes réelles.
 * - Active le « mode démonstration » : un bandeau l'indique dans l'administration.
 * - Toutes les coordonnées sont fictives (domaine example.test, numéros 555-01xx réservés à la fiction).
 * - Passe par les services de l'API : les règles métier (disponibilités, statuts) sont respectées.
 */
import 'reflect-metadata';
import { addDays, todayInTimeZone } from '@chimi/shared';
import { NestFactory } from '@nestjs/core';
import { randomBytes } from 'node:crypto';
import { AppModule } from '../../src/app.module.js';
import { toDbDate } from '../../src/common/dates.js';
import type { BookingStatus } from '../../src/generated/prisma/client.js';
import { AdminsService } from '../../src/modules/admins/admins.service.js';
import { hashToken } from '../../src/modules/auth/session.service.js';
import { generateReference } from '../../src/modules/booking-requests/booking-rules.js';
import type { CreateBookingRequestDto } from '../../src/modules/booking-requests/booking-requests.dto.js';
import { BookingRequestsService } from '../../src/modules/booking-requests/booking-requests.service.js';
import { CatalogService } from '../../src/modules/catalog/catalog.service.js';
import { InvoicesService } from '../../src/modules/documents/invoices.service.js';
import { QuotesService } from '../../src/modules/documents/quotes.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

process.env['NOTIFICATIONS_WORKER'] = 'false';

const DEMO_ADMIN_EMAIL = 'demo@chimi-events.test';

async function main(): Promise<void> {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('Les données de démonstration ne peuvent pas être chargées en production.');
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const prisma = app.get(PrismaService);
    const settings = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
    const existingRequests = await prisma.bookingRequest.count();
    if (existingRequests > 0 && !settings?.demoMode) {
      throw new Error(
        'La base contient déjà des demandes qui ne sont pas des données de démonstration : chargement refusé pour ne rien mélanger.',
      );
    }
    if (existingRequests > 0) {
      console.log(
        'Les données de démonstration sont déjà chargées. Pour repartir de zéro : npm run db:reset -w @chimi/api',
      );
      return;
    }

    // ───── Paramètres (fictifs, clairement identifiés) ─────
    await prisma.businessSettings.upsert({
      where: { id: 'default' },
      create: {},
      update: {},
    });
    await prisma.businessSettings.update({
      where: { id: 'default' },
      data: {
        demoMode: true,
        businessName: 'Chimi Events',
        legalName: 'Chimi Events (démonstration)',
        addressLines: '123, rue de l’Exemple\nMontréal (Québec) H0H 0H0 — adresse fictive',
        phone: '514 555-0100',
        email: 'bonjour@chimi-events.test',
        legalIdentifiers: 'NEQ 0000000000 (fictif)',
        notifyEmail: 'equipe@chimi-events.test',
        quoteTerms:
          'Acompte de 30 % à la confirmation. Solde payable au plus tard 7 jours avant l’événement. Livraison et reprise incluses dans un rayon de 30 km.',
        invoiceFooter:
          'Merci de votre confiance ! Données de démonstration — document sans valeur.',
      },
    });
    await prisma.taxRate.update({
      where: { code: 'TPS' },
      data: { registrationNumber: '000000000 RT0001 (fictif)' },
    });
    await prisma.taxRate.update({
      where: { code: 'TVQ' },
      data: { registrationNumber: '0000000000 TQ0001 (fictif)' },
    });

    // ───── Administrateur de démonstration ─────
    let admin = await prisma.admin.findUnique({ where: { email: DEMO_ADMIN_EMAIL } });
    let generatedPassword: string | null = null;
    if (!admin) {
      const fromEnv = process.env['DEMO_ADMIN_PASSWORD'];
      const password = fromEnv || `demo-${randomBytes(9).toString('base64url')}`;
      if (!fromEnv) generatedPassword = password;
      await app
        .get(AdminsService)
        .create(
          { email: DEMO_ADMIN_EMAIL, name: 'Compte de démonstration', password },
          { adminId: null },
        );
      admin = await prisma.admin.findUniqueOrThrow({ where: { email: DEMO_ADMIN_EMAIL } });
    }
    const actor = { adminId: admin.id, ipAddress: null };

    // ───── Catalogue ─────
    const catalog = app.get(CatalogService);
    const categories = Object.fromEntries(
      await Promise.all(
        [
          ['mobilier', 'Mobilier', 'Chaises, tables et salons pour recevoir vos invités.'],
          ['art-de-la-table', 'Art de la table', 'Nappes, vaisselle et verrerie.'],
          ['ambiance', 'Éclairage et ambiance', 'Guirlandes, bougies et éléments lumineux.'],
          [
            'decoration',
            'Décoration sur mesure',
            'Mise en scène et décoration réalisées sur place par notre équipe.',
          ],
        ].map(async ([key, name, description], index) => [
          key,
          await catalog.createCategory({ name: name!, description, sortOrder: index }, actor),
        ]),
      ),
    ) as Record<string, { id: string }>;

    const rental = (
      name: string,
      category: string,
      price: number,
      stock: number,
      extra: Record<string, unknown> = {},
    ) =>
      catalog.createOffering(
        {
          type: 'RENTAL',
          name,
          shortDescription: (extra['shortDescription'] as string) ?? `${name} en location.`,
          description:
            (extra['description'] as string) ??
            `${name}, propre et vérifié avant chaque location. Livraison possible.`,
          categoryId: categories[category]!.id,
          priceAmount: price,
          pricingUnit: 'PER_ITEM_PER_DAY',
          stockQuantity: stock,
          turnaroundDays: 1,
          ...extra,
        },
        actor,
      );
    const service = (name: string, price: number | null, extra: Record<string, unknown> = {}) =>
      catalog.createOffering(
        {
          type: 'SERVICE',
          name,
          shortDescription: (extra['shortDescription'] as string) ?? name,
          description:
            (extra['description'] as string) ??
            `${name} réalisée par notre équipe sur le lieu de votre événement.`,
          categoryId: categories['decoration']!.id,
          priceAmount: price,
          pricingUnit: price === null ? 'ON_QUOTE' : 'PER_EVENT',
          dailyCapacity: 2,
          setupDays: 1,
          teardownDays: 0,
          leadTimeDays: 14,
          ...extra,
        },
        actor,
      );

    const chairs = await rental('Chaise pliante blanche', 'mobilier', 350, 300, {
      isFeatured: true,
      maxQuantityPerRequest: 300,
      shortDescription: 'Chaise en résine blanche, confortable et élégante.',
    });
    const chiavari = await rental('Chaise Chiavari dorée', 'mobilier', 850, 120, {
      isFeatured: true,
      shortDescription: 'La chaise de réception classique, finition dorée.',
    });
    const roundTable = await rental('Table ronde 1,5 m (8 à 10 pers.)', 'mobilier', 1_800, 40, {
      shortDescription: 'Table ronde pliante pour 8 à 10 invités.',
    });
    const lounge = await rental('Salon lounge blanc', 'mobilier', 12_000, 4, {
      shortDescription: 'Canapé, deux fauteuils et table basse.',
    });
    await rental('Nappe ronde ivoire', 'art-de-la-table', 1_200, 60, {
      shortDescription: 'Nappe en polyester ivoire, lavée et repassée.',
    });
    await rental('Ensemble vaisselle (par invité)', 'art-de-la-table', 450, 250, {
      pricingUnit: 'PER_ITEM',
      shortDescription: 'Assiettes, couverts et verre à vin.',
    });
    const garland = await rental('Guirlande guinguette 10 m', 'ambiance', 2_500, 15, {
      isFeatured: true,
      shortDescription: 'Guirlande d’ampoules à lumière chaude.',
    });
    await rental('Arche florale (structure)', 'ambiance', 9_500, 3, {
      shortDescription: 'Arche en métal à habiller de fleurs ou de tissu.',
    });
    const floral = await service('Décoration florale de cérémonie', 65_000, {
      isFeatured: true,
      shortDescription: 'Arche, allée et centres de table fleuris.',
    });
    const theme = await service('Décoration à thème personnalisé', null, {
      shortDescription: 'Un décor imaginé avec vous, sur devis.',
    });
    await service('Installation et démontage du mobilier', 25_000, {
      leadTimeDays: 3,
      dailyCapacity: 3,
      setupDays: 0,
      shortDescription: 'Notre équipe installe et range tout le matériel loué.',
    });

    // ───── Demandes à venir (passent par le parcours public) ─────
    const bookings = app.get(BookingRequestsService);
    const today = todayInTimeZone('America/Toronto');
    const people = [
      ['Camille Tremblay', 'camille.tremblay@example.test', '514 555-0101', 'Mariage'],
      ['Mathieu Gagnon', 'mathieu.gagnon@example.test', '438 555-0102', 'Anniversaire'],
      ['Sophie Roy', 'sophie.roy@example.test', '450 555-0103', 'Fête d’entreprise'],
      ['Olivier Côté', 'olivier.cote@example.test', '514 555-0104', 'Baptême'],
      ['Léa Bouchard', 'lea.bouchard@example.test', '819 555-0105', 'Gala'],
      ['Nathan Gauthier', 'nathan.gauthier@example.test', '418 555-0106', 'Mariage'],
    ] as const;

    const submit = async (
      person: (typeof people)[number],
      startIn: number,
      days: number,
      items: Array<[{ id: string }, number]>,
      message?: string,
    ) => {
      const created = await bookings.createPublic(
        {
          customer: { fullName: person[0], email: person[1], phone: person[2] },
          event: {
            type: person[3],
            startDate: addDays(today, startIn),
            endDate: addDays(today, startIn + days - 1),
            venueName: 'Salle de réception (fictive)',
            venueCity: ['Montréal', 'Laval', 'Longueuil', 'Québec'][startIn % 4]!,
            guestCount: 60 + startIn,
          },
          items: items.map(([offering, quantity]) => ({ offeringId: offering.id, quantity })),
          message,
          consent: true,
        } as CreateBookingRequestDto,
        { ipAddress: null, userAgent: null },
      );
      return prisma.bookingRequest.findUniqueOrThrow({ where: { reference: created.reference } });
    };
    const move = async (id: string, steps: Array<{ to: BookingStatus; note?: string }>) => {
      for (const step of steps) {
        const { version } = await prisma.bookingRequest.findUniqueOrThrow({ where: { id } });
        await bookings.changeStatus(
          id,
          {
            toStatus: step.to,
            version,
            note: step.note,
            phoneConfirmed: step.to === 'CONFIRMED',
            notifyCustomer: false,
          },
          actor,
        );
      }
    };

    const newRequest = await submit(
      people[0],
      45,
      1,
      [
        [chiavari, 100],
        [roundTable, 12],
        [floral, 1],
      ],
      'Nous aimerions une ambiance champêtre, tons ivoire et vert sauge.',
    );
    await submit(people[1], 20, 1, [
      [chairs, 40],
      [garland, 3],
    ]);
    const toCall = await submit(
      people[2],
      12,
      2,
      [
        [chairs, 150],
        [lounge, 2],
        [theme, 1],
      ],
      'Soirée de fin d’année pour 150 personnes.',
    );
    await move(toCall.id, [{ to: 'TO_CONTACT' }]);
    const waiting = await submit(people[3], 25, 1, [
      [roundTable, 6],
      [chairs, 50],
    ]);
    await move(waiting.id, [
      { to: 'TO_CONTACT' },
      { to: 'AWAITING_CUSTOMER', note: 'Le client vérifie le nombre d’invités.' },
    ]);
    const confirmed = await submit(people[4], 6, 1, [
      [chiavari, 110],
      [garland, 5],
      [floral, 1],
    ]);
    await move(confirmed.id, [
      { to: 'TO_CONTACT' },
      { to: 'CONFIRMED', note: 'Livraison prévue la veille à 14 h.' },
    ]);
    // Une demande qui dépasse le stock restant de chaises Chiavari : conflit visible au tableau de bord.
    await submit(people[5], 6, 1, [[chiavari, 40]], 'Mariage intime en soirée.');
    await prisma.contactLog.create({
      data: {
        bookingRequestId: toCall.id,
        channel: 'PHONE',
        outcome: 'NO_ANSWER',
        note: 'Message laissé, rappeler demain matin.',
        adminId: admin.id,
      },
    });

    // Devis envoyé puis accepté, facture émise et acompte reçu pour la réservation confirmée.
    const quotes = app.get(QuotesService);
    const invoices = app.get(InvoicesService);
    const quote = await quotes.createFromRequest(confirmed.id, actor);
    await quotes.send(quote.id, actor);
    await quotes.respond(quote.id, 'ACCEPTED', actor);
    const draft = await invoices.createDraft(
      { bookingRequestId: confirmed.id, quoteId: quote.id },
      actor,
    );
    const invoice = await invoices.issue(draft.id, actor);
    await invoices.recordPayment(
      invoice.id,
      {
        amount: Math.round(invoice.total * 0.3),
        method: 'INTERAC',
        receivedOn: today,
        note: 'Acompte de 30 %',
      },
      actor,
    );
    const quoteForNew = await quotes.createFromRequest(newRequest.id, actor);
    void quoteForNew;

    // ───── Historique passé (pour les statistiques) ─────
    // Les dates passées ne peuvent pas être saisies par le formulaire public :
    // ces réservations terminées sont créées directement, avec un historique cohérent.
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { emailNormalized: 'sophie.roy@example.test' },
    });
    for (let monthsAgo = 1; monthsAgo <= 8; monthsAgo += 1) {
      const date = addDays(today, -30 * monthsAgo + 3);
      const quantity = 40 + monthsAgo * 10;
      const status: BookingStatus = monthsAgo % 4 === 0 ? 'REFUSED' : 'COMPLETED';
      await prisma.bookingRequest.create({
        data: {
          reference: generateReference(),
          trackingTokenHash: hashToken(randomBytes(32).toString('base64url')),
          customerId: customer.id,
          status,
          eventType: 'Fête d’entreprise',
          eventStartDate: toDbDate(date),
          eventEndDate: toDbDate(date),
          venueCity: 'Montréal',
          guestCount: quantity,
          estimatedTotal: quantity * 350,
          currency: 'CAD',
          consentAt: new Date(`${addDays(date, -40)}T15:00:00Z`),
          submittedAt: new Date(`${addDays(date, -40)}T15:00:00Z`),
          statusChangedAt: new Date(`${addDays(date, 1)}T15:00:00Z`),
          confirmedAt: status === 'COMPLETED' ? new Date(`${addDays(date, -30)}T15:00:00Z`) : null,
          items: {
            create: [
              {
                offeringId: chairs.id,
                quantity,
                unitPriceSnapshot: 350,
                pricingUnitSnapshot: 'PER_ITEM_PER_DAY',
                nameSnapshot: chairs.name,
                typeSnapshot: 'RENTAL',
                startDate: toDbDate(date),
                endDate: toDbDate(date),
              },
            ],
          },
          statusChanges: {
            create: [
              {
                toStatus: 'PENDING_REVIEW',
                createdAt: new Date(`${addDays(date, -40)}T15:00:00Z`),
              },
              ...(status === 'COMPLETED'
                ? [
                    {
                      fromStatus: 'PENDING_REVIEW' as const,
                      toStatus: 'CONFIRMED' as const,
                      phoneConfirmed: true,
                      adminId: admin.id,
                      createdAt: new Date(`${addDays(date, -30)}T15:00:00Z`),
                    },
                    {
                      fromStatus: 'CONFIRMED' as const,
                      toStatus: 'COMPLETED' as const,
                      adminId: admin.id,
                      createdAt: new Date(`${addDays(date, 1)}T15:00:00Z`),
                    },
                  ]
                : [
                    {
                      fromStatus: 'PENDING_REVIEW' as const,
                      toStatus: 'REFUSED' as const,
                      note: 'Date complète',
                      adminId: admin.id,
                      createdAt: new Date(`${addDays(date, -35)}T15:00:00Z`),
                    },
                  ]),
            ],
          },
        },
      });
    }

    console.log('\n✔ Données de démonstration chargées (mode démonstration activé).');
    console.log(`   Catalogue : 11 éléments · Demandes : ${await prisma.bookingRequest.count()}`);
    if (generatedPassword) {
      console.log(
        '\n   Connexion à l’administration de démonstration (à usage local uniquement) :',
      );
      console.log(`   E-mail       : ${DEMO_ADMIN_EMAIL}`);
      console.log(`   Mot de passe : ${generatedPassword}`);
      console.log(
        '   (affiché une seule fois ; définissez DEMO_ADMIN_PASSWORD pour choisir le vôtre)\n',
      );
    }
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(`\n✖ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
