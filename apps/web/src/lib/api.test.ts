import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, ApiRequestError } from './api';

function mockFetch(response: Partial<Response> | Error) {
  const fn =
    response instanceof Error
      ? vi.fn().mockRejectedValue(response)
      : vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}), ...response });
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('renvoie le corps JSON en cas de succès et envoie les cookies', async () => {
    const fetchMock = mockFetch({ json: async () => ({ status: 'ok' }) });
    await expect(apiRequest('/health')).resolves.toEqual({ status: 'ok' });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/health',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('sérialise le corps en JSON', async () => {
    const fetchMock = mockFetch({});
    await apiRequest('/x', { method: 'POST', body: { a: 1 } });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.body).toBe('{"a":1}');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
  });

  it('transmet le message d’erreur rédigé par l’API', async () => {
    mockFetch({
      ok: false,
      status: 409,
      json: async () => ({
        error: { code: 'STOCK_INSUFFICIENT', message: 'Il ne reste que 3 tables.' },
      }),
    });
    const error = await apiRequest('/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({
      status: 409,
      code: 'STOCK_INSUFFICIENT',
      message: 'Il ne reste que 3 tables.',
    });
  });

  it('expose les erreurs de validation par champ', async () => {
    mockFetch({
      ok: false,
      status: 400,
      json: async () => ({
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Certaines informations sont manquantes.',
          details: [{ field: 'email', messages: ['Adresse e-mail invalide.'] }],
        },
      }),
    });
    const error = (await apiRequest('/x').catch((e: unknown) => e)) as ApiRequestError;
    expect(error.fieldErrors).toEqual([{ field: 'email', messages: ['Adresse e-mail invalide.'] }]);
  });

  it('affiche un message compréhensible si le serveur est injoignable', async () => {
    mockFetch(new TypeError('Failed to fetch'));
    await expect(apiRequest('/x')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: expect.stringContaining('connexion internet'),
    });
  });

  it('reste lisible si la réponse d’erreur n’est pas du JSON', async () => {
    mockFetch({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    await expect(apiRequest('/x')).rejects.toMatchObject({
      status: 502,
      message: expect.stringContaining('erreur inattendue'),
    });
  });
});
