import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuthService, MAX_FAILED_LOGINS } from '../src/modules/auth/auth.service.js';
import { createTestApp } from './utils/create-test-app.js';
import {
  ADMIN_PASSWORD,
  createAdmin,
  loginAgent,
  resetDatabase,
  sessionAgent,
} from './utils/fixtures.js';

const meta = { ipAddress: '127.0.0.1', userAgent: 'jest' };

describe('Authentification et contrôle d’accès', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await resetDatabase(prisma);
    await createAdmin(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('ouvre une session par cookie httpOnly et SameSite=Strict', async () => {
    const response = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'GERANTE@example.test ', password: ADMIN_PASSWORD })
      .expect(200);
    expect(response.body).toEqual({
      admin: expect.objectContaining({ email: 'gerante@example.test', name: 'Gérante Test' }),
    });
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toMatch(/chimi_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api/);
    // Le jeton n'est stocké que sous forme d'empreinte.
    const token = /chimi_session=([^;]+)/.exec(cookie)![1]!;
    expect(await prisma.adminSession.count({ where: { tokenHash: token } })).toBe(0);
  });

  it('donne le même message que l’e-mail existe ou non', async () => {
    const unknown = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'inconnu@example.test', password: 'x' })
      .expect(401);
    const wrong = await http()
      .post('/api/v1/auth/login')
      .send({ email: 'gerante@example.test', password: 'mauvais' })
      .expect(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(wrong.body.error.message).toBe('Adresse e-mail ou mot de passe incorrect.');
  });

  it('verrouille le compte après trop d’échecs, même avec le bon mot de passe ensuite', async () => {
    await createAdmin(app, 'cible@example.test', 'Cible');
    const auth = app.get(AuthService);
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await expect(
        auth.login('cible@example.test', 'mauvais mot de passe', meta),
      ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    }
    // Pendant le verrouillage, un mot de passe faux reçoit la réponse habituelle : rien n'est révélé…
    await expect(auth.login('cible@example.test', 'encore faux', meta)).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    // …seul le titulaire, avec le bon mot de passe, apprend que son compte est verrouillé.
    await expect(auth.login('cible@example.test', ADMIN_PASSWORD, meta)).rejects.toMatchObject({
      code: 'ACCOUNT_LOCKED',
    });
    expect(await prisma.auditLog.count({ where: { action: 'auth.locked' } })).toBe(1);
  });

  it('limite les tentatives de connexion par adresse IP', async () => {
    const fresh = await createTestApp();
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        const res = await request(fresh.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: 'x@example.test', password: 'x' });
        statuses.push(res.status);
      }
      expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
    } finally {
      await fresh.close();
    }
  });

  it('déconnexion : la session est révoquée côté serveur', async () => {
    const agent = await sessionAgent(app);
    await agent.get('/api/v1/auth/me').expect(200);
    await agent.post('/api/v1/auth/logout').expect(204);
    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('changer de mot de passe ferme les autres sessions', async () => {
    await createAdmin(app, 'change@example.test', 'Change');
    const laptop = await loginAgent(app, 'change@example.test');
    const phone = await sessionAgent(app, 'change@example.test');
    const weak = await laptop
      .post('/api/v1/auth/change-password')
      .send({ currentPassword: ADMIN_PASSWORD, newPassword: 'court' })
      .expect(400);
    expect(weak.body.error.code).toBe('WEAK_PASSWORD');
    await laptop
      .post('/api/v1/auth/change-password')
      .send({ currentPassword: ADMIN_PASSWORD, newPassword: 'une toute nouvelle phrase de passe' })
      .expect(204);
    await laptop.get('/api/v1/auth/me').expect(200);
    await phone.get('/api/v1/auth/me').expect(401);
  });

  it('refuse un jeton de session inventé ou un compte désactivé', async () => {
    await http().get('/api/v1/auth/me').set('Cookie', 'chimi_session=jeton-invente').expect(401);
    const id = await createAdmin(app, 'inactif@example.test', 'Inactif');
    const agent = await sessionAgent(app, 'inactif@example.test');
    await prisma.admin.update({ where: { id }, data: { isActive: false } });
    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('refuse les requêtes modifiantes venant d’un autre site (CSRF)', async () => {
    const agent = await sessionAgent(app);
    const response = await agent
      .post('/api/v1/admin/categories')
      .set('Origin', 'https://site-malveillant.example')
      .send({ name: 'Piège' })
      .expect(403);
    expect(response.body.error.code).toBe('FORBIDDEN_ORIGIN');
    await agent
      .post('/api/v1/admin/categories')
      .set('Origin', 'http://localhost:5173')
      .send({ name: 'Légitime' })
      .expect(201);
  });

  it('protège TOUTES les routes d’administration (vérification exhaustive)', async () => {
    const { body: openapi } = await http().get('/api/docs/openapi.json').expect(200);
    const routes: Array<[string, string]> = [];
    for (const [path, methods] of Object.entries(
      openapi.paths as Record<string, Record<string, unknown>>,
    )) {
      for (const method of Object.keys(methods)) routes.push([method, path]);
    }
    const adminRoutes = routes.filter(([, path]) => path.startsWith('/api/v1/admin/'));
    expect(adminRoutes.length).toBeGreaterThan(50);
    const exposed: string[] = [];
    for (const [method, path] of adminRoutes) {
      const url = path.replace(/\{[^}]+\}/g, 'identifiant-quelconque');
      const res = await (http() as unknown as Record<string, (u: string) => request.Test>)[method]!(
        url,
      ).send({});
      if (res.status !== 401) exposed.push(`${method.toUpperCase()} ${path} → ${res.status}`);
    }
    expect(exposed).toEqual([]);
  });

  it('n’expose sur les routes publiques que des informations publiques', async () => {
    await prisma.businessSettings.upsert({
      where: { id: 'default' },
      create: { notifyEmail: 'interne@example.test', phone: '514 555-0100' },
      update: { notifyEmail: 'interne@example.test', phone: '514 555-0100' },
    });
    const { body } = await http().get('/api/v1/settings/public').expect(200);
    expect(body).toMatchObject({ phone: '514 555-0100', currency: 'CAD' });
    expect(JSON.stringify(body)).not.toContain('interne@example.test');
    expect(body.taxes).toEqual([
      { label: 'TPS', ratePerMillion: 50_000 },
      { label: 'TVQ', ratePerMillion: 99_750 },
    ]);
  });
});
