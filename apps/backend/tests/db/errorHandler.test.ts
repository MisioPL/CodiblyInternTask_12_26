import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapDatabaseError } from '../../src/db/errorMapper.js';
import { ConflictError } from '../../src/shared/errors/ConflictError.js';
import { createErrorHandler } from '../../src/shared/errors/errorHandler.js';
import { logger } from '../../src/shared/logger.js';

const prismaError = (originalCode: string) =>
  Object.assign(new Error('database error'), {
    code: 'P2039',
    meta: { driverAdapterError: { cause: { originalCode } } },
  });

function appThrowing(error: unknown) {
  const app = express();
  app.get('/boom', () => {
    throw error;
  });
  app.use(createErrorHandler([mapDatabaseError]));
  return app;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('database errors in the error handler', () => {
  it('answers 409 SLOT_TAKEN for an exclusion violation', async () => {
    const res = await request(appThrowing(prismaError('23P01'))).get('/boom');

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SLOT_TAKEN');
    expect(res.body.message).toBeTypeOf('string');
  });

  it('answers 404 NOT_FOUND for a missing referenced record', async () => {
    const res = await request(appThrowing(prismaError('23503'))).get('/boom');

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('answers 500 for a check violation, which means a bug in validation', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const res = await request(appThrowing(prismaError('23514'))).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: 'INTERNAL_ERROR', message: 'Unexpected server error' });
  });

  it('answers 500 without leaking details for any other database error', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const res = await request(appThrowing(prismaError('42P01'))).get('/boom');

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('database error');
  });

  it('answers 409 with code, message and details for a ConflictError', async () => {
    const error = new ConflictError('SLOT_TAKEN', 'Taken', { suggestions: [{ kind: 'X' }] });

    const res = await request(appThrowing(error)).get('/boom');

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      code: 'SLOT_TAKEN',
      message: 'Taken',
      details: { suggestions: [{ kind: 'X' }] },
    });
  });

  it('leaves details out of a ConflictError that has none', async () => {
    const res = await request(appThrowing(new ConflictError('SLOT_TAKEN', 'Taken'))).get('/boom');

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ code: 'SLOT_TAKEN', message: 'Taken' });
  });
});
