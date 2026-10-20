import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminsController } from '../admins/admins.controller.js';
import { AdminsService } from '../admins/admins.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordService } from './password.service.js';
import { SessionGuard } from './session.guard.js';
import { SessionService } from './session.service.js';

@Global()
@Module({
  controllers: [AuthController, AdminsController],
  providers: [
    AuthService,
    PasswordService,
    SessionService,
    AdminsService,
    // Refus par défaut : toute route exige une session, sauf celles marquées @Public().
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [PasswordService, SessionService, AdminsService],
})
export class AuthModule {}
