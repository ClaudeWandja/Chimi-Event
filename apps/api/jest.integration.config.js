// Tests d'intégration et de bout en bout de l'API : exécutés sur la base de test isolée
// (DATABASE_URL_TEST), jamais sur la base de développement.
import { baseConfig } from './jest.config.js';

/** @type {import('jest').Config} */
export default {
  ...baseConfig,
  rootDir: '.',
  testMatch: ['<rootDir>/test/**/*.e2e-spec.ts', '<rootDir>/test/**/*.int-spec.ts'],
  globalSetup: '<rootDir>/test/setup/global-setup.js',
  setupFiles: ['<rootDir>/test/setup/preload-nest.js', '<rootDir>/test/setup/env.js'],
  testTimeout: 30000,
};
