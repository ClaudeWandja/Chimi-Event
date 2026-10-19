import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { requestMeta } from '../../common/http.js';
import { CurrentAdmin, Public } from '../auth/auth.decorators.js';
import type { AuthenticatedAdmin } from '../auth/session.service.js';
import { CreateTaxRateDto, TaxRateDto, UpdateSettingsDto } from './settings.dto.js';
import { SettingsService } from './settings.service.js';

@ApiTags('Site public')
@Controller('settings')
export class PublicSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get('public')
  @ApiOperation({ summary: 'Coordonnées publiques de l’entreprise, devise et taxes affichées' })
  getPublic() {
    return this.settings.getPublic();
  }
}

@ApiTags('Administration — Paramètres')
@ApiCookieAuth('chimi_session')
@Controller('admin')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('settings')
  @ApiOperation({ summary: 'Paramètres de l’entreprise' })
  get() {
    return this.settings.get();
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Modifier les paramètres de l’entreprise' })
  update(
    @Body() body: UpdateSettingsDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.settings.update(body, {
      adminId: admin.id,
      ipAddress: requestMeta(request).ipAddress,
    });
  }

  @Get('tax-rates')
  @ApiOperation({ summary: 'Taxes (TPS, TVQ…)' })
  listTaxRates() {
    return this.settings.listTaxRates();
  }

  @Post('tax-rates')
  @ApiOperation({ summary: 'Ajouter une taxe' })
  createTaxRate(
    @Body() body: CreateTaxRateDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.settings.createTaxRate(body, {
      adminId: admin.id,
      ipAddress: requestMeta(request).ipAddress,
    });
  }

  @Patch('tax-rates/:id')
  @ApiOperation({ summary: 'Modifier une taxe (taux, numéro d’inscription, activation)' })
  updateTaxRate(
    @Param('id') id: string,
    @Body() body: TaxRateDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.settings.updateTaxRate(id, body, {
      adminId: admin.id,
      ipAddress: requestMeta(request).ipAddress,
    });
  }
}
