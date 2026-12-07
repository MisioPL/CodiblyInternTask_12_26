import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { bearer, buildApp, DEFAULT_NOW } from '../helpers/app.js';
import { CHARGER_1, InMemoryReservations, USER_A, USER_B } from '../helpers/memoryReservations.js';

const START = '2026-12-10T10:00:00Z';

function setup(options: Parameters<typeof buildApp>[2] = {}) {
  const reservations = new InMemoryReservations();
  const app = buildApp(undefined, DEFAULT_NOW, { ...options, reservations });
  return { app, reservations };
}

const register = (app: ReturnType<typeof buildApp>, body: object, user: string | null = USER_A) => {
  const req = request(app).post('/api/accounts');
  if (user) req.set('Authorization', bearer(user));
  return req.send(body);
};
const signIn = (app: ReturnType<typeof buildApp>, body: object) =>
  request(app).post('/api/accounts/login').send(body);
const CREDENTIALS = { login: 'Jan_Kowalski', password: '12345678' };

describe('POST /api/accounts', () => {
  it('creates an account, writes the login in lower case and answers with a session', async () => {
    const { app } = setup();

    const res = await register(app, CREDENTIALS);

    expect(res.status).toBe(201);
    expect(res.body.login).toBe('jan_kowalski');
    expect(typeof res.body.token).toBe('string');
    expect(JSON.stringify(res.body)).not.toContain('12345678');
  });

  it('keeps the reservations the browser made before it had an account', async () => {
    const { app } = setup();
    await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(USER_A))
      .send({ chargerId: CHARGER_1, start: START, hours: 2 });

    const { body } = await register(app, CREDENTIALS);
    const mine = await request(app).get('/api/reservations').set('Authorization', `Bearer ${body.token}`);

    expect(mine.body.reservations).toHaveLength(1);
  });

  it('refuses a login that is taken, whatever its case', async () => {
    const { app } = setup();
    await register(app, CREDENTIALS);

    const res = await register(app, { ...CREDENTIALS, login: 'JAN_KOWALSKI' }, USER_B);

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LOGIN_TAKEN');
  });

  it('refuses a second account for a browser that already has one', async () => {
    const { app } = setup();
    await register(app, CREDENTIALS);

    const res = await register(app, { login: 'someone_else', password: '87654321' });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('BROWSER_ALREADY_LINKED');
  });

  it.each([
    ['too short a login', { login: 'ab', password: '12345678' }],
    ['a login with a space', { login: 'jan kowalski', password: '12345678' }],
    ['a login that is an e-mail address', { login: 'jan@example.com', password: '12345678' }],
    ['a password of seven characters', { login: 'janek', password: '1234567' }],
    ['no password', { login: 'janek' }],
  ])('refuses %s', async (_name, body) => {
    const { app } = setup();

    const res = await register(app, body);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('needs the anonymous session of the browser', async () => {
    const { app } = setup();

    expect((await register(app, CREDENTIALS, null)).status).toBe(401);
  });

  it('accepts a password of digits only', async () => {
    const { app } = setup();

    expect((await register(app, { login: 'janek', password: '00000000' })).status).toBe(201);
  });
});

describe('POST /api/accounts/login', () => {
  it('signs in with the login in any case and gives a session of the same owner', async () => {
    const { app } = setup();
    await register(app, CREDENTIALS);

    const res = await signIn(app, { login: 'JAN_KOWALSKI', password: '12345678' });

    expect(res.status).toBe(200);
    expect(res.body.login).toBe('jan_kowalski');
    const me = await request(app).get('/api/accounts/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(me.body).toEqual({ account: { login: 'jan_kowalski' } });
  });

  it('gives the same answer for a wrong password and for a login that does not exist', async () => {
    const { app } = setup();
    await register(app, CREDENTIALS);

    const wrong = await signIn(app, { login: 'jan_kowalski', password: '99999999' });
    const unknown = await signIn(app, { login: 'nobody_here', password: '12345678' });

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('lets only a few attempts through a minute, so a password cannot be guessed', async () => {
    const { app } = setup({ authRateLimit: 3 });
    await register(app, CREDENTIALS);

    const answers = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      answers.push(
        (await signIn(app, { login: 'jan_kowalski', password: String(attempt).repeat(8) })).status,
      );
    }

    expect(answers).toEqual([401, 401, 429, 429]);
  });
});

describe('a login that gets too many wrong passwords', () => {
  const wrong = (app: ReturnType<typeof buildApp>, login = 'jan_kowalski') =>
    signIn(app, { login, password: 'not-the-one' });

  it('is closed after eight of them, even for the right password', async () => {
    const { app } = setup();
    await register(app, CREDENTIALS);

    for (let i = 0; i < 8; i++) expect((await wrong(app)).status).toBe(401);
    const right = await signIn(app, CREDENTIALS);

    expect(right.status).toBe(429);
    expect(right.body.code).toBe('LOGIN_LOCKED');
  });

  it('lets the right password in before the limit, and then starts counting again', async () => {
    const { app } = setup();
    await register(app, CREDENTIALS);

    for (let i = 0; i < 7; i++) await wrong(app);
    expect((await signIn(app, CREDENTIALS)).status).toBe(200);
    for (let i = 0; i < 7; i++) await wrong(app);

    expect((await signIn(app, CREDENTIALS)).status).toBe(200);
  });

  it('is closed whatever the case of the login, and a login that does not exist the same way', async () => {
    const { app } = setup();
    await register(app, CREDENTIALS);

    for (let i = 0; i < 8; i++) await wrong(app, 'JAN_Kowalski');
    for (let i = 0; i < 8; i++) await wrong(app, 'nobody_here');

    expect((await signIn(app, CREDENTIALS)).status).toBe(429);
    expect((await wrong(app, 'nobody_here')).body.code).toBe('LOGIN_LOCKED');
  });

  it('does not close other accounts', async () => {
    const { app } = setup();
    await register(app, CREDENTIALS);
    await register(app, { login: 'anna', password: '12345678' }, USER_B);

    for (let i = 0; i < 8; i++) await wrong(app);

    expect((await signIn(app, { login: 'anna', password: '12345678' })).status).toBe(200);
  });
});

describe('sessions', () => {
  it('act as the account: its reservations are mine, the browser id is not used', async () => {
    const { app } = setup();
    const { body } = await register(app, CREDENTIALS);
    await request(app)
      .post('/api/reservations')
      .set('Authorization', `Bearer ${body.token}`)
      .send({ chargerId: CHARGER_1, start: START, hours: 2 });

    const asBrowser = await request(app).get('/api/reservations').set('Authorization', bearer(USER_A));
    const asOther = await request(app).get('/api/reservations').set('Authorization', bearer(USER_B));

    expect(asBrowser.body.reservations).toHaveLength(1);
    expect(asOther.body.reservations).toHaveLength(0);
  });

  it('are refused outright when the token is forged, so the frontend can sign in again', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/reservations').set('Authorization', 'Bearer not.a.token');

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_SESSION');
  });

  it('are refused when the header is not a bearer one', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/reservations').set('Authorization', 'Basic abc');

    expect(res.status).toBe(401);
  });

  it('are refused when they have expired', async () => {
    let now = DEFAULT_NOW();
    const reservations = new InMemoryReservations();
    const app = buildApp(undefined, () => now, { reservations });
    const { body } = await register(app, CREDENTIALS);

    now = new Date(now.getTime() + 31 * 24 * 60 * 60_000);
    const res = await request(app).get('/api/reservations').set('Authorization', `Bearer ${body.token}`);

    expect(res.status).toBe(401);
  });

  it('are not needed for the anonymous way, which keeps working', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/reservations').set('Authorization', bearer(USER_A));

    expect(res.status).toBe(200);
  });
});

