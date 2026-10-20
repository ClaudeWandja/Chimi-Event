import { Body, Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { requestMeta } from '../../common/http.js';
import { PaginationQueryDto } from '../../common/pagination.js';
import { Trim } from '../../common/validation/decorators.js';
import { CurrentAdmin } from '../auth/auth.decorators.js';
import type { AuthenticatedAdmin } from '../auth/session.service.js';
import { CustomersService } from './customers.service.js';

export class CustomerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Nom, e-mail, téléphone ou organisation' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class UpdateCustomerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  organization?: string;

  @ApiPropertyOptional({ description: 'Notes internes (jamais visibles par le client)' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  internalNotes?: string;
}

@ApiTags('Administration — Clients')
@ApiCookieAuth('chimi_session')
@Controller('admin/customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({ summary: 'Rechercher un client' })
  list(@Query() query: CustomerQueryDto) {
    return this.customers.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Fiche client : coordonnées, demandes et échanges' })
  get(@Param('id') id: string) {
    return this.customers.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier les coordonnées ou les notes d’un client' })
  update(
    @Param('id') id: string,
    @Body() body: UpdateCustomerDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() request: Request,
  ) {
    return this.customers.update(id, body, {
      adminId: admin.id,
      ipAddress: requestMeta(request).ipAddress,
    });
  }
}
