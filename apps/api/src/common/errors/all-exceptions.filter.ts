import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ApiErrorBody } from './api-error.js';

const DEFAULT_MESSAGES: Partial<Record<number, { code: string; message: string }>> = {
  400: { code: 'BAD_REQUEST', message: 'La demande est incomplète ou incorrecte.' },
  401: { code: 'UNAUTHENTICATED', message: 'Veuillez vous connecter pour continuer.' },
  403: { code: 'FORBIDDEN', message: 'Vous n’avez pas l’autorisation d’effectuer cette action.' },
  404: { code: 'NOT_FOUND', message: 'L’élément demandé est introuvable.' },
  409: { code: 'CONFLICT', message: 'Cette action entre en conflit avec des données existantes.' },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'Le contenu envoyé est trop volumineux.' },
  429: {
    code: 'TOO_MANY_REQUESTS',
    message: 'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
  },
};

const INTERNAL_ERROR = {
  code: 'INTERNAL_ERROR',
  message: 'Une erreur inattendue est survenue. Réessayez dans un instant.',
};

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof (value as ApiErrorBody).error?.code === 'string'
  );
}

/**
 * Filtre global : toutes les erreurs ont le même format et aucune information
 * technique (trace, requête SQL, message Prisma) n'est renvoyée au client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Erreurs');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (isApiErrorBody(body)) {
        response.status(status).json(body);
        return;
      }
      const fallback =
        DEFAULT_MESSAGES[status] ?? (status >= 500 ? INTERNAL_ERROR : DEFAULT_MESSAGES[400]!);
      if (status >= 500) this.logger.error(exception.message, exception.stack);
      response.status(status).json({ error: fallback } satisfies ApiErrorBody);
      return;
    }

    this.logger.error(
      exception instanceof Error ? exception.message : String(exception),
      exception instanceof Error ? exception.stack : undefined,
    );
    response
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json({ error: INTERNAL_ERROR } satisfies ApiErrorBody);
  }
}
