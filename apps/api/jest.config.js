// Tests unitaires : rapides, sans base de données (fichiers *.spec.ts à côté du code).
// NestJS 12 étant distribué en modules ES, Jest est lancé avec --experimental-vm-modules
// (voir le script "test" du package.json).

/** @type {import('jest').Config} */
export const baseConfig = {
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  moduleNameMapper: {
    // Les imports relatifs s'écrivent avec l'extension .js (résolution ESM de Node).
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.ts$': [
      '@swc/jest',
      {
        jsc: {
          target: 'es2023',
          parser: { syntax: 'typescript', decorators: true },
          transform: { legacyDecorator: true, decoratorMetadata: true },
        },
        module: { type: 'es6' },
      },
    ],
  },
};

export default {
  ...baseConfig,
  rootDir: '.',
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  setupFiles: ['<rootDir>/test/setup/preload-nest.js'],
};
