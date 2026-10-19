import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { findEnvFile, validateEnv } from './config/env.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { HealthModule } from './modules/health/health.module.js';

const envFile = findEnvFile();

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // Les variables déjà définies dans l'environnement priment sur le fichier .env.
      envFilePath: envFile ? [envFile] : [],
      ignoreEnvFile: process.env['NODE_ENV'] === 'production',
      validate: validateEnv,
    }),
    PrismaModule,
    HealthModule,
  ],
})
export class AppModule {}
