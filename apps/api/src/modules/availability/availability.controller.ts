import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import { Errors } from '../../common/errors/errors.js';
import { IsIsoDateOnly, Trim } from '../../common/validation/decorators.js';
import { Public } from '../auth/auth.decorators.js';
import { AvailabilityService } from './availability.service.js';

export class AvailabilityCheckItemDto {
  @ApiProperty()
  @IsString()
  @MaxLength(40)
  offeringId!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt({ message: 'La quantité doit être un nombre entier.' })
  @Min(1, { message: 'La quantité doit être d’au moins 1.' })
  @Max(100_000)
  quantity!: number;
}

export class AvailabilityCheckDto {
  @ApiProperty({ example: '2026-06-13' })
  @IsIsoDateOnly()
  startDate!: string;

  @ApiProperty({ example: '2026-06-13' })
  @IsIsoDateOnly()
  endDate!: string;

  @ApiProperty({ type: [AvailabilityCheckItemDto] })
  @ValidateNested({ each: true })
  @Type(() => AvailabilityCheckItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  items!: AvailabilityCheckItemDto[];
}

export class CalendarQueryDto {
  @ApiProperty()
  @IsString()
  offeringId!: string;

  @ApiProperty({ example: '2026-06-01' })
  @IsIsoDateOnly()
  from!: string;

  @ApiProperty({ example: '2026-06-30' })
  @IsIsoDateOnly()
  to!: string;
}

export class CreateBlockDto {
  @ApiPropertyOptional({ description: 'Vide = fermeture de toute l’entreprise', nullable: true })
  @IsOptional()
  @IsString()
  offeringId?: string | null;

  @ApiProperty()
  @IsIsoDateOnly()
  startDate!: string;

  @ApiProperty()
  @IsIsoDateOnly()
  endDate!: string;

  @ApiProperty({ example: 'Vacances annuelles' })
  @Trim()
  @IsString()
  @MinLength(2, { message: 'Indiquez la raison (ex. « Vacances »).' })
  @MaxLength(200)
  reason!: string;
}

export class BlocksQueryDto {
  @ApiPropertyOptional({ description: 'Seulement les périodes qui se terminent après cette date' })
  @IsOptional()
  @IsIsoDateOnly()
  from?: string;
}

@ApiTags('Site public')
@Controller('availability')
export class PublicAvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Public()
  @Post('check')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Disponibilité indicative (jamais de quantité exacte ; confirmée après échange téléphonique)',
  })
  check(@Body() body: AvailabilityCheckDto) {
    if (body.endDate < body.startDate) {
      throw Errors.badRequest('INVALID_DATES', 'La date de fin doit être après la date de début.');
    }
    return this.availability.publicCheck(
      body.items.map((item) => ({ ...item, startDate: body.startDate, endDate: body.endDate })),
    );
  }
}

@ApiTags('Administration — Disponibilités')
@ApiCookieAuth('chimi_session')
@Controller('admin')
export class AdminAvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get('availability/calendar')
  @ApiOperation({ summary: 'Calendrier d’un article : réservé, demandé et disponible par jour' })
  calendar(@Query() query: CalendarQueryDto) {
    return this.availability.calendar(query.offeringId, query.from, query.to);
  }

  @Get('availability/conflicts')
  @ApiOperation({ summary: 'Conflits de disponibilité à résoudre' })
  conflicts() {
    return this.availability.findConflicts();
  }

  @Get('availability-blocks')
  @ApiOperation({ summary: 'Périodes d’indisponibilité (fermetures, entretien)' })
  listBlocks(@Query() query: BlocksQueryDto) {
    return this.availability.listBlocks(query.from);
  }

  @Post('availability-blocks')
  @ApiOperation({ summary: 'Ajouter une période d’indisponibilité' })
  createBlock(@Body() body: CreateBlockDto) {
    return this.availability.createBlock(body);
  }

  @Delete('availability-blocks/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprimer une période d’indisponibilité' })
  deleteBlock(@Param('id') id: string): Promise<void> {
    return this.availability.deleteBlock(id);
  }
}
