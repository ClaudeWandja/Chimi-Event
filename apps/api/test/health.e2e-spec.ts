import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './utils/create-test-app.js';

describe('API — socle HTTP', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health répond et confirme l’accès à la base', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(response.body).toEqual({ status: 'ok', database: 'ok' });
  });

  it('renvoie une erreur 404 au format standard, en français', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/inexistant').expect(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: expect.stringContaining('introuvable') },
    });
  });

  it('applique les en-têtes de sécurité', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('n’autorise CORS que pour l’origine du site', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const denied = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://site-malveillant.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('publie la documentation OpenAPI hors production', async () => {
    const response = await request(app.getHttpServer()).get('/api/docs/openapi.json').expect(200);
    expect(response.body.openapi).toMatch(/^3\./);
    expect(response.body.paths).toHaveProperty('/api/v1/health');
  });
});
