import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp, DOCS_PATH } from './app.setup.js';
import { EnvironmentVariables } from './config/env.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);

  const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  const port = config.get('API_PORT', { infer: true });
  await app.listen(port);

  const logger = new Logger('Démarrage');
  logger.log(`API disponible sur http://localhost:${port}/api/v1`);
  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    logger.log(`Documentation : http://localhost:${port}/${DOCS_PATH}`);
  }
}

await bootstrap();
