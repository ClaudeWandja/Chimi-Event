// Prépare les variables d'environnement des tests : la base de test remplace
// systématiquement la base de développement.
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export function loadTestEnv() {
  const rootEnvFile = resolve(import.meta.dirname, '../../../../.env');
  if (existsSync(rootEnvFile)) {
    process.loadEnvFile(rootEnvFile);
  }
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error(
      'DATABASE_URL_TEST est absent : les tests d’intégration refusent de tourner sur une autre base.',
    );
  }
  const devUrl = process.env.DATABASE_URL;
  if (devUrl && devUrl !== testUrl && new URL(devUrl).pathname === new URL(testUrl).pathname) {
    throw new Error('DATABASE_URL_TEST ne doit pas désigner la même base que DATABASE_URL.');
  }
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = testUrl;
  process.env.WEB_ORIGIN ??= 'http://localhost:5173';
  // Photos téléversées pendant les tests : dossier temporaire du système, jamais le stockage réel.
  process.env.UPLOAD_DIR = join(tmpdir(), 'chimi-events-test-uploads');
}
