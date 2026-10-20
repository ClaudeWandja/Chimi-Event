import { Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { requestMeta } from '../../common/http.js';
import { CurrentAdmin } from '../auth/auth.decorators.js';
import type { AuthenticatedAdmin } from '../auth/session.service.js';
import { PrivacyService } from './privacy.service.js';

@ApiTags('Administration — Protection des renseignements personnels')
@ApiCookieAuth('chimi_session')
@Controller('admin')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get('privacy')
  @ApiOperation({ summary: 'Durée de conservation et demandes à anonymiser (Loi 25)' })
  preview() {
    return this.privacy.preview();
  }

  @Post('privacy/anonymize')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Anonymiser maintenant les demandes dont la durée de conservation est dépassée',
  })
  anonymize(@CurrentAdmin() admin: AuthenticatedAdmin, @Req() request: Request) {
    return this.privacy.anonymizeExpired({
      adminId: admin.id,
      ipAddress: requestMeta(request).ipAddress,
    });
  }

  @Post('customers/:id/anonymize')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Effacer les renseignements personnels d’un client (sur sa demande)' })
  anonymizeCustomer(
    @Param('id') id: string,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.privacy.anonymizeCustomer(id, {
      adminId: admin.id,
      ipAddress: requestMeta(request).ipAddress,
    });
  }
}
