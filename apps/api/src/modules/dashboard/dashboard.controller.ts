import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { DashboardService } from './dashboard.service.js';

export class StatisticsQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 24,
    default: 12,
    description: 'Nombre de mois affichés',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  months = 12;
}

@ApiTags('Administration — Tableau de bord')
@ApiCookieAuth('chimi_session')
@Controller('admin')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('dashboard')
  @ApiOperation({
    summary: 'À faire aujourd’hui, événements à venir, conflits et activité du mois',
  })
  overview() {
    return this.dashboard.overview();
  }

  @Get('statistics')
  @ApiOperation({ summary: 'Statistiques mensuelles (demandes, réservations, montants facturés)' })
  statistics(@Query() query: StatisticsQueryDto) {
    return this.dashboard.statistics(query.months);
  }
}
