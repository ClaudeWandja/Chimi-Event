import { HttpStatus } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorBody } from '../errors/api-error.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Protection CSRF complémentaire au cookie SameSite=Strict : une requête qui modifie
 * des données et provient d'un navigateur doit venir d'une origine autorisée.
 * (Les clients non navigateurs, qui n'envoient pas d'en-tête Origin, ne sont pas concernés :
 * ils ne transportent pas le cookie de session d'un utilisateur à son insu.)
 */
export function createOriginCheck(allowedOrigins: readonly string[]) {
  const allowed = new Set(allowedOrigins);
  return (request: Request, response: Response, next: NextFunction): void => {
    const origin = request.get('origin');
    if (SAFE_METHODS.has(request.method) || !origin || allowed.has(origin)) {
      next();
      return;
    }
    response.status(HttpStatus.FORBIDDEN).json({
      error: {
        code: 'FORBIDDEN_ORIGIN',
        message: 'Cette action doit être effectuée depuis le site de l’entreprise.',
      },
    } satisfies ApiErrorBody);
  };
}
