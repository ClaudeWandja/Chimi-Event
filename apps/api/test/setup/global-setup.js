// Exécuté une fois avant les tests d'intégration : applique les migrations sur la base de test.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { loadTestEnv } from './load-test-env.js';

export default function globalSetup() {
  loadTestEnv();
  const prismaCli = resolve(import.meta.dirname, '../../../../node_modules/prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: resolve(import.meta.dirname, '../..'),
    env: process.env,
    stdio: 'pipe',
  });
}
