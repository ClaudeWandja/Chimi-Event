import { Injectable } from '@nestjs/common';
import { type TaxInput, todayInTimeZone } from '@chimi/shared';
import { Errors } from '../../common/errors/errors.js';
import type { BusinessSettings, TaxRate } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Db } from '../../prisma/prisma.types.js';
import { AuditService } from '../audit/audit.service.js';
import type { CreateTaxRateDto, TaxRateDto, UpdateSettingsDto } from './settings.dto.js';

export interface TaxSnapshot extends TaxInput {
  registrationNumber: string | null;
}

interface Actor {
  adminId: string;
  ipAddress?: string | null;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Paramètres de l'entreprise ; la ligne est créée avec les valeurs par défaut si besoin. */
  async get(db: Db = this.prisma): Promise<BusinessSettings> {
    return db.businessSettings.upsert({ where: { id: 'default' }, create: {}, update: {} });
  }

  /** Date du jour (AAAA-MM-JJ) dans le fuseau de l'entreprise. */
  async today(db: Db = this.prisma): Promise<string> {
    return todayInTimeZone((await this.get(db)).timezone);
  }

  /** Informations publiques uniquement (site client). */
  async getPublic() {
    const [settings, taxes] = await Promise.all([this.get(), this.getActiveTaxes()]);
    return {
      businessName: settings.businessName,
      phone: settings.phone,
      email: settings.email,
      website: settings.website,
      addressLines: settings.addressLines,
      currency: settings.currency,
      timezone: settings.timezone,
      taxes: taxes.map(({ label, ratePerMillion }) => ({ label, ratePerMillion })),
      demoMode: settings.demoMode,
    };
  }

  async update(dto: UpdateSettingsDto, actor: Actor): Promise<BusinessSettings> {
    return this.prisma.$transaction(async (tx) => {
      await this.get(tx);
      const updated = await tx.businessSettings.update({ where: { id: 'default' }, data: dto });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'settings.update',
          entityType: 'BusinessSettings',
          entityId: 'default',
          details: { fields: Object.keys(dto) },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return updated;
    });
  }

  async getActiveTaxes(db: Db = this.prisma): Promise<TaxSnapshot[]> {
    const rows = await db.taxRate.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    return rows.map((row) => ({
      code: row.code,
      label: row.label,
      ratePerMillion: row.ratePerMillion,
      registrationNumber: row.registrationNumber,
    }));
  }

  listTaxRates(): Promise<TaxRate[]> {
    return this.prisma.taxRate.findMany({ orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] });
  }

  async updateTaxRate(id: string, dto: TaxRateDto, actor: Actor): Promise<TaxRate> {
    const existing = await this.prisma.taxRate.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound('Cette taxe');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.taxRate.update({ where: { id }, data: dto });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'tax_rate.update',
          entityType: 'TaxRate',
          entityId: id,
          details: { before: this.auditView(existing), after: this.auditView(updated) },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return updated;
    });
  }

  async createTaxRate(dto: CreateTaxRateDto, actor: Actor): Promise<TaxRate> {
    const code = dto.code.toUpperCase();
    if (await this.prisma.taxRate.findUnique({ where: { code } })) {
      throw Errors.conflict('TAX_CODE_TAKEN', `Une taxe avec le code ${code} existe déjà.`);
    }
    const max = await this.prisma.taxRate.aggregate({ _max: { sortOrder: true } });
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.taxRate.create({
        data: { ...dto, code, sortOrder: (max._max.sortOrder ?? 0) + 1 },
      });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: 'tax_rate.create',
          entityType: 'TaxRate',
          entityId: created.id,
          details: this.auditView(created),
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return created;
    });
  }

  private auditView(tax: TaxRate) {
    return {
      code: tax.code,
      label: tax.label,
      ratePerMillion: tax.ratePerMillion,
      isActive: tax.isActive,
      registrationNumber: tax.registrationNumber,
    };
  }
}
