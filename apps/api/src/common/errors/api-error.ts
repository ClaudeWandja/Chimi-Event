import { HttpException, HttpStatus } from '@nestjs/common';

/** Format unique des erreurs renvoyées par l'API. */
export interface ApiErrorBody {
  error: {
    code: string;
    /** Message rédigé pour être affiché tel quel à l'utilisateur. */
    message: string;
    details?: unknown;
  };
}

/**
 * Erreur métier : un code stable (pour le code client) et un message compréhensible
 * par une personne non technicienne.
 */
export class ApiError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super({ error: { code, message, details } } satisfies ApiErrorBody, status);
  }
}
