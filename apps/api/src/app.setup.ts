import { VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { createOriginCheck } from './common/security/origin.middleware.js';
import { createValidationPipe } from './common/validation/validation.pipe.js';
import { EnvironmentVariables } from './config/env.js';

export const API_PREFIX = 'api';
export const DOCS_PATH = 'api/docs';

/**
 * Configuration HTTP commune à l'application réelle et aux tests de bout en bout,
 * pour que les tests vérifient exactement le comportement de production.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  const isProduction = config.get('NODE_ENV', { infer: true }) === 'production';

  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  const trustProxy = config.get('TRUST_PROXY', { infer: true });
  if (trustProxy) app.set('trust proxy', trustProxy);

  app.use(helmet());
  app.use(cookieParser(config.get('COOKIE_SECRET', { infer: true })));

  const allowedOrigins = config
    .get('WEB_ORIGIN', { infer: true })
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  });
  app.use(createOriginCheck(allowedOrigins));

  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  // La documentation n'est pas exposée publiquement en production.
  if (!isProduction) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('API — Plateforme de réservation événementielle')
        .setDescription(
          'API REST : catalogue public, demandes de réservation, suivi client et administration.',
        )
        .setVersion('1')
        .addCookieAuth('chimi_session')
        .build(),
    );
    SwaggerModule.setup(DOCS_PATH, app, document, { jsonDocumentUrl: `${DOCS_PATH}/openapi.json` });
  }
}
