import { BOOKING_STATUSES, type BookingStatus } from '@chimi/shared';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination.js';
import { IsIsoDateOnly, Trim } from '../../common/validation/decorators.js';

const CONTACT_CHANNELS = ['PHONE', 'EMAIL', 'IN_PERSON', 'OTHER'] as const;
const CONTACT_OUTCOMES = ['REACHED', 'NO_ANSWER', 'LEFT_MESSAGE'] as const;

export class CustomerContactDto {
  @ApiProperty({ example: 'Camille Tremblay' })
  @Trim()
  @IsString({ message: 'Indiquez votre nom.' })
  @MinLength(2, { message: 'Indiquez votre nom complet.' })
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: 'camille@example.com' })
  @Trim()
  @IsEmail({}, { message: 'Indiquez une adresse e-mail valide (ex. nom@exemple.com).' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: '514 555-1234', description: 'Nous vous appellerons pour confirmer.' })
  @Trim()
  @IsString({ message: 'Indiquez un numéro de téléphone.' })
  @Matches(/^[+()\d\s.-]{7,25}(\s*(poste|ext\.?|x)\s*\d+)?$/i, {
    message: 'Indiquez un numéro de téléphone valide (ex. 514 555-1234).',
  })
  phone!: string;

  @ApiPropertyOptional({ example: 'Entreprise ABC' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  organization?: string;
}

export class EventDetailsDto {
  @ApiProperty({ example: 'Mariage' })
  @Trim()
  @IsString({ message: 'Indiquez le type d’événement.' })
  @MinLength(2, { message: 'Indiquez le type d’événement.' })
  @MaxLength(80)
  type!: string;

  @ApiProperty({ example: '2026-06-13' })
  @IsIsoDateOnly({ message: 'Choisissez la date de début de l’événement.' })
  startDate!: string;

  @ApiProperty({ example: '2026-06-13' })
  @IsIsoDateOnly({ message: 'Choisissez la date de fin de l’événement.' })
  endDate!: string;

  @ApiPropertyOptional({ example: 'Salle Les Érables' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  venueName?: string;

  @ApiPropertyOptional({ example: '123, rue Principale' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(250)
  venueAddress?: string;

  @ApiProperty({ example: 'Montréal' })
  @Trim()
  @IsString({ message: 'Indiquez la ville de l’événement.' })
  @MinLength(2, { message: 'Indiquez la ville de l’événement.' })
  @MaxLength(80)
  venueCity!: string;

  @ApiPropertyOptional({ example: 120 })
  @IsOptional()
  @IsInt({ message: 'Le nombre d’invités doit être un nombre entier.' })
  @Min(1)
  @Max(100_000)
  guestCount?: number;
}

export class RequestItemDto {
  @ApiProperty()
  @IsString()
  @MaxLength(40)
  offeringId!: string;

  @ApiProperty({ minimum: 1, example: 100 })
  @IsInt({ message: 'La quantité doit être un nombre entier.' })
  @Min(1, { message: 'La quantité doit être d’au moins 1.' })
  @Max(100_000)
  quantity!: number;

  @ApiPropertyOptional({ example: 'Housses blanches si possible' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateBookingRequestDto {
  @ApiProperty({ type: CustomerContactDto })
  @ValidateNested()
  @Type(() => CustomerContactDto)
  customer!: CustomerContactDto;

  @ApiProperty({ type: EventDetailsDto })
  @ValidateNested()
  @Type(() => EventDetailsDto)
  event!: EventDetailsDto;

  @ApiProperty({ type: [RequestItemDto] })
  @ValidateNested({ each: true })
  @Type(() => RequestItemDto)
  @ArrayMinSize(1, { message: 'Ajoutez au moins une prestation à votre demande.' })
  @ArrayMaxSize(50, { message: 'Une demande peut contenir au maximum 50 prestations.' })
  items!: RequestItemDto[];

  @ApiPropertyOptional({ description: 'Besoins particuliers' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(3000)
  message?: string;

  @ApiProperty({
    description: 'Consentement à l’utilisation des renseignements pour traiter la demande (Loi 25)',
  })
  @Equals(true, {
    message:
      'Pour envoyer votre demande, acceptez que nous utilisions vos coordonnées pour la traiter.',
  })
  consent!: boolean;

  @ApiPropertyOptional({ description: 'Champ invisible anti-robots : doit rester vide' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}

export class TrackingLookupDto {
  @ApiProperty({ example: 'CHM-7KQ2-9XHD' })
  @Trim()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toUpperCase() : value,
  )
  @IsString({ message: 'Indiquez la référence de votre demande.' })
  @MaxLength(20)
  reference!: string;

  @ApiProperty()
  @Trim()
  @IsEmail({}, { message: 'Indiquez l’adresse e-mail utilisée pour la demande.' })
  @MaxLength(254)
  email!: string;
}

// ───────────── Administration ─────────────

const toList = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    : value;

export class BookingRequestQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Un ou plusieurs statuts séparés par des virgules',
    example: 'PENDING_REVIEW,TO_CONTACT',
  })
  @IsOptional()
  @Transform(toList)
  @IsIn(BOOKING_STATUSES, { each: true })
  status?: BookingStatus[];

  @ApiPropertyOptional({ description: 'Référence, nom, e-mail ou téléphone du client' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'Événements à partir de cette date' })
  @IsOptional()
  @IsIsoDateOnly()
  from?: string;

  @ApiPropertyOptional({ description: 'Événements jusqu’à cette date' })
  @IsOptional()
  @IsIsoDateOnly()
  to?: string;

  @ApiPropertyOptional({ enum: ['submitted', 'event'], default: 'submitted' })
  @IsOptional()
  @IsIn(['submitted', 'event'])
  sort?: 'submitted' | 'event';
}

export class UpdateBookingRequestDto {
  @ApiProperty({
    description: 'Version lue avant modification (protection contre les modifications simultanées)',
  })
  @IsInt()
  @Min(0)
  version!: number;

  @ApiPropertyOptional({ type: EventDetailsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => EventDetailsDto)
  event?: EventDetailsDto;

  @ApiPropertyOptional({ type: [RequestItemDto] })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => RequestItemDto)
  @ArrayMinSize(1, { message: 'Une demande doit contenir au moins une prestation.' })
  @ArrayMaxSize(50)
  items?: RequestItemDto[];

  @ApiPropertyOptional({ description: 'Notes internes (jamais visibles par le client)' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  internalNotes?: string;
}

export class ChangeStatusDto {
  @ApiProperty({ enum: BOOKING_STATUSES })
  @IsIn(BOOKING_STATUSES, { message: 'Statut inconnu.' })
  toStatus!: BookingStatus;

  @ApiProperty()
  @IsInt()
  @Min(0)
  version!: number;

  @ApiPropertyOptional({
    description: 'Motif (obligatoire pour refuser ou annuler) ou message au client',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({
    description: 'Obligatoire pour confirmer : détails vérifiés par téléphone',
  })
  @IsOptional()
  @IsBoolean()
  phoneConfirmed?: boolean;

  @ApiPropertyOptional({ default: true, description: 'Prévenir le client par courriel' })
  @IsOptional()
  @IsBoolean()
  notifyCustomer?: boolean;
}

export class ContactLogDto {
  @ApiProperty({ enum: CONTACT_CHANNELS })
  @IsIn(CONTACT_CHANNELS)
  channel!: (typeof CONTACT_CHANNELS)[number];

  @ApiProperty({ enum: CONTACT_OUTCOMES })
  @IsIn(CONTACT_OUTCOMES)
  outcome!: (typeof CONTACT_OUTCOMES)[number];

  @ApiPropertyOptional({ example: 'Client rappelé, souhaite 20 chaises de plus.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
