import { Injectable } from '@nestjs/common';
import { normalizeEmail, normalizePhone } from '@chimi/shared';
import { fromDbDate } from '../../common/dates.js';
import { Errors } from '../../common/errors/errors.js';
import { type PaginationQueryDto, skipTake, toPage } from '../../common/pagination.js';
import type { Customer, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Db } from '../../prisma/prisma.types.js';
import { AuditService } from '../audit/audit.service.js';

export interface CustomerInput {
  fullName: string;
  email: string;
  phone: string;
  organization?: string | null;
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Retrouve le client par son adresse e-mail ; sinon le crée.
   *
   * Le rattachement automatique se fait UNIQUEMENT sur l'e-mail : un formulaire public
   * ne doit jamais pouvoir associer une demande (et ses courriels) à la fiche d'une autre
   * personne en saisissant son numéro de téléphone. Un téléphone identique avec un autre
   * e-mail crée une fiche distincte, signalée à l'administration comme doublon possible.
   * On complète les informations manquantes sans écraser celles déjà connues.
   */
  async findOrCreate(db: Db, input: CustomerInput): Promise<Customer> {
    const emailNormalized = normalizeEmail(input.email);
    const phoneNormalized = normalizePhone(input.phone);

    const customer = emailNormalized
      ? await db.customer.findUnique({ where: { emailNormalized } })
      : null;

    if (!customer) {
      return db.customer.create({
        data: {
          fullName: input.fullName,
          email: input.email.trim(),
          emailNormalized,
          phone: input.phone.trim(),
          phoneNormalized,
          organization: input.organization ?? null,
        },
      });
    }

    const fill: Prisma.CustomerUpdateInput = {};
    if (!customer.phoneNormalized && phoneNormalized) {
      fill.phone = input.phone.trim();
      fill.phoneNormalized = phoneNormalized;
    }
    if (!customer.organization && input.organization) fill.organization = input.organization;
    return Object.keys(fill).length > 0
      ? db.customer.update({ where: { id: customer.id }, data: fill })
      : customer;
  }

  /** Autres fiches partageant le même téléphone : doublons possibles à vérifier par l'équipe. */
  async possibleDuplicates(
    customer: { id: string; phoneNormalized: string | null },
    db: Db = this.prisma,
  ) {
    if (!customer.phoneNormalized) return [];
    return db.customer.findMany({
      where: {
        phoneNormalized: customer.phoneNormalized,
        id: { not: customer.id },
        anonymizedAt: null,
      },
      select: { id: true, fullName: true, email: true },
      take: 5,
    });
  }

  async list(query: PaginationQueryDto & { q?: string }) {
    const q = query.q?.trim();
    const phone = q ? normalizePhone(q) : null;
    const where: Prisma.CustomerWhereInput = q
      ? {
          OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { emailNormalized: { contains: q.toLowerCase() } },
            { organization: { contains: q, mode: 'insensitive' } },
            ...(phone ? [{ phoneNormalized: phone }] : []),
            { phone: { contains: q } },
          ],
        }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { bookingRequests: true } },
          bookingRequests: {
            select: { eventStartDate: true, status: true },
            orderBy: { eventStartDate: 'desc' },
            take: 1,
          },
        },
        ...skipTake(query),
      }),
      this.prisma.customer.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        fullName: row.fullName,
        email: row.email,
        phone: row.phone,
        phoneNormalized: row.phoneNormalized,
        organization: row.organization,
        requestCount: row._count.bookingRequests,
        lastEventDate: row.bookingRequests[0]
          ? fromDbDate(row.bookingRequests[0].eventStartDate)
          : null,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      query,
    );
  }

  async get(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        bookingRequests: {
          orderBy: { eventStartDate: 'desc' },
          select: {
            id: true,
            reference: true,
            status: true,
            eventType: true,
            eventStartDate: true,
            eventEndDate: true,
            venueCity: true,
            estimatedTotal: true,
            submittedAt: true,
            contactLogs: {
              orderBy: { createdAt: 'desc' },
              take: 5,
              include: { admin: { select: { name: true } } },
            },
          },
        },
      },
    });
    if (!customer) throw Errors.notFound('Ce client');
    const possibleDuplicates = await this.possibleDuplicates(customer);
    return {
      ...customer,
      possibleDuplicates,
      createdAt: customer.createdAt.toISOString(),
      updatedAt: customer.updatedAt.toISOString(),
      anonymizedAt: customer.anonymizedAt?.toISOString() ?? null,
      bookingRequests: customer.bookingRequests.map((request) => ({
        id: request.id,
        reference: request.reference,
        status: request.status,
        eventType: request.eventType,
        eventStartDate: fromDbDate(request.eventStartDate),
        eventEndDate: fromDbDate(request.eventEndDate),
        venueCity: request.venueCity,
        estimatedTotal: request.estimatedTotal,
        submittedAt: request.submittedAt.toISOString(),
        recentContacts: request.contactLogs.map((log) => ({
          channel: log.channel,
          outcome: log.outcome,
          note: log.note,
          adminName: log.admin?.name ?? null,
          createdAt: log.createdAt.toISOString(),
        })),
      })),
    };
  }

  async update(
    id: string,
    dto: {
      fullName?: string;
      email?: string;
      phone?: string;
      organization?: string;
      internalNotes?: string;
    },
    actor: { adminId: string; ipAddress?: string | null },
  ) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound('Ce client');
    const data: Prisma.CustomerUpdateInput = { ...dto };
    if (dto.email !== undefined) {
      const emailNormalized = normalizeEmail(dto.email);
      const other = emailNormalized
        ? await this.prisma.customer.findUnique({ where: { emailNormalized } })
        : null;
      if (other && other.id !== id) {
        throw Errors.conflict(
          'EMAIL_TAKEN',
          `Un autre client (${other.fullName}) utilise déjà cette adresse e-mail.`,
        );
      }
      data.emailNormalized = emailNormalized;
    }
    if (dto.phone !== undefined) {
      const phoneNormalized = normalizePhone(dto.phone);
      if (!phoneNormalized) {
        throw Errors.badRequest('INVALID_PHONE', 'Ce numéro de téléphone ne semble pas valide.');
      }
      data.phoneNormalized = phoneNormalized;
    }
    const updated = await this.prisma.customer.update({ where: { id }, data });
    await this.audit.log({
      adminId: actor.adminId,
      action: 'customer.update',
      entityType: 'Customer',
      entityId: id,
      details: { fields: Object.keys(dto) },
      ipAddress: actor.ipAddress,
    });
    return updated;
  }
}
