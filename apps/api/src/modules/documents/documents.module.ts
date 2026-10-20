import { Module } from '@nestjs/common';
import { InvoicesController, QuotesController } from './documents.controller.js';
import { InvoicesService } from './invoices.service.js';
import { NumberingService } from './numbering.service.js';
import { DisabledPaymentProvider, PAYMENT_PROVIDER } from './payment-provider.js';
import { PdfService } from './pdf.service.js';
import { QuotesService } from './quotes.service.js';

@Module({
  controllers: [QuotesController, InvoicesController],
  providers: [
    QuotesService,
    InvoicesService,
    NumberingService,
    PdfService,
    // Remplacer par une implémentation Stripe quand un compte sera disponible (décision D11).
    { provide: PAYMENT_PROVIDER, useClass: DisabledPaymentProvider },
  ],
  exports: [QuotesService, InvoicesService],
})
export class DocumentsModule {}
