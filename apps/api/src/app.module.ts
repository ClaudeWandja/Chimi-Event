import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { findEnvFile, validateEnv } from './config/env.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AvailabilityModule } from './modules/availability/availability.module.js';
import { BookingRequestsModule } from './modules/booking-requests/booking-requests.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { CustomersModule } from './modules/customers/customers.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { DocumentsModule } from './modules/documents/documents.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { PrivacyModule } from './modules/privacy/privacy.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';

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
    // Limite générale par adresse IP ; les routes sensibles ont des limites plus strictes.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 300 }]),
    PrismaModule,
    AuditModule,
    SettingsModule,
    AuthModule,
    HealthModule,
    AvailabilityModule,
    CatalogModule,
    NotificationsModule,
    CustomersModule,
    BookingRequestsModule,
    DocumentsModule,
    DashboardModule,
    PrivacyModule,
  ],
  providers: [
    // Déclaré avant le garde de session : les abus sont bloqués avant toute requête en base.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