describe('GET /api/accounts/me', () => {
  it('says there is no account for an anonymous browser', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/accounts/me').set('Authorization', bearer(USER_A));

    expect(res.body).toEqual({ account: null });
  });

  it('is not cached by shared caches', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/accounts/me').set('Authorization', bearer(USER_A));

    expect(res.headers['cache-control']).toBe('private, no-store');
  });
});

describe('POST /api/accounts/anonymous', () => {
  const start = (app: ReturnType<typeof buildApp>) => request(app).post('/api/accounts/anonymous');

  it('gives a browser without an account a token that the server accepts', async () => {
    const { app } = setup();

    const res = await start(app);
    const me = await request(app).get('/api/accounts/me').set('Authorization', `Bearer ${res.body.token}`);

    expect(res.status).toBe(201);
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ account: null });
  });

  it('gives every browser an owner of its own', async () => {
    const { app } = setup();
    const owner = async () => {
      const { body } = await start(app);
      const payload = (body.token as string).split('.')[0]!;
      return (JSON.parse(Buffer.from(payload, 'base64url').toString()) as { u: string }).u;
    };

    const [first, second] = [await owner(), await owner()];

    expect(first).not.toBe(second);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('lets that browser make an account that keeps its reservations', async () => {
    const { app } = setup();
    const { body } = await start(app);
    const auth = `Bearer ${body.token}`;

    const created = await request(app).post('/api/accounts').set('Authorization', auth).send(CREDENTIALS);
    const signedIn = await signIn(app, CREDENTIALS);

    expect(created.status).toBe(201);
    const ownerOf = (token: string) =>
      (JSON.parse(Buffer.from(token.split('.')[0]!, 'base64url').toString()) as { u: string }).u;
    const accountOwner = ownerOf(signedIn.body.token);
    const anonymousOwner = ownerOf(body.token);
    expect(accountOwner).toBe(anonymousOwner);
  });

  it('does not let a client take over somebody else’s id by sending it', async () => {
    const { app } = setup();

    const res = await request(app).post('/api/accounts').set('X-User-Id', USER_A).send(CREDENTIALS);

    expect(res.status).toBe(401);
  });

  it('is rate limited', async () => {
    const { app } = setup({ anonymousRateLimit: 2 });

    const statuses = [(await start(app)).status, (await start(app)).status, (await start(app)).status];

    expect(statuses).toEqual([201, 201, 429]);
  });

  it('is counted apart from the attempts to sign in, so a busy address does not lock people out', async () => {
    const { app } = setup({ authRateLimit: 1, anonymousRateLimit: 5 });
    await signIn(app, CREDENTIALS);
    expect((await signIn(app, CREDENTIALS)).status).toBe(429);

    const statuses = [];
    for (let i = 0; i < 5; i += 1) statuses.push((await start(app)).status);

    expect(statuses).toEqual([201, 201, 201, 201, 201]);
  });
});
