import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsISO4217CurrencyCode,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
  registerDecorator,
} from 'class-validator';
import { Trim } from '../../common/validation/decorators.js';

function IsTimeZone(): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'isTimeZone',
      target: target.constructor,
      propertyName: propertyName.toString(),
      options: { message: 'Fuseau horaire inconnu (ex. America/Toronto).' },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          try {
            new Intl.DateTimeFormat('fr-CA', { timeZone: value });
            return true;
          } catch {
            return false;
          }
        },
      },
    });
  };
}

export class UpdateSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  businessName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  legalName?: string;

  @ApiPropertyOptional({ description: 'Adresse, une ligne par élément' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  addressLines?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsUrl({}, { message: 'Adresse de site web invalide.' })
  website?: string;

  @ApiPropertyOptional({ example: 'NEQ 1234567890' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300)
  legalIdentifiers?: string;

  @ApiPropertyOptional({ example: 'CAD' })
  @IsOptional()
  @IsISO4217CurrencyCode({ message: 'Code de devise inconnu (ex. CAD).' })
  currency?: string;

  @ApiPropertyOptional({ example: 'America/Toronto' })
  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  quoteValidityDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  invoicePaymentTermsDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  quoteTerms?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  invoiceFooter?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  notifyEmail?: string;

  @ApiPropertyOptional({ description: 'Mois de conservation avant anonymisation (Loi 25)' })
  @IsOptional()
  @IsInt()
  @Min(6)
  @Max(120)
  dataRetentionMonths?: number;
}

export class TaxRateDto {
  @ApiPropertyOptional({ example: 'TPS' })
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  label?: string;

  @ApiPropertyOptional({ description: 'Taux en millionièmes (9,975 % = 99750)', example: 99750 })
  @IsOptional()
  @IsInt({ message: 'Le taux doit être un nombre entier de millionièmes.' })
  @Min(0)
  @Max(1_000_000)
  ratePerMillion?: number;

  @ApiPropertyOptional({ example: '123456789 RT0001' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(40)
  registrationNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateTaxRateDto {
  @ApiProperty({ example: 'TVH' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  code!: string;

  @ApiProperty({ example: 'TVH' })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  label!: string;

  @ApiProperty({ description: 'Taux en millionièmes (13 % = 130000)', example: 130000 })
  @IsInt({ message: 'Le taux doit être un nombre entier de millionièmes.' })
  @Min(0)
  @Max(1_000_000)
  ratePerMillion!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(40)
  registrationNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
