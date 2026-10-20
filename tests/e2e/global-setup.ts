import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

/** Avant les tests : migrations puis jeu de données connu sur la base chimi_e2e. */
export default function globalSetup(): void {
  const env = { ...process.env, DATABASE_URL: process.env['DATABASE_URL_E2E'] ?? '' };
  const api = resolve('apps/api');
  execFileSync(
    process.execPath,
    [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
    {
      cwd: api,
      env,
      stdio: 'pipe',
    },
  );
  execFileSync(process.execPath, [resolve('node_modules/tsx/dist/cli.mjs'), 'prisma/seed/e2e.ts'], {
    cwd: api,
    env,
    stdio: 'inherit',
  });
}
