import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiError } from '../../common/errors/api-error.js';
import { IS_PUBLIC_KEY, type RequestWithAdmin } from './auth.decorators.js';
import { SESSION_COOKIE, SessionService } from './session.service.js';

/** Garde global : exige une session administrateur valide, sauf sur les routes @Public(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<RequestWithAdmin>();
    const token: unknown = request.cookies?.[SESSION_COOKIE];
    const admin = typeof token === 'string' && token ? await this.sessions.validate(token) : null;
    if (!admin) {
      throw new ApiError(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHENTICATED',
        'Votre session a expiré ou vous n’êtes pas connecté. Veuillez vous reconnecter.',
      );
    }
    request.admin = admin;
    return true;
  }
}
