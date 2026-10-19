import { Module } from '@nestjs/common';
import {
  AdminAvailabilityController,
  PublicAvailabilityController,
} from './availability.controller.js';
import { AvailabilityService } from './availability.service.js';

@Module({
  controllers: [PublicAvailabilityController, AdminAvailabilityController],
  providers: [AvailabilityService],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}
