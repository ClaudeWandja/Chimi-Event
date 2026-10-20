import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsIsoDateOnly, Trim } from '../../common/validation/decorators.js';

export const DISCOUNT_TYPES = ['NONE', 'PERCENT', 'AMOUNT'] as const;

export class DocumentLineDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  offeringId?: string | null;

  @ApiProperty({ example: 'Chaise pliante blanche — location 2 jours' })
  @Trim()
  @IsString({ message: 'Décrivez la ligne.' })
  @MinLength(1, { message: 'Décrivez la ligne.' })
  @MaxLength(300)
  description!: string;

  @ApiProperty({ example: 100 })
  @IsInt({ message: 'La quantité doit être un nombre entier.' })
  @Min(0)
  @Max(100_000)
  quantity!: number;

  @ApiProperty({ description: 'Prix unitaire en cents', example: 700 })
  @IsInt({ message: 'Le prix doit être un montant en cents (nombre entier).' })
  @Min(0, { message: 'Le prix ne peut pas être négatif.' })
  @Max(100_000_000)
  unitPrice!: number;
}

export class UpdateDocumentDto {
  @ApiPropertyOptional({ type: [DocumentLineDto] })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => DocumentLineDto)
  @ArrayMinSize(1, { message: 'Un document doit contenir au moins une ligne.' })
  @ArrayMaxSize(100)
  lines?: DocumentLineDto[];

  @ApiPropertyOptional({ enum: DISCOUNT_TYPES })
  @IsOptional()
  @IsIn(DISCOUNT_TYPES)
  discountType?: (typeof DISCOUNT_TYPES)[number];

  @ApiPropertyOptional({ description: 'PERCENT : points de base (1000 = 10 %). AMOUNT : cents.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  discountValue?: number;

  @ApiPropertyOptional({ description: 'Notes visibles sur le document' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(3000)
  notes?: string;
}

export class UpdateQuoteDto extends UpdateDocumentDto {
  @ApiPropertyOptional({ example: '2026-07-15' })
  @IsOptional()
  @IsIsoDateOnly()
  validUntil?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  terms?: string;
}

export class CreateInvoiceDto {
  @ApiProperty()
  @IsString()
  bookingRequestId!: string;

  @ApiPropertyOptional({
    description: 'Devis accepté à facturer (sinon : prestations de la réservation)',
  })
  @IsOptional()
  @IsString()
  quoteId?: string;
}

export class ReasonDto {
  @ApiProperty({ example: 'Erreur sur la quantité de chaises' })
  @Trim()
  @IsString({ message: 'Indiquez la raison.' })
  @MinLength(3, { message: 'Indiquez la raison.' })
  @MaxLength(1000)
  reason!: string;
}

export const MANUAL_METHODS = [
  'CASH',
  'BANK_TRANSFER',
  'INTERAC',
  'CHECK',
  'CARD_TERMINAL',
  'OTHER',
] as const;

export class RecordPaymentDto {
  @ApiProperty({ description: 'Montant reçu en cents', example: 50_000 })
  @IsInt({ message: 'Le montant doit être en cents (nombre entier).' })
  @Min(1, { message: 'Le montant doit être supérieur à 0.' })
  @Max(100_000_000)
  amount!: number;

  @ApiProperty({ enum: MANUAL_METHODS })
  @IsIn(MANUAL_METHODS, { message: 'Choisissez le moyen de paiement.' })
  method!: (typeof MANUAL_METHODS)[number];

  @ApiProperty({ example: '2026-06-01' })
  @IsIsoDateOnly({ message: 'Indiquez la date de réception du paiement.' })
  receivedOn!: string;

  @ApiPropertyOptional({ example: 'Virement Interac reçu, réf. 1234' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  note?: string;
}
