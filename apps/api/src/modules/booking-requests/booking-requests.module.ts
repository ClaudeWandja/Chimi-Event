import { Module } from '@nestjs/common';
import { Links } from '../../common/links.js';
import { AvailabilityModule } from '../availability/availability.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import {
  AdminBookingRequestsController,
  PublicBookingRequestsController,
} from './booking-requests.controller.js';
import { BookingRequestsService } from './booking-requests.service.js';

@Module({
  imports: [AvailabilityModule, CustomersModule],
  controllers: [PublicBookingRequestsController, AdminBookingRequestsController],
  providers: [BookingRequestsService, Links],
  exports: [BookingRequestsService],
})
export class BookingRequestsModule {}
