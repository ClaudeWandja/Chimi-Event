import { ArgumentsHost, HttpStatus, NotFoundException } from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter.js';
import { ApiError } from './api-error.js';

function mockHost() {
  const response = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;
  return { host, response };
}

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();

  it('conserve les erreurs métier telles quelles', () => {
    const { host, response } = mockHost();
    filter.catch(
      new ApiError(HttpStatus.CONFLICT, 'STOCK_INSUFFICIENT', 'Il ne reste que 3 tables.'),
      host,
    );
    expect(response.statusCode).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'STOCK_INSUFFICIENT', message: 'Il ne reste que 3 tables.' },
    });
  });

  it('remplace les messages techniques de Nest par un message compréhensible', () => {
    const { host, response } = mockHost();
    filter.catch(new NotFoundException('Cannot GET /x'), host);
    expect(response.statusCode).toBe(404);
    expect(JSON.stringify(response.body)).not.toContain('Cannot GET');
  });

  it('ne divulgue jamais le détail d’une erreur inattendue', () => {
    const { host, response } = mockHost();
    // Le journal d'erreurs est volontairement silencieux pendant ce test.
    const loggerSpy = jestSilenceLogger(filter);
    filter.catch(new Error('relation "Customer" does not exist — password=secret'), host);
    loggerSpy.restore();
    expect(response.statusCode).toBe(500);
    expect(JSON.stringify(response.body)).not.toMatch(/Customer|password|secret/);
    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: expect.any(String) },
    });
  });
});

function jestSilenceLogger(filter: AllExceptionsFilter) {
  const logger = (filter as unknown as { logger: { error: (...args: unknown[]) => void } }).logger;
  const original = logger.error;
  logger.error = () => undefined;
  return { restore: () => (logger.error = original) };
}
