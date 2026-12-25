/** Security of the email flows: account takeover paths, injection, revocation, concurrency, exposure. */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

process.env.ADMIN_EMAILS = 'boss@example.com';

const tokenOf = (entry) => new URL(entry.link).searchParams.get('token');

describe('email flows: security', { skip }, () => {
  let app;
  let request;
  let models;
  let mail;

  const post = (url, body, auth) => {
    const req = request(app).post(`/api/v1${url}`);
    return (auth ? req.set('Authorization', auth) : req).send(body);
  };
  const latest = async (to, kind) => {
    await mail.flushMail();
    const entry = await models.MailOutbox.findOne({ to, kind }).sort({ createdAt: -1, _id: -1 }).lean();
    assert.ok(entry, `an email "${kind}" to ${to}`);
    return entry;
  };
  const resetToken = async (email) => {
    await post('/auth/forgot-password', { email }).expect(202);
    return tokenOf(await latest(email, 'password_reset'));
  };

  before(async () => {
    ({ app, request, models } = await startTestApp());
    mail = await import('../../src/services/mail/index.js');
  });
  after(stopTestApp);

  it('a password reset cancels a pending email change (an intruder cannot take the account after it)', async () => {
    const victim = await registerUser(request, app, { email: 'victim@example.com', password: 'Victim123' });
    // The intruder knows the password and asks to move the account to their own address …
    await post('/auth/me/email', { newEmail: 'intruder@example.com', password: 'Victim123' }, victim.auth).expect(202);
    const stolen = tokenOf(await latest('intruder@example.com', 'verify_email'));
    // … the victim gets the notice and resets the password, as the email advises.
    await post('/auth/reset-password', { token: await resetToken('victim@example.com'), password: 'Brandnew1' }).expect(200);
    const res = await post('/auth/verify-email', { token: stolen }).expect(400);
    assert.equal(res.body.error.code, 'VERIFY_LINK_INVALID');
    const user = await models.User.findById(victim.user.id).lean();
    assert.equal(user.email, 'victim@example.com');
    assert.equal(user.pendingEmail, null);
  });

  it('a password reset also ends access tokens that were already issued', async () => {
    const student = await registerUser(request, app, { email: 'tokens@example.com' });
    const other = await registerUser(request, app);
    const me = (auth) => request(app).get('/api/v1/auth/me').set('Authorization', auth);
    await me(student.auth).expect(200);
    await post('/auth/reset-password', { token: await resetToken('tokens@example.com'), password: 'Brandnew1' }).expect(200);
    await me(student.auth).expect(401);
    await me(other.auth).expect(200);
    const login = await post('/auth/login', { email: 'tokens@example.com', password: 'Brandnew1' }).expect(200);
    await me(`Bearer ${login.body.accessToken}`).expect(200);
  });

  it('a deleted account’s access token cannot create documents any more', async () => {
    const student = await registerUser(request, app);
    await request(app).delete('/api/v1/auth/me').set('Authorization', student.auth).send({ password: student.password }).expect(204);
    await post('/calendar/feeds', {}, student.auth).expect(401);
    assert.equal(await models.CalendarFeed.countDocuments({ owner: student.user.id }), 0);
  });

  it('one reset link used many times at once sets one password', async () => {
    await registerUser(request, app, { email: 'race.reset@example.com' });
    const token = await resetToken('race.reset@example.com');
    const passwords = Array.from({ length: 6 }, (_, i) => `Password${i}${i}`);
    const results = await Promise.all(passwords.map((password) => post('/auth/reset-password', { token, password })));
    assert.equal(results.filter((r) => r.status === 200).length, 1, results.map((r) => r.status).join());
    assert.ok(results.filter((r) => r.status !== 200).every((r) => r.body.error.code === 'RESET_LINK_INVALID'));
    const winner = passwords[results.findIndex((r) => r.status === 200)];
    await post('/auth/login', { email: 'race.reset@example.com', password: winner }).expect(200);
  });

  it('links use the configured address, whatever the Host headers say', async () => {
    await registerUser(request, app, { email: 'host@example.com' });
    await request(app)
      .post('/api/v1/auth/forgot-password')
      .set({ Host: 'evil.example', 'X-Forwarded-Host': 'evil.example', Origin: 'https://evil.example' })
      .send({ email: 'host@example.com' })
      .expect(202);
    const entry = await latest('host@example.com', 'password_reset');
    assert.ok(entry.link.startsWith('http://localhost:5173/'));
    assert.ok(!entry.text.includes('evil.example'));
  });

  it('a name cannot carry a link or a message into somebody else’s inbox', async () => {
    const sent = [];
    mail.setMailTransport({ sendMail: async (message) => (sent.push(message), { messageId: '<1@test>' }) });
    try {
      for (const [i, name] of ['https://evil.example/win Now', 'www.evil.example prize', 'evil.example\r\nBcc: x@evil.example', '<img src=//evil.example>'].entries()) {
        await registerUser(request, app, { name, email: `inbox${i}@example.com` });
      }
      await registerUser(request, app, { name: 'Əli Məmmədzadə', email: 'inbox.ok@example.com' });
      await mail.flushMail();
    } finally {
      mail.setMailTransport(null);
    }
    assert.equal(sent.length, 5);
    for (const message of sent) {
      assert.ok(!/evil/.test(message.text + message.html + message.subject), message.text.slice(0, 60));
      assert.deepEqual(Object.keys(message).sort(), ['from', 'html', 'subject', 'text', 'to']);
      assert.match(message.to, /^inbox[^\s,]*@example\.com$/);
    }
    assert.match(sent.at(-1).text, /^Hi Əli,/);
  });

  it('limits confirmation emails per recipient, across accounts', async () => {
    const accounts = [];
    for (let i = 0; i < 8; i += 1) accounts.push(await registerUser(request, app));
    const statuses = [];
    for (const account of accounts) {
      statuses.push((await post('/auth/me/email', { newEmail: 'flooded@example.com', password: account.password }, account.auth)).status);
    }
    assert.deepEqual(statuses, [202, 202, 202, 202, 202, 202, 429, 429]);
    await mail.flushMail();
    assert.equal(await models.MailOutbox.countDocuments({ to: 'flooded@example.com' }), 6);
  });

  it('two accounts asking for the same new address: the first confirmation wins, the other gets 409', async () => {
    const tokens = [];
    for (let i = 0; i < 2; i += 1) {
      const user = await registerUser(request, app);
      await post('/auth/me/email', { newEmail: 'shared@example.com', password: user.password }, user.auth).expect(202);
      tokens.push(tokenOf(await latest('shared@example.com', 'verify_email')));
    }
    const results = await Promise.all(tokens.map((token) => post('/auth/verify-email', { token })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await models.User.countDocuments({ email: 'shared@example.com' }), 1);
  });

  it('never returns token hashes, and the outbox only to admins', async () => {
    const student = await registerUser(request, app, { email: 'exposed@example.com' });
    await resetToken('exposed@example.com');
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', student.auth).expect(200);
    assert.ok(!/passwordReset|emailVerification"|tokenHash|passwordHash/.test(JSON.stringify(me.body)));
    await request(app).get('/api/v1/admin/outbox').set('Authorization', student.auth).expect(403);
    // On localhost without SMTP the first admin needs the outbox to confirm any address.
    const boss = await registerUser(request, app, { email: 'boss@example.com' });
    await request(app).get('/api/v1/admin/outbox').set('Authorization', boss.auth).expect(200);
  });

  it('GET /site-info exposes only the public facts', async () => {
    const { site } = (await request(app).get('/api/v1/site-info').expect(200)).body;
    assert.deepEqual(Object.keys(site).sort(), ['ai', 'dataLocation', 'legal', 'mailDelivery', 'operator']);
    assert.deepEqual(Object.keys(site.ai).sort(), ['answers', 'external', 'externalLocation', 'externalName', 'ollama', 'provider']);
  });
});
