import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

const refreshCookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('refreshToken='));
const cookiePair = (setCookie) => setCookie.split(';')[0];

describe('auth API', { skip }, () => {
  let app;
  let request;
  let models;

  before(async () => {
    ({ app, request, models } = await startTestApp());
  });
  after(stopTestApp);

  it('GET /health works without auth', async () => {
    const res = await request(app).get('/api/v1/health').expect(200);
    assert.deepEqual(res.body, { status: 'ok' });
  });

  it('registers a user, sets a secure refresh cookie, never leaks secrets', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: '  Alice  ', email: 'Alice.Student@Example.com', password: 'Motivation1', acceptTerms: true, confirmAge: true })
      .expect(201);
    assert.equal(res.body.user.name, 'Alice');
    assert.equal(res.body.user.email, 'alice.student@example.com');
    assert.equal(res.body.user.preferredLanguage, 'en');
    assert.ok(res.body.user.id && res.body.user.createdAt);
    // R3-B added emailVerified, pendingEmail, termsAcceptedAt, termsVersion, termsUpToDate.
    assert.deepEqual(Object.keys(res.body.user).sort(), [
      'createdAt', 'email', 'emailVerified', 'id', 'name', 'pendingEmail', 'preferredLanguage', 'role', 'termsAcceptedAt', 'termsUpToDate', 'termsVersion',
    ]);
    assert.equal(res.body.user.emailVerified, false);
    assert.equal(res.body.user.termsUpToDate, true);
    assert.equal(typeof res.body.accessToken, 'string');

    const cookie = refreshCookieOf(res);
    assert.ok(cookie, 'refresh cookie set');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Path=\/api\/v1\/auth/);
    assert.match(cookie, /SameSite=Lax/i);

    const stored = await models.User.findOne({ email: 'alice.student@example.com' }).select('+passwordHash +refreshTokens');
    assert.notEqual(stored.passwordHash, 'Motivation1');
    assert.equal(stored.refreshTokens.length, 1);
    assert.notEqual(stored.refreshTokens[0].tokenHash, cookiePair(cookie).split('=')[1], 'only the hash is stored');
  });

  it('rejects duplicate emails with 409 EMAIL_TAKEN', async () => {
    const body = { name: 'Dup User', email: 'dup@example.com', password: 'Abcdefg1', acceptTerms: true, confirmAge: true };
    await request(app).post('/api/v1/auth/register').send(body).expect(201);
    const res = await request(app).post('/api/v1/auth/register').send({ ...body, email: 'DUP@example.com' }).expect(409);
    assert.equal(res.body.error.code, 'EMAIL_TAKEN');
  });

  it('validates registration input with 400 VALIDATION_ERROR and details', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'A', email: 'not-an-email', password: 'short' })
      .expect(400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    const paths = res.body.error.details.map((d) => d.path);
    assert.ok(paths.includes('name') && paths.includes('email') && paths.includes('password'));

    const cases = { OnlyLetters: /digit/, onlysmall1: /capital letter/, 'With space1': /spaces/, Short1: /8 characters/ };
    for (const [password, message] of Object.entries(cases)) {
      const refused = await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'Abc', email: 'x@example.com', password, acceptTerms: true, confirmAge: true })
        .expect(400);
      assert.match(refused.body.error.message, message, password);
    }
  });

  it('still lets in with a password from before the rules for new ones', async () => {
    const { email, user } = await registerUser(request, app);
    await models.User.updateOne({ _id: user.id }, { passwordHash: await bcrypt.hash('old secret1', 4) });
    await request(app).post('/api/v1/auth/login').send({ email, password: 'old secret1' }).expect(200);
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ')
      .expect(400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });

  it('logs in with correct credentials and rejects wrong ones with 401', async () => {
    const { email, password } = await registerUser(request, app);
    const ok = await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
    assert.equal(ok.body.user.email, email);
    assert.ok(refreshCookieOf(ok));

    const wrong = await request(app).post('/api/v1/auth/login').send({ email, password: 'wrongpass1' }).expect(401);
    assert.equal(wrong.body.error.code, 'UNAUTHORIZED');
    const unknown = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever1' })
      .expect(401);
    assert.equal(unknown.body.error.message, wrong.body.error.message, 'same message for unknown email');
  });

  it('protects /auth/me and returns the user with a valid token', async () => {
    await request(app).get('/api/v1/auth/me').expect(401);
    await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer not.a.jwt').expect(401);
    const { auth, user } = await registerUser(request, app);
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', auth).expect(200);
    assert.deepEqual(res.body.user, user);
  });

  it('PATCH /auth/me updates name and preferredLanguage and validates the language', async () => {
    const { auth } = await registerUser(request, app);
    const res = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', auth)
      .send({ name: 'Alice M', preferredLanguage: 'az' })
      .expect(200);
    assert.equal(res.body.user.name, 'Alice M');
    assert.equal(res.body.user.preferredLanguage, 'az');
    await request(app).patch('/api/v1/auth/me').set('Authorization', auth).send({ preferredLanguage: 'xx' }).expect(400);
    await request(app).patch('/api/v1/auth/me').set('Authorization', auth).send({}).expect(400);
  });

  const tokenValueOf = (cookie) => cookiePair(cookie).split('=')[1];
  const hashOf = (cookie) => crypto.createHash('sha256').update(tokenValueOf(cookie)).digest('hex');
  /** Moves a token's rotation time into the past (read-modify-write works on FerretDB too). */
  const ageRotation = async (userId, cookie, msAgo) => {
    const stored = await models.User.findById(userId).select('+refreshTokens');
    const tokens = stored.refreshTokens.map((t) => t.toObject());
    const entry = tokens.find((t) => t.tokenHash === hashOf(cookie));
    assert.ok(entry?.rotatedAt, 'token was rotated');
    entry.rotatedAt = new Date(Date.now() - msAgo);
    await models.User.updateOne({ _id: userId }, { $set: { refreshTokens: tokens } });
  };

  it('rotates refresh tokens; a just-rotated token still works within the grace window', async () => {
    const { cookie } = await registerUser(request, app);
    const first = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(cookie)).expect(200);
    assert.ok(first.body.accessToken);
    assert.ok(first.body.user.id);
    const rotated = refreshCookieOf(first);
    assert.ok(rotated);
    assert.notEqual(cookiePair(rotated), cookiePair(cookie));

    // Within the 30 s grace window the old token yields another, different session.
    const again = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(cookie)).expect(200);
    const second = refreshCookieOf(again);
    assert.ok(second && cookiePair(second) !== cookiePair(rotated) && cookiePair(second) !== cookiePair(cookie));

    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(rotated)).expect(200);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(second)).expect(200);
    await request(app).post('/api/v1/auth/refresh').expect(401);
    const forged = await request(app).post('/api/v1/auth/refresh').set('Cookie', 'refreshToken=forged').expect(401);
    assert.equal(forged.body.error.code, 'UNAUTHORIZED');
    assert.match(refreshCookieOf(forged) || '', /refreshToken=;/, 'cookie cleared on 401');
  });

  it('two concurrent refreshes with the same cookie both succeed with usable new tokens', async () => {
    const { cookie } = await registerUser(request, app);
    const results = await Promise.all([
      request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(cookie)),
      request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(cookie)),
    ]);
    assert.deepEqual(results.map((r) => r.status), [200, 200]);
    const [a, b] = results.map(refreshCookieOf);
    assert.notEqual(cookiePair(a), cookiePair(b));
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(a)).expect(200);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(b)).expect(200);
  });

  it('reuse of a rotated token after the grace window revokes every session of the user', async () => {
    const { cookie, user, email, password } = await registerUser(request, app);
    const login = await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
    const otherDevice = refreshCookieOf(login);
    const first = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(cookie)).expect(200);
    const rotated = refreshCookieOf(first);

    await ageRotation(user.id, cookie, 60_000);
    const reuse = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(cookie)).expect(401);
    assert.equal(reuse.body.error.code, 'UNAUTHORIZED');
    assert.match(refreshCookieOf(reuse) || '', /refreshToken=;/, 'cookie cleared on failure');

    // The legitimate (rotated) session and the other device are revoked too.
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(rotated)).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(otherDevice)).expect(401);
    const stored = await models.User.findById(user.id).select('+refreshTokens');
    assert.equal(stored.refreshTokens.length, 0);
  });

  it('rejects expired refresh tokens and keeps at most 10 stored tokens', async () => {
    const { cookie, email, password, user } = await registerUser(request, app);
    await models.User.updateOne({ _id: user.id }, { $set: { 'refreshTokens.0.expiresAt': new Date(Date.now() - 1000) } });
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(cookie)).expect(401);

    for (let i = 0; i < 12; i += 1) {
      await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
    }
    const stored = await models.User.findById(user.id).select('+refreshTokens');
    assert.equal(stored.refreshTokens.length, 10);
  });

  it('logout revokes the refresh token and clears the cookie', async () => {
    const { cookie } = await registerUser(request, app);
    const res = await request(app).post('/api/v1/auth/logout').set('Cookie', cookiePair(cookie)).expect(204);
    assert.match(refreshCookieOf(res) || '', /refreshToken=;/);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookiePair(cookie)).expect(401);
    // Logging out without a cookie is harmless.
    await request(app).post('/api/v1/auth/logout').expect(204);
  });

  it('DELETE /auth/me requires the correct password', async () => {
    const { auth, user } = await registerUser(request, app);
    await request(app).delete('/api/v1/auth/me').set('Authorization', auth).send({}).expect(400);
    const wrong = await request(app).delete('/api/v1/auth/me').set('Authorization', auth).send({ password: 'nope12345' }).expect(403);
    assert.equal(wrong.body.error.code, 'INVALID_PASSWORD');
    assert.ok(await models.User.exists({ _id: user.id }));
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist').expect(404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });
});
