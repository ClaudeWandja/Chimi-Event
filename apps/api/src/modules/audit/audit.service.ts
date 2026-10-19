import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Db } from '../../prisma/prisma.types.js';
import { type PaginationQueryDto, skipTake, toPage } from '../../common/pagination.js';

export interface AuditEntry {
  adminId: string | null;
  /** Ex. « booking.confirm », « invoice.issue », « settings.update ». */
  action: string;
  entityType: string;
  entityId?: string | null;
  /** Détails utiles à la compréhension. Ne jamais y mettre de mot de passe ni de jeton. */
  details?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** À appeler dans la même transaction que l'opération journalisée. */
  async log(entry: AuditEntry, db: Db = this.prisma): Promise<void> {
    await db.auditLog.create({
      data: {
        adminId: entry.adminId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        details: entry.details,
        ipAddress: entry.ipAddress ?? null,
      },
    });
  }

  async list(query: PaginationQueryDto & { entityType?: string; entityId?: string }) {
    const where: Prisma.AuditLogWhereInput = {
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: { admin: { select: { name: true } } },
        ...skipTake(query),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        details: row.details,
        adminName: row.admin?.name ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      query,
    );
  }
}
