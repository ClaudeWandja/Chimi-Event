import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { requestMeta } from '../../common/http.js';
import { CurrentAdmin, Public } from '../auth/auth.decorators.js';
import type { AuthenticatedAdmin } from '../auth/session.service.js';
import {
  BookingRequestQueryDto,
  ChangeStatusDto,
  ContactLogDto,
  CreateBookingRequestDto,
  TrackingLookupDto,
  UpdateBookingRequestDto,
} from './booking-requests.dto.js';
import { BookingRequestsService } from './booking-requests.service.js';

const actorOf = (admin: AuthenticatedAdmin, request: Request) => ({
  adminId: admin.id,
  ipAddress: requestMeta(request).ipAddress,
});

@ApiTags('Site public')
@Controller()
export class PublicBookingRequestsController {
  constructor(private readonly bookings: BookingRequestsService) {}

  @Public()
  @Post('booking-requests')
  // Protection contre les envois massifs : 10 demandes par heure et par adresse IP.
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @ApiOperation({
    summary:
      'Envoyer une demande de réservation (sans compte). Elle devra être validée par l’entreprise.',
  })
  @ApiCreatedResponse({ description: 'Demande enregistrée « En attente de validation »' })
  create(@Body() body: CreateBookingRequestDto, @Req() request: Request) {
    return this.bookings.createPublic(body, requestMeta(request));
  }

  @Public()
  @Get('tracking/:token')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Suivi d’une demande par le lien secret reçu par courriel' })
  @ApiNotFoundResponse({ description: 'Lien invalide' })
  track(@Param('token') token: string) {
    return this.bookings.trackByToken(token);
  }

  @Public()
  @Post('tracking/lookup')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Suivi d’une demande par sa référence et l’adresse e-mail du client' })
  @ApiNotFoundResponse({
    description: 'Aucune demande ne correspond (réponse identique dans tous les cas)',
  })
  lookup(@Body() body: TrackingLookupDto) {
    return this.bookings.trackByReference(body.reference, body.email);
  }
}

@ApiTags('Administration — Demandes et réservations')
@ApiCookieAuth('chimi_session')
@Controller('admin')
export class AdminBookingRequestsController {
  constructor(private readonly bookings: BookingRequestsService) {}

  @Get('booking-requests')
  @ApiOperation({ summary: 'Demandes reçues (filtres par statut, dates, recherche)' })
  list(@Query() query: BookingRequestQueryDto) {
    return this.bookings.list(query);
  }

  @Get('reservations')
  @ApiOperation({
    summary: 'Réservations : demandes confirmées ou terminées, par date d’événement',
  })
  reservations(@Query() query: BookingRequestQueryDto) {
    return this.bookings.list({
      ...query,
      status: query.status?.length ? query.status : ['CONFIRMED', 'COMPLETED'],
      sort: query.sort ?? 'event',
    });
  }

  @Get('booking-requests/:id')
  @ApiOperation({
    summary: 'Fiche complète d’une demande : client, prestations, disponibilités, historique',
  })
  get(@Param('id') id: string) {
    return this.bookings.getDetail(id);
  }

  @Patch('booking-requests/:id')
  @ApiOperation({ summary: 'Modifier une demande (dates, lieu, prestations, notes internes)' })
  update(
    @Param('id') id: string,
    @Body() body: UpdateBookingRequestDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.bookings.update(id, body, actorOf(admin, request));
  }

  @Post('booking-requests/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Changer le statut (confirmer, refuser, annuler…) avec contrôle des disponibilités',
  })
  changeStatus(
    @Param('id') id: string,
    @Body() body: ChangeStatusDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.bookings.changeStatus(id, body, actorOf(admin, request));
  }

  @Post('booking-requests/:id/contacts')
  @ApiOperation({ summary: 'Noter un échange avec le client (appel, courriel…)' })
  addContact(
    @Param('id') id: string,
    @Body() body: ContactLogDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.bookings.addContact(id, body, actorOf(admin, request));
  }
}
