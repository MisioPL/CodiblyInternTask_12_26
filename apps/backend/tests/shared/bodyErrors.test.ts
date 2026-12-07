import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../../src/shared/logger.js';
import { buildApp } from '../helpers/app.js';

// What a client gets when the body it sends cannot be read: these are its mistakes, not failures of
// the server, so none of them is a 500 or a line in the error log.
afterEach(() => {
  vi.restoreAllMocks();
});

const post = () => request(buildApp()).post('/api/reservations');

describe('a request body that cannot be read', () => {
  it('answers 400 VALIDATION_ERROR for broken JSON', async () => {
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const res = await post().set('Content-Type', 'application/json').send('{"chargerId":');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(error).not.toHaveBeenCalled();
  });

  it('answers 413 PAYLOAD_TOO_LARGE for a body over the limit', async () => {
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const res = await post().send({ padding: 'x'.repeat(200_000) });

    expect(res.status).toBe(413);
    expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
    expect(error).not.toHaveBeenCalled();
  });

  it('answers 415 UNSUPPORTED_MEDIA_TYPE for an encoding it cannot decode', async () => {
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    const res = await post()
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'rot13')
      .send('{}');

    expect(res.status).toBe(415);
    expect(res.body.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(error).not.toHaveBeenCalled();
  });
});
