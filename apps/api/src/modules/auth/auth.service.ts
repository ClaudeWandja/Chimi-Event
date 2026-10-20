import { HttpStatus, Injectable } from '@nestjs/common';
import { normalizeEmail } from '@chimi/shared';
import { randomBytes } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error.js';
import { Errors } from '../../common/errors/errors.js';
import type { RequestMeta } from '../../common/http.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from './password.service.js';
import { type AuthenticatedAdmin, SessionService } from './session.service.js';

/** Après 10 échecs consécutifs, le compte est verrouillé 15 minutes. */
export const MAX_FAILED_LOGINS = 10;
export const LOCK_DURATION_MS = 15 * 60 * 1000;

const INVALID_CREDENTIALS = () =>
  new ApiError(
    HttpStatus.UNAUTHORIZED,
    'INVALID_CREDENTIALS',
    'Adresse e-mail ou mot de passe incorrect.',
  );

@Injectable()
export class AuthService {
  /** Empreinte factice : la durée de réponse est la même, que le compte existe ou non. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async login(
    emailInput: string,
    password: string,
    meta: RequestMeta,
  ): Promise<{ admin: Omit<AuthenticatedAdmin, 'sessionId'>; token: string; expiresAt: Date }> {
    const email = normalizeEmail(emailInput) ?? '';
    const admin = await this.prisma.admin.findUnique({ where: { email } });
    const now = new Date();

    // Le mot de passe est toujours vérifié (même durée de réponse dans tous les cas).
    this.dummyHash ??= this.passwords.hash(randomBytes(16).toString('hex'));
    const valid = await this.passwords.verify(
      password,
      admin?.passwordHash ?? (await this.dummyHash),
    );

    const locked = Boolean(admin?.lockedUntil && admin.lockedUntil > now);
    if (locked) {
      // Le verrouillage n'est révélé qu'à qui fournit le bon mot de passe : un tiers qui essaie
      // des mots de passe reçoit toujours le même message et ne peut pas savoir si le compte existe.
      if (!valid) throw INVALID_CREDENTIALS();
      const minutes = Math.ceil((admin!.lockedUntil!.getTime() - now.getTime()) / 60_000);
      throw new ApiError(
        HttpStatus.TOO_MANY_REQUESTS,
        'ACCOUNT_LOCKED',
        `Trop de tentatives de connexion. Par sécurité, réessayez dans ${minutes} minute${minutes > 1 ? 's' : ''}.`,
      );
    }

    if (!admin || !valid || !admin.isActive) {
      if (admin) {
        const failures = admin.failedLoginCount + 1;
        const lock = failures >= MAX_FAILED_LOGINS;
        await this.prisma.admin.update({
          where: { id: admin.id },
          data: {
            failedLoginCount: lock ? 0 : failures,
            lockedUntil: lock ? new Date(now.getTime() + LOCK_DURATION_MS) : admin.lockedUntil,
          },
        });
        await this.audit.log({
          adminId: admin.id,
          action: lock ? 'auth.locked' : 'auth.login_failed',
          entityType: 'Admin',
          entityId: admin.id,
          ipAddress: meta.ipAddress,
        });
      }
      throw INVALID_CREDENTIALS();
    }

    await this.prisma.admin.update({
      where: { id: admin.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now },
    });
    const { token, absoluteExpiresAt } = await this.sessions.create(admin.id, meta);
    await this.audit.log({
      adminId: admin.id,
      action: 'auth.login',
      entityType: 'Admin',
      entityId: admin.id,
      ipAddress: meta.ipAddress,
    });
    return {
      admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role },
      token,
      expiresAt: absoluteExpiresAt,
    };
  }

  async logout(admin: AuthenticatedAdmin, meta: RequestMeta): Promise<void> {
    await this.sessions.revoke(admin.sessionId);
    await this.audit.log({
      adminId: admin.id,
      action: 'auth.logout',
      entityType: 'Admin',
      entityId: admin.id,
      ipAddress: meta.ipAddress,
    });
  }

  /** Change le mot de passe, ferme toutes les autres sessions et en ouvre une nouvelle. */
  async changePassword(
    current: AuthenticatedAdmin,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<{ token: string; expiresAt: Date }> {
    const admin = await this.prisma.admin.findUniqueOrThrow({ where: { id: current.id } });
    if (!(await this.passwords.verify(currentPassword, admin.passwordHash))) {
      throw Errors.badRequest('WRONG_PASSWORD', 'Le mot de passe actuel est incorrect.');
    }
    const weakness = this.passwords.validateStrength(newPassword);
    if (weakness) throw Errors.badRequest('WEAK_PASSWORD', weakness);
    if (currentPassword === newPassword) {
      throw Errors.badRequest(
        'SAME_PASSWORD',
        'Le nouveau mot de passe doit être différent de l’actuel.',
      );
    }

    await this.prisma.admin.update({
      where: { id: admin.id },
      data: { passwordHash: await this.passwords.hash(newPassword), passwordChangedAt: new Date() },
    });
    await this.sessions.revokeAllForAdmin(admin.id);
    const session = await this.sessions.create(admin.id, meta);
    await this.audit.log({
      adminId: admin.id,
      action: 'auth.password_changed',
      entityType: 'Admin',
      entityId: admin.id,
      ipAddress: meta.ipAddress,
    });
    return { token: session.token, expiresAt: session.absoluteExpiresAt };
  }
}
