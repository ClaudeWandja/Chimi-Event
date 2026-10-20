import { Injectable } from '@nestjs/common';
import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const argon2Async = promisify(argon2);

/** Paramètres argon2id recommandés par l'OWASP (19 Mio, 2 passes, 1 fil). */
const PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 } as const;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const b64 = (buffer: Buffer) => buffer.toString('base64').replace(/=+$/, '');

/**
 * Hachage des mots de passe avec argon2id (implémentation native de Node.js),
 * stocké au format standard PHC : $argon2id$v=19$m=…,t=…,p=…$sel$empreinte
 */
@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const hash = await argon2Async('argon2id', { message: password, nonce: salt, ...PARAMS });
    return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${b64(salt)}$${b64(hash)}`;
  }

  async verify(password: string, encoded: string): Promise<boolean> {
    const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/.exec(encoded);
    if (!match) return false;
    const [, memory, passes, parallelism, salt, expected] = match;
    const expectedBuffer = Buffer.from(expected!, 'base64');
    const actual = await argon2Async('argon2id', {
      message: password,
      nonce: Buffer.from(salt!, 'base64'),
      memory: Number(memory),
      passes: Number(passes),
      parallelism: Number(parallelism),
      tagLength: expectedBuffer.length,
    });
    return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
  }

  /** Règle simple et explicable : une longueur suffisante, sans contrainte de symboles. */
  validateStrength(password: string): string | null {
    if (password.length < PASSWORD_MIN_LENGTH) {
      return `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères. Une phrase de passe facile à retenir convient très bien.`;
    }
    if (password.length > PASSWORD_MAX_LENGTH) {
      return `Le mot de passe ne peut pas dépasser ${PASSWORD_MAX_LENGTH} caractères.`;
    }
    return null;
  }
}
