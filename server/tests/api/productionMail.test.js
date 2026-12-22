/**
 * Production without SMTP must be safe: nobody becomes admin with an unconfirmed address, reset links
 * are neither stored nor logged, and the rate limits (off in the other tests) are on.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

// After setup.js, before the app (config/env.js) is loaded by startTestApp.
process.env.NODE_ENV = 'production';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789abcdef-0123';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-0123456789abcdef-0123';
process.env.BCRYPT_ROUNDS = '4';
process.env.ADMIN_EMAILS = 'owner@example.com';
process.env.SMTP_HOST = '';

describe('production without SMTP', { skip }, () => {
  let app;
  let request;
  let models;
  let mail;
  const logged = [];
  const original = { log: console.log, error: console.error };

  before(async () => {
    console.log = (line) => logged.push(String(line));
    console.error = (line) => logged.push(String(line));
    ({ app, request, models } = await startTestApp());
    mail = await import('../../src/services/mail/index.js');
  });
  after(async () => {
    Object.assign(console, original);
    await stopTestApp();
  });

  const outbox = (user) => request(app).get('/api/v1/admin/outbox').set('Authorization', user.auth);

  it('an unconfirmed ADMIN_EMAILS account is a normal user; confirming the address makes it admin', async () => {
    const claimed = await registerUser(request, app, { email: 'owner@example.com', password: 'claimed11' });
    assert.equal(claimed.user.role, 'user');
    await outbox(claimed).expect(403);
    const { syncAdminRoles } = await import('../../src/services/access.service.js');
    await syncAdminRoles();
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'owner@example.com', password: 'claimed11' }).expect(200);
    assert.equal(login.body.user.role, 'user');

    const entry = await models.MailOutbox.findOne({ to: 'owner@example.com', kind: 'verify_email' }).lean();
    await request(app).post('/api/v1/auth/verify-email').send({ token: new URL(entry.link).searchParams.get('token') }).expect(200);
    await outbox(claimed).expect(200);
    await syncAdminRoles();
    await outbox(claimed).expect(200);

    // Accounts from before verification existed (no field) stay admins.
    await models.User.collection.updateOne({ email: 'owner@example.com' }, { $unset: { emailVerified: '' } });
    await outbox(claimed).expect(200);
  });

  it('does not store or log a usable password reset link', async () => {
    await registerUser(request, app, { email: 'student@example.com' });
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'student@example.com' }).expect(202);
    await mail.flushMail();
    const entry = await models.MailOutbox.findOne({ to: 'student@example.com', kind: 'password_reset' }).lean();
    assert.equal(entry.link, null);
    assert.ok(!/token=/.test(entry.text));
    assert.match(entry.text, /configure SMTP/);
    assert.ok(!logged.some((line) => /token=/.test(line)), 'no links in the log');
  });

  it('limits password reset requests per network', async () => {
    const statuses = [];
    for (let i = 0; i < 11; i += 1) {
      statuses.push((await request(app).post('/api/v1/auth/forgot-password').send({ email: `nobody${i}@example.com` })).status);
    }
    assert.equal(statuses[0], 202);
    assert.equal(statuses.at(-1), 429);
  });

  it('limits calendar feed requests per token and never logs the token', async () => {
    const token = 'A'.repeat(32);
    const statuses = [];
    for (let i = 0; i < 21; i += 1) statuses.push((await request(app).get(`/api/v1/calendar/${token}.ics`)).status);
    assert.equal(statuses[0], 404);
    assert.equal(statuses.at(-1), 429);

    // A database error while serving a feed is logged without the secret address.
    const secret = `${'s3cr3tTOKEN_'.repeat(3)}`.slice(0, 32);
    const { findOne } = models.CalendarFeed;
    models.CalendarFeed.findOne = () => {
      throw new Error('database down');
    };
    try {
      await request(app).get(`/api/v1/calendar/${secret}.ics`).expect(500);
    } finally {
      models.CalendarFeed.findOne = findOne;
    }
    const line = logged.find((l) => l.includes('/calendar/') && l.includes('failed'));
    assert.match(line, /\/calendar\/\[token\]\.ics failed/);
    assert.ok(!logged.some((l) => l.includes(secret)));
  });
});
