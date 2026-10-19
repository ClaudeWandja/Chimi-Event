import { validateEnv } from './env.js';

const base = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://user:pass@localhost:5433/db',
  WEB_ORIGIN: 'http://localhost:5173',
};

describe('validateEnv', () => {
  it('accepte une configuration de développement minimale', () => {
    const env = validateEnv(base);
    expect(env.API_PORT).toBe(3000);
    expect(env.COOKIE_SECRET).toBeUndefined();
  });

  it('convertit le port en nombre', () => {
    expect(validateEnv({ ...base, API_PORT: '4000' }).API_PORT).toBe(4000);
  });

  it('refuse une adresse de base de données invalide', () => {
    expect(() => validateEnv({ ...base, DATABASE_URL: 'pas-une-url' })).toThrow(/DATABASE_URL/);
  });

  it('exige un secret de cookie robuste en production', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(/COOKIE_SECRET/);
    expect(() =>
      validateEnv({ ...base, NODE_ENV: 'production', COOKIE_SECRET: 'trop-court' }),
    ).toThrow(/32 caractères/);
    expect(
      validateEnv({ ...base, NODE_ENV: 'production', COOKIE_SECRET: 'x'.repeat(48) }).NODE_ENV,
    ).toBe('production');
  });

  it('traite une valeur vide comme absente', () => {
    expect(validateEnv({ ...base, COOKIE_SECRET: '', SMTP_PORT: '' }).SMTP_PORT).toBeUndefined();
  });
});
