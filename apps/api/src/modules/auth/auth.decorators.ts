import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedAdmin } from './session.service.js';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marque une route accessible sans connexion.
 * Par défaut, TOUTES les routes exigent une session administrateur (refus par défaut).
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export interface RequestWithAdmin extends Request {
  admin?: AuthenticatedAdmin;
}

/** Administrateur connecté (injecté par le garde de session). */
export const CurrentAdmin = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedAdmin => {
    const request = context.switchToHttp().getRequest<RequestWithAdmin>();
    if (!request.admin) {
      throw new Error('CurrentAdmin utilisé sur une route publique.');
    }
    return request.admin;
  },
);
