import { OFFERING_TYPES, type OfferingType, PRICING_UNITS, type PricingUnit } from '@chimi/shared';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination.js';
import { Trim } from '../../common/validation/decorators.js';

const ITEM_STATUSES = ['AVAILABLE', 'MAINTENANCE', 'RETIRED'] as const;

// ───────────── Catégories ─────────────

export class CreateCategoryDto {
  @ApiProperty({ example: 'Mobilier' })
  @Trim()
  @IsString({ message: 'Saisissez le nom de la catégorie.' })
  @MinLength(2, { message: 'Le nom doit contenir au moins 2 caractères.' })
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}

// ───────────── Offres (services et matériel) ─────────────

export class CreateOfferingDto {
  @ApiProperty({
    enum: OFFERING_TYPES,
    description: 'RENTAL = matériel loué, SERVICE = prestation sur place',
  })
  @IsIn(OFFERING_TYPES, {
    message: 'Choisissez « Location de matériel » ou « Prestation sur place ».',
  })
  type!: OfferingType;

  @ApiProperty({ example: 'Chaise pliante blanche' })
  @Trim()
  @IsString({ message: 'Saisissez le nom.' })
  @MinLength(2, { message: 'Le nom doit contenir au moins 2 caractères.' })
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'Chaise en résine, confortable et facile à nettoyer.' })
  @Trim()
  @IsString({ message: 'Saisissez une courte description.' })
  @MinLength(5, { message: 'La description courte doit contenir au moins 5 caractères.' })
  @MaxLength(200)
  shortDescription!: string;

  @ApiProperty()
  @Trim()
  @IsString({ message: 'Saisissez une description.' })
  @MinLength(5, { message: 'La description doit contenir au moins 5 caractères.' })
  @MaxLength(5000)
  description!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @ApiPropertyOptional({
    description: 'Prix indicatif en cents ; vide si « sur devis »',
    example: 350,
    nullable: true,
  })
  @ValidateIf((dto: CreateOfferingDto) => dto.pricingUnit !== 'ON_QUOTE')
  @IsInt({ message: 'Indiquez un prix (en cents) ou choisissez « sur devis ».' })
  @Min(0, { message: 'Le prix ne peut pas être négatif.' })
  @Max(100_000_000)
  priceAmount?: number | null;

  @ApiProperty({ enum: PRICING_UNITS })
  @IsIn(PRICING_UNITS, { message: 'Choisissez une unité de prix.' })
  pricingUnit!: PricingUnit;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1, { message: 'La quantité minimale est d’au moins 1.' })
  minQuantity?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxQuantityPerRequest?: number | null;

  @ApiPropertyOptional({ example: 'Livraison possible dans un rayon de 50 km.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  bookingConditions?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({ description: 'Matériel : quantité totale possédée' })
  @ValidateIf((dto: CreateOfferingDto) => dto.type === 'RENTAL')
  @IsInt({ message: 'Indiquez la quantité totale en stock.' })
  @Min(0, { message: 'Le stock ne peut pas être négatif.' })
  @Max(1_000_000)
  stockQuantity?: number;

  @ApiPropertyOptional({ enum: ITEM_STATUSES })
  @IsOptional()
  @IsIn(ITEM_STATUSES)
  itemStatus?: (typeof ITEM_STATUSES)[number];

  @ApiPropertyOptional({
    description: 'Matériel : jours bloqués avant et après (livraison, nettoyage)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  turnaroundDays?: number;

  @ApiPropertyOptional({ description: 'Prestation : nombre d’événements possibles le même jour' })
  @ValidateIf((dto: CreateOfferingDto) => dto.type === 'SERVICE')
  @IsInt({ message: 'Indiquez combien d’événements peuvent être servis le même jour.' })
  @Min(1, { message: 'La capacité doit être d’au moins 1 événement par jour.' })
  @Max(1000)
  dailyCapacity?: number;

  @ApiPropertyOptional({
    description: 'Prestation : jours de préparation/installation avant l’événement',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  setupDays?: number;

  @ApiPropertyOptional({ description: 'Prestation : jours de démontage après l’événement' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  teardownDays?: number;

  @ApiPropertyOptional({ description: 'Délai minimal (jours) entre la demande et l’événement' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  leadTimeDays?: number;
}

export class UpdateOfferingDto extends PartialType(CreateOfferingDto) {}

export class PhotoUpdateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  altText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

/** Champs texte validés lors de l'ajout d'une photo (le fichier lui-même est lu par multer). */
export class PhotoUploadDto {
  @ApiProperty({ description: 'Description de la photo (accessibilité)' })
  @Trim()
  @IsString({ message: 'Décrivez la photo en quelques mots (utile aux personnes malvoyantes).' })
  @MinLength(3, {
    message: 'Décrivez la photo en quelques mots (utile aux personnes malvoyantes).',
  })
  @MaxLength(200)
  altText!: string;
}

// ───────────── Recherche ─────────────

const toBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class PublicOfferingQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Recherche dans le nom et la description' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'Identifiant lisible de la catégorie' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ enum: OFFERING_TYPES })
  @IsOptional()
  @IsIn(OFFERING_TYPES)
  type?: OfferingType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  featured?: boolean;
}

export class AdminOfferingQueryDto extends PublicOfferingQueryDto {
  @ApiPropertyOptional({ description: 'Filtrer par état : actif ou désactivé' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: ITEM_STATUSES })
  @IsOptional()
  @IsIn(ITEM_STATUSES)
  itemStatus?: (typeof ITEM_STATUSES)[number];

  @ApiPropertyOptional({ description: 'Date de référence pour la quantité engagée (AAAA-MM-JJ)' })
  @IsOptional()
  @Type(() => String)
  @IsString()
  date?: string;
}

/** Schéma affiché dans la documentation Swagger (fichier + description). Non utilisé pour la validation. */
export class PhotoUploadSchema extends PhotoUploadDto {
  @ApiProperty({ type: 'string', format: 'binary' })
  file!: unknown;
}
