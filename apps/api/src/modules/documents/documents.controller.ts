import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiProduces,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import type { Request, Response } from 'express';
import { requestMeta } from '../../common/http.js';
import { PaginationQueryDto } from '../../common/pagination.js';
import { CurrentAdmin } from '../auth/auth.decorators.js';
import type { AuthenticatedAdmin } from '../auth/session.service.js';
import {
  CreateInvoiceDto,
  ReasonDto,
  RecordPaymentDto,
  UpdateDocumentDto,
  UpdateQuoteDto,
} from './documents.dto.js';
import { InvoicesService } from './invoices.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.js';
import { QuotesService } from './quotes.service.js';

const QUOTE_STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'DECLINED'] as const;
const INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'] as const;

export class QuoteQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: QUOTE_STATUSES })
  @IsOptional()
  @IsIn(QUOTE_STATUSES)
  status?: (typeof QUOTE_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bookingRequestId?: string;
}

export class InvoiceQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: INVOICE_STATUSES })
  @IsOptional()
  @IsIn(INVOICE_STATUSES)
  status?: (typeof INVOICE_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bookingRequestId?: string;
}

const actorOf = (admin: AuthenticatedAdmin, request: Request) => ({
  adminId: admin.id,
  ipAddress: requestMeta(request).ipAddress,
});

function sendPdf(response: Response, filename: string, pdf: Buffer): void {
  response.setHeader('Content-Type', 'application/pdf');
  response.setHeader(
    'Content-Disposition',
    `inline; filename="${filename.replace(/[^\w.-]/g, '_')}.pdf"`,
  );
  response.setHeader('Cache-Control', 'private, no-store');
  response.end(pdf);
}

@ApiTags('Administration — Devis')
@ApiCookieAuth('chimi_session')
@Controller('admin')
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Get('quotes')
  @ApiOperation({ summary: 'Devis (filtre par statut ou par demande)' })
  list(@Query() query: QuoteQueryDto) {
    return this.quotes.list(query);
  }

  @Post('booking-requests/:id/quotes')
  @ApiOperation({ summary: 'Préparer un devis à partir d’une demande (prérempli)' })
  create(
    @Param('id') bookingRequestId: string,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.quotes.createFromRequest(bookingRequestId, actorOf(admin, req));
  }

  @Get('quotes/:id')
  @ApiOperation({ summary: 'Détail d’un devis' })
  get(@Param('id') id: string) {
    return this.quotes.get(id);
  }

  @Patch('quotes/:id')
  @ApiOperation({
    summary: 'Modifier un devis brouillon (lignes, réduction, validité, conditions)',
  })
  update(
    @Param('id') id: string,
    @Body() body: UpdateQuoteDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.quotes.update(id, body, actorOf(admin, req));
  }

  @Delete('quotes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprimer un devis brouillon' })
  remove(@Param('id') id: string, @CurrentAdmin() admin: AuthenticatedAdmin, @Req() req: Request) {
    return this.quotes.remove(id, actorOf(admin, req));
  }

  @Post('quotes/:id/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Envoyer le devis au client par courriel (PDF joint)' })
  send(@Param('id') id: string, @CurrentAdmin() admin: AuthenticatedAdmin, @Req() req: Request) {
    return this.quotes.send(id, actorOf(admin, req));
  }

  @Post('quotes/:id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Le client a accepté le devis' })
  accept(@Param('id') id: string, @CurrentAdmin() admin: AuthenticatedAdmin, @Req() req: Request) {
    return this.quotes.respond(id, 'ACCEPTED', actorOf(admin, req));
  }

  @Post('quotes/:id/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Le client a refusé le devis' })
  decline(@Param('id') id: string, @CurrentAdmin() admin: AuthenticatedAdmin, @Req() req: Request) {
    return this.quotes.respond(id, 'DECLINED', actorOf(admin, req));
  }

  @Post('quotes/:id/duplicate')
  @ApiOperation({ summary: 'Créer une nouvelle version (copie brouillon) d’un devis' })
  duplicate(
    @Param('id') id: string,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.quotes.duplicate(id, actorOf(admin, req));
  }

  @Get('quotes/:id/pdf')
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: 'Devis au format PDF' })
  async pdf(@Param('id') id: string, @Res() response: Response): Promise<void> {
    const quote = await this.quotes.get(id);
    sendPdf(response, quote.number, await this.quotes.renderPdf(id));
  }
}

