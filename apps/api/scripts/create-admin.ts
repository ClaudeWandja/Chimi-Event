/**
 * Création sécurisée d'un compte administrateur (premier compte ou compte de secours).
 *
 *   Développement : npm run admin:create -w @chimi/api
 *   Production    : node dist/scripts/create-admin.js   (après npm run build)
 *
 * Le mot de passe est saisi de façon masquée : il n'apparaît ni à l'écran,
 * ni dans l'historique du terminal, ni dans une variable d'environnement.
 */
import { normalizeEmail } from '@chimi/shared';
import { PrismaPg } from '@prisma/adapter-pg';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { findEnvFile } from '../src/config/env.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PasswordService } from '../src/modules/auth/password.service.js';

async function askHidden(question: string): Promise<string> {
  stdout.write(question);
  stdin.setRawMode?.(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    // Un collage (gestionnaire de mots de passe) arrive en un seul bloc : on traite caractère par caractère.
    const onData = (chunk: string) => {
      for (const char of chunk) {
        switch (char) {
          case '\r':
          case '\n':
          case '\u0004':
            stdin.setRawMode?.(false);
            stdin.pause();
            stdin.off('data', onData);
            stdout.write('\n');
            resolve(value);
            return;
          case '\u0003':
            stdin.setRawMode?.(false);
            stdin.off('data', onData);
            reject(new Error('Création annulée.'));
            return;
          case '\u007f':
          case '\b':
            value = value.slice(0, -1);
            break;
          default:
            value += char;
        }
      }
    };
    stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  if (!stdin.isTTY) {
    throw new Error(
      'Ce script doit être lancé dans un terminal interactif (saisie masquée du mot de passe).',
    );
  }
  const envFile = findEnvFile();
  if (envFile && process.env['NODE_ENV'] !== 'production') process.loadEnvFile(envFile);
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) throw new Error('DATABASE_URL n’est pas défini.');

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const passwords = new PasswordService();
  try {
    const existing = await prisma.admin.count();
    console.log('\nCréation d’un compte administrateur');
    console.log('────────────────────────────────────');
    if (existing > 0) {
      console.log(`Attention : ${existing} compte(s) administrateur existe(nt) déjà.`);
      console.log(
        'Pour ajouter un collègue, utilisez plutôt l’administration (Paramètres › Comptes).\n',
      );
    }

    const rl = createInterface({ input: stdin, output: stdout });
    const name = (await rl.question('Nom de la personne : ')).trim();
    const email = normalizeEmail(await rl.question('Adresse e-mail de connexion : '));
    rl.close();
    if (name.length < 2) throw new Error('Le nom est obligatoire.');
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
      throw new Error('Adresse e-mail invalide.');
    if (await prisma.admin.findUnique({ where: { email } })) {
      throw new Error('Un compte utilise déjà cette adresse e-mail.');
    }

    const password = await askHidden('Mot de passe (12 caractères minimum, rien ne s’affiche) : ');
    const weakness = passwords.validateStrength(password);
    if (weakness) throw new Error(weakness);
    const confirmation = await askHidden('Confirmez le mot de passe : ');
    if (confirmation !== password) throw new Error('Les deux mots de passe ne correspondent pas.');

    const admin = await prisma.admin.create({
      data: {
        email,
        name,
        passwordHash: await passwords.hash(password),
        passwordChangedAt: new Date(),
      },
    });
    await prisma.auditLog.create({
      data: {
        adminId: null,
        action: 'admin.create',
        entityType: 'Admin',
        entityId: admin.id,
        details: { email, via: 'script' },
      },
    });
    console.log(`\n✔ Compte créé pour ${name} (${email}). Vous pouvez vous connecter sur /admin.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(`\n✖ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
