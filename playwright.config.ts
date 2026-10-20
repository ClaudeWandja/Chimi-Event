import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

/**
 * Tests de bout en bout : site public + administration dans un vrai navigateur,
 * contre l'API compilée et une base PostgreSQL dédiée (chimi_e2e), réinitialisée à chaque exécution.
 * Lancement : npm run test:e2e (construit le projet puis exécute les tests).
 */
if (existsSync('.env')) process.loadEnvFile('.env');

const e2eDatabase = process.env['DATABASE_URL_E2E'];
if (!e2eDatabase) throw new Error('DATABASE_URL_E2E est absent (voir .env.example).');

const API_PORT = 3100;
const WEB_PORT = 4173;
const WEB_URL = `http://localhost:${WEB_PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : [['list']],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: WEB_URL,
    locale: 'fr-CA',
    timezoneId: 'America/Toronto',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'connexion', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: 'tests/e2e/.auth/admin.json' },
      dependencies: ['connexion'],
    },
  ],
  webServer: [
    {
      // API compilée, sur la base de test e2e, sans envoi de courriels ni tâche automatique.
      command: 'node apps/api/dist/src/main.js',
      url: `http://localhost:${API_PORT}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'development',
        DATABASE_URL: e2eDatabase,
        API_PORT: String(API_PORT),
        WEB_ORIGIN: WEB_URL,
        PUBLIC_WEB_URL: WEB_URL,
        NOTIFICATIONS_WORKER: 'false',
        PRIVACY_AUTO_ANONYMIZE: 'false',
        SMTP_HOST: '',
        UPLOAD_DIR: 'apps/api/storage/e2e-uploads',
      },
    },
    {
      // Site construit pour la production, servi par Vite avec relais /api vers l'API de test.
      command: `npm run preview -w @chimi/web -- --port ${WEB_PORT} --strictPort`,
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_DEV_API_PROXY: `http://localhost:${API_PORT}` },
    },
  ],
});
