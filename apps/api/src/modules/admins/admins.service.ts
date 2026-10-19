import { HttpStatus, Injectable } from '@nestjs/common';
import { normalizeEmail } from '@chimi/shared';
import { ApiError } from '../../common/errors/api-error.js';
import { Errors } from '../../common/errors/errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';

export interface AdminView {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

@Injectable()
export class AdminsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  /** Utilisé par l'administration et par le script de création du premier compte. */
  async create(
    input: { email: string; name: string; password: string },
    actor: { adminId: string | null; ipAddress?: string | null },
  ): Promise<AdminView> {
    const email = normalizeEmail(input.email);
    if (!email) throw Errors.badRequest('INVALID_EMAIL', 'L’adresse e-mail est obligatoire.');
    const weakness = this.passwords.validateStrength(input.password);
    if (weakness) throw Errors.badRequest('WEAK_PASSWORD', weakness);

    const existing = await this.prisma.admin.findUnique({ where: { email } });
    if (existing) {
      throw Errors.conflict(
        'EMAIL_TAKEN',
        'Un compte administrateur utilise déjà cette adresse e-mail.',
      );
    }
    const admin = await this.prisma.admin.create({
      data: {
        email,
        name: input.name.trim(),
        passwordHash: await this.passwords.hash(input.password),
        passwordChangedAt: new Date(),
      },
    });
    await this.audit.log({
      adminId: actor.adminId,
      action: 'admin.create',
      entityType: 'Admin',
      entityId: admin.id,
      details: { email },
      ipAddress: actor.ipAddress,
    });
    return this.toView(admin);
  }

  async list(): Promise<AdminView[]> {
    const admins = await this.prisma.admin.findMany({ orderBy: { createdAt: 'asc' } });
    return admins.map((admin) => this.toView(admin));
  }

  async setActive(
    id: string,
    isActive: boolean,
    actor: { adminId: string; ipAddress?: string | null },
  ): Promise<AdminView> {
    if (id === actor.adminId && !isActive) {
      throw Errors.badRequest(
        'CANNOT_DEACTIVATE_SELF',
        'Vous ne pouvez pas désactiver votre propre compte.',
      );
    }
    const admin = await this.prisma.$transaction(async (tx) => {
      const target = await tx.admin.findUnique({ where: { id } });
      if (!target) throw Errors.notFound('Ce compte administrateur');
      if (!isActive) {
        const activeCount = await tx.admin.count({ where: { isActive: true } });
        if (activeCount <= 1 && target.isActive) {
          throw Errors.conflict(
            'LAST_ADMIN',
            'Il doit toujours rester au moins un administrateur actif.',
          );
        }
        await tx.adminSession.updateMany({
          where: { adminId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      const updated = await tx.admin.update({ where: { id }, data: { isActive } });
      await this.audit.log(
        {
          adminId: actor.adminId,
          action: isActive ? 'admin.activate' : 'admin.deactivate',
          entityType: 'Admin',
          entityId: id,
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return updated;
    });
    return this.toView(admin);
  }

  async ensureExists(id: string): Promise<void> {
    if (!(await this.prisma.admin.findUnique({ where: { id }, select: { id: true } }))) {
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Ce compte administrateur est introuvable.',
      );
    }
  }

  private toView(admin: {
    id: string;
    email: string;
    name: string;
    role: string;
    isActive: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
  }): AdminView {
    return {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      isActive: admin.isActive,
      lastLoginAt: admin.lastLoginAt?.toISOString() ?? null,
      createdAt: admin.createdAt.toISOString(),
    };
  }
}
