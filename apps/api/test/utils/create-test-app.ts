import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MAIL_TRANSPORT } from '../../src/modules/notifications/mail-transport.js';
import { FakeMailTransport } from './fake-mail.js';

/**
 * Démarre l'application complète (même configuration HTTP qu'en production) sur la base de test.
 * Seul l'envoi de courriels est remplacé par un serveur simulé.
 */
export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MAIL_TRANSPORT)
    .useValue(new FakeMailTransport())
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureApp(app);
  await app.init();
  return app;
}
