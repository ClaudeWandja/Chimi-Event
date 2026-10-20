import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { plainToInstance, Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

/**
 * Variables d'environnement acceptées par l'API.
 * L'application refuse de démarrer si une valeur est absente ou invalide.
 */
export class EnvironmentVariables {
  @IsIn(NODE_ENVS)
  NODE_ENV: NodeEnv = 'development';

  @IsUrl({ protocols: ['postgresql', 'postgres'], require_protocol: true, require_tld: false })
  DATABASE_URL!: string;

  @Transform(({ value }) => (value === undefined ? 3000 : Number(value)))
  @IsInt()
  @Min(1)
  @Max(65535)
  API_PORT = 3000;

  /** Origine(s) autorisée(s) par CORS, séparées par des virgules. */
  @IsString()
  WEB_ORIGIN!: string;

  /** Obligatoire et robuste en production ; facultatif en développement et en test. */
  @ValidateIf((env: EnvironmentVariables) => env.NODE_ENV === 'production' || !!env.COOKIE_SECRET)
  @IsString()
  @MinLength(32, { message: 'COOKIE_SECRET doit contenir au moins 32 caractères.' })
  COOKIE_SECRET?: string;

  @IsOptional()
  @IsString()
  SMTP_HOST?: string;

  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt()
  SMTP_PORT?: number;

  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @IsOptional()
  @IsString()
  SMTP_PASSWORD?: string;

  @IsOptional()
  @IsString()
  MAIL_FROM?: string;

  @IsOptional()
  @IsEmail()
  ADMIN_NOTIFY_EMAIL?: string;

  /** Adresse publique du site, utilisée dans les liens des courriels (suivi de demande). */
  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  PUBLIC_WEB_URL?: string;

  /** Envoi automatique des courriels en file d'attente (désactivé pendant les tests). */
  @IsOptional()
  @IsIn(['true', 'false'])
  NOTIFICATIONS_WORKER?: 'true' | 'false';

  /** Anonymisation automatique quotidienne des demandes expirées (Loi 25). « false » pour la désactiver. */
  @IsOptional()
  @IsIn(['true', 'false'])
  PRIVACY_AUTO_ANONYMIZE?: 'true' | 'false';

  /**
   * Nombre de proxys (hébergeur, répartiteur de charge) devant l'API. Indispensable en production
   * derrière un proxy HTTPS : sans lui, tous les visiteurs ont la même adresse IP et partagent
   * les limites de tentatives (connexion, envoi de demandes).
   */
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  @Max(5)
  TRUST_PROXY?: number;

  /** Dossier de stockage des photos téléversées. */
  @IsOptional()
  @IsString()
  UPLOAD_DIR?: string;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  // Une chaîne vide dans .env équivaut à une variable absente.
  const cleaned = Object.fromEntries(Object.entries(config).filter(([, value]) => value !== ''));
  const env = plainToInstance(EnvironmentVariables, cleaned, { enableImplicitConversion: false });
  const errors = validateSync(env, { skipMissingProperties: false, whitelist: false });
  if (errors.length > 0) {
    const details = errors
      .map(
        (error) => `  - ${error.property} : ${Object.values(error.constraints ?? {}).join(', ')}`,
      )
      .join('\n');
    throw new Error(
      `Configuration invalide. Corrigez le fichier .env ou l'environnement :\n${details}`,
    );
  }
  return env;
}

/** Cherche le fichier .env en remontant depuis le dossier courant (racine du monorepo). */
export function findEnvFile(startDir = process.cwd()): string | undefined {
  let dir = resolve(startDir);
  for (;;) {
    const candidate = join(dir, '.env');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}
