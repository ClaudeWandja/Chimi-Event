import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { AdminRole } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export const SESSION_COOKIE = 'chimi_session';
/** Déconnexion après 8 h d'inactivité. */
export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000;
/** Reconnexion obligatoire au bout de 7 jours, même en cas d'activité. */
export const SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
/** On ne met à jour l'activité qu'une fois toutes les 5 minutes (limite les écritures). */
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  sessionId: string;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  /** Crée une session et renvoie le jeton en clair (à placer dans le cookie, jamais stocké). */
  async create(
    adminId: string,
    meta: { ipAddress: string | null; userAgent: string | null },
  ): Promise<{ token: string; absoluteExpiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    const absoluteExpiresAt = new Date(now + SESSION_ABSOLUTE_MS);
    await this.prisma.adminSession.create({
      data: {
        adminId,
        tokenHash: hashToken(token),
        // Horloge de l'API (et non celle de PostgreSQL), comparée à passwordChangedAt.
        createdAt: new Date(now),
        lastSeenAt: new Date(now),
        expiresAt: new Date(now + SESSION_IDLE_MS),
        absoluteExpiresAt,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });
    return { token, absoluteExpiresAt };
  }

  async validate(token: string): Promise<AuthenticatedAdmin | null> {
    const session = await this.prisma.adminSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { admin: true },
    });
    const now = new Date();
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now ||
      session.absoluteExpiresAt <= now ||
      !session.admin.isActive ||
      // Un changement de mot de passe invalide toutes les sessions ouvertes avant lui.
      session.createdAt < session.admin.passwordChangedAt
    ) {
      return null;
    }

    if (now.getTime() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      const idleExpiry = new Date(now.getTime() + SESSION_IDLE_MS);
      await this.prisma.adminSession.update({
        where: { id: session.id },
        data: {
          lastSeenAt: now,
          expiresAt:
            idleExpiry < session.absoluteExpiresAt ? idleExpiry : session.absoluteExpiresAt,
        },
      });
    }

    const { admin } = session;
    return {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      sessionId: session.id,
    };
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.adminSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForAdmin(adminId: string, exceptSessionId?: string): Promise<void> {
    await this.prisma.adminSession.updateMany({
      where: {
        adminId,
        revokedAt: null,
        ...(exceptSessionId ? { NOT: { id: exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
  }
}