@ApiTags('Administration — Factures et paiements')
@ApiCookieAuth('chimi_session')
@Controller('admin')
export class InvoicesController {
  constructor(
    private readonly invoices: InvoicesService,
    @Inject(PAYMENT_PROVIDER) private readonly paymentProvider: PaymentProvider,
  ) {}

  @Get('invoices')
  @ApiOperation({ summary: 'Factures et avoirs' })
  list(@Query() query: InvoiceQueryDto) {
    return this.invoices.list(query);
  }

  @Post('invoices')
  @ApiOperation({
    summary:
      'Préparer une facture (brouillon) depuis un devis accepté ou une réservation confirmée',
  })
  create(
    @Body() body: CreateInvoiceDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.invoices.createDraft(body, actorOf(admin, req));
  }

  @Get('invoices/:id')
  @ApiOperation({ summary: 'Détail d’une facture ou d’un avoir, avec les paiements' })
  get(@Param('id') id: string) {
    return this.invoices.get(id);
  }

  @Patch('invoices/:id')
  @ApiOperation({ summary: 'Modifier une facture brouillon (refusé si elle est émise)' })
  update(
    @Param('id') id: string,
    @Body() body: UpdateDocumentDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.invoices.update(id, body, actorOf(admin, req));
  }

  @Delete('invoices/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprimer une facture brouillon (refusé si elle est émise)' })
  remove(@Param('id') id: string, @CurrentAdmin() admin: AuthenticatedAdmin, @Req() req: Request) {
    return this.invoices.removeDraft(id, actorOf(admin, req));
  }

  @Post('invoices/:id/issue')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Émettre la facture : numéro définitif, plus aucune modification possible',
  })
  issue(@Param('id') id: string, @CurrentAdmin() admin: AuthenticatedAdmin, @Req() req: Request) {
    return this.invoices.issue(id, actorOf(admin, req));
  }

  @Post('invoices/:id/credit-note')
  @ApiOperation({ summary: 'Annuler une facture émise par un avoir' })
  creditNote(
    @Param('id') id: string,
    @Body() body: ReasonDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.invoices.createCreditNote(id, body.reason, actorOf(admin, req));
  }

  @Get('invoices/:id/pdf')
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: 'Facture ou avoir au format PDF' })
  async pdf(@Param('id') id: string, @Res() response: Response): Promise<void> {
    const invoice = await this.invoices.get(id);
    sendPdf(
      response,
      invoice.number ?? `brouillon-${invoice.id}`,
      await this.invoices.renderPdf(id),
    );
  }

  @Post('invoices/:id/payments')
  @ApiOperation({ summary: 'Enregistrer un paiement reçu (comptant, virement, Interac, chèque…)' })
  recordPayment(
    @Param('id') id: string,
    @Body() body: RecordPaymentDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.invoices.recordPayment(id, body, actorOf(admin, req));
  }

  @Post('payments/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Annuler un paiement saisi par erreur' })
  cancelPayment(
    @Param('id') id: string,
    @Body() body: ReasonDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.invoices.cancelPayment(id, body.reason, actorOf(admin, req));
  }

  @Get('payments/provider')
  @ApiOperation({ summary: 'État du paiement en ligne (aucun prestataire configuré par défaut)' })
  providerStatus() {
    return {
      enabled: this.paymentProvider.enabled,
      name: this.paymentProvider.enabled ? this.paymentProvider.name : null,
      message: this.paymentProvider.enabled
        ? 'Le paiement en ligne est activé.'
        : 'Le paiement en ligne n’est pas activé. Les paiements reçus (comptant, virement, Interac, chèque) s’enregistrent à la main sur chaque facture.',
    };
  }
}
