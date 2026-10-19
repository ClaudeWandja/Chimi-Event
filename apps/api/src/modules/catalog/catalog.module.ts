import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module.js';
import {
  AdminCatalogController,
  MediaController,
  PublicCatalogController,
} from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { FileStorage } from './file-storage.js';

@Module({
  imports: [AvailabilityModule],
  controllers: [PublicCatalogController, MediaController, AdminCatalogController],
  providers: [CatalogService, FileStorage],
  exports: [CatalogService],
})
export class CatalogModule {}
