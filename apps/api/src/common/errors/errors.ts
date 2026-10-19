import { HttpStatus } from '@nestjs/common';
import { ApiError } from './api-error.js';

/** Raccourcis pour les erreurs les plus fréquentes, avec des messages compréhensibles. */
export const Errors = {
  notFound: (what: string) =>
    new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${what} est introuvable.`),

  conflict: (code: string, message: string, details?: unknown) =>
    new ApiError(HttpStatus.CONFLICT, code, message, details),

  badRequest: (code: string, message: string, details?: unknown) =>
    new ApiError(HttpStatus.BAD_REQUEST, code, message, details),

  staleVersion: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      'STALE_VERSION',
      'Cette fiche vient d’être modifiée par quelqu’un d’autre. Rechargez la page pour voir la dernière version, puis recommencez.',
    ),
};
