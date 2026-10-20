import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination.js';
import { NotificationsService } from './notifications.service.js';

const STATUSES = ['PENDING', 'SENT', 'FAILED'] as const;

export class NotificationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];
}

@ApiTags('Administration — Courriels')
@ApiCookieAuth('chimi_session')
@Controller('admin/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Courriels envoyés, en attente ou en échec' })
  list(@Query() query: NotificationQueryDto) {
    return this.notifications.list(query);
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Relancer l’envoi d’un courriel' })
  retry(@Param('id') id: string): Promise<void> {
    return this.notifications.retry(id);
  }
}
