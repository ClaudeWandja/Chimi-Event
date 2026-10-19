import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './utils/create-test-app.js';

describe('Taxes (base de données)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('fournit la TPS et la TVQ du Québec par défaut', async () => {
    const taxes = await prisma.taxRate.findMany({ orderBy: { sortOrder: 'asc' } });
    expect(taxes.map((t) => [t.code, t.ratePerMillion, t.isActive])).toEqual([
      ['TPS', 50_000, true],
      ['TVQ', 99_750, true],
    ]);
  });

  it('refuse un taux supérieur à 100 % directement en base', async () => {
    await expect(
      prisma.taxRate.create({
        data: { code: 'INVALIDE', label: 'Invalide', ratePerMillion: 1_000_001 },
      }),
    ).rejects.toThrow();
    expect(await prisma.taxRate.count({ where: { code: 'INVALIDE' } })).toBe(0);
  });

  it('utilise le dollar canadien et le fuseau du Québec par défaut', async () => {
    const settings = await prisma.businessSettings.upsert({
      where: { id: 'default' },
      create: {},
      update: {},
    });
    expect(settings.currency).toBe('CAD');
    expect(settings.timezone).toBe('America/Toronto');
    expect(settings.businessName).toBe('Chimi Events');
  });
});
