import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { requestMeta } from '../../common/http.js';
import { Trim } from '../../common/validation/decorators.js';
import { CurrentAdmin } from '../auth/auth.decorators.js';
import { PASSWORD_MAX_LENGTH } from '../auth/password.service.js';
import type { AuthenticatedAdmin } from '../auth/session.service.js';
import { AdminsService } from './admins.service.js';

export class CreateAdminDto {
  @ApiProperty()
  @Trim()
  @IsEmail({}, { message: 'Saisissez une adresse e-mail valide.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Camille Tremblay' })
  @Trim()
  @IsString({ message: 'Saisissez le nom de la personne.' })
  @MinLength(2, { message: 'Saisissez le nom de la personne.' })
  @MaxLength(100)
  name!: string;

  @ApiProperty({ format: 'password', minLength: 12 })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}

export class SetAdminActiveDto {
  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;
}

@ApiTags('Administration — Comptes')
@ApiCookieAuth('chimi_session')
@Controller('admin/admins')
export class AdminsController {
  constructor(private readonly admins: AdminsService) {}

  @Get()
  @ApiOperation({ summary: 'Liste des comptes administrateurs' })
  list() {
    return this.admins.list();
  }

  @Post()
  @ApiOperation({ summary: 'Créer un compte administrateur' })
  create(
    @Body() body: CreateAdminDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.admins.create(body, {
      adminId: admin.id,
      ipAddress: requestMeta(request).ipAddress,
    });
  }

  @Patch(':id/active')
  @ApiOperation({ summary: 'Activer ou désactiver un compte (ses sessions sont fermées)' })
  setActive(
    @Param('id') id: string,
    @Body() body: SetAdminActiveDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.admins.setActive(id, body.isActive, {
      adminId: admin.id,
      ipAddress: requestMeta(request).ipAddress,
    });
  }
}
