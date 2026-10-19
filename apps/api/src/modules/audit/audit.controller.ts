import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination.js';
import { AuditService } from './audit.service.js';

export class AuditQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'BookingRequest' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  entityType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  entityId?: string;
}

@ApiTags('Administration — Journal des opérations')
@ApiCookieAuth('chimi_session')
@Controller('admin/audit-log')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @ApiOperation({ summary: 'Historique des opérations administratives importantes' })
  list(@Query() query: AuditQueryDto) {
    return this.audit.list(query);
  }
}
