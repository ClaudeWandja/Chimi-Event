import { Global, Module } from '@nestjs/common';
import { MAIL_TRANSPORT, SmtpMailTransport } from './mail-transport.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, { provide: MAIL_TRANSPORT, useClass: SmtpMailTransport }],
  exports: [NotificationsService],
})
export class NotificationsModule {}
