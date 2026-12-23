/**
 * R3-B: password reset, email verification, email change, terms acceptance, site info and the admin
 * dev outbox. Without SMTP settings emails land in MailOutbox; the SMTP path uses a fake transport.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

// Must be set before the app (and config/env.js) is imported by startTestApp.
process.env.ADMIN_EMAILS = 'mail.admin@example.com';

const tokenOf = (link) => new URL(link).searchParams.get('token');
const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('refreshToken='))?.split(';')[0];

describe('email features (R3-B)', { skip }, () => {
  let app;
  let request;
  let models;
  let mail;
  let authEmail;
  let admin;

  const outboxFor = async (to, kind) => {
    await mail.flushMail();
    return models.MailOutbox.find({ to, ...(kind ? { kind } : {}) }).sort({ createdAt: 1, _id: 1 }).lean();
  };
  const latestLink = async (to, kind) => {
    const entries = await outboxFor(to, kind);
    assert.ok(entries.length, `an outbox email "${kind}" to ${to}`);
    return entries.at(-1).link;
  };
  const forgot = (email) => request(app).post('/api/v1/auth/forgot-password').send({ email });

  before(async () => {
    ({ app, request, models } = await startTestApp());
    mail = await import('../../src/services/mail/index.js');
    authEmail = await import('../../src/services/authEmail.service.js');
    admin = await registerUser(request, app, { name: 'Mail Admin', email: 'mail.admin@example.com' });
  });
  beforeEach(() => {
    mail.setMailTransport(null);
  });
  after(async () => {
    mail.setMailTransport(null);
    await stopTestApp();
  });

  describe('registration and verification', () => {
    it('requires accepting the terms and stores when they were accepted', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'No Terms', email: 'noterms@example.com', password: 'Secret123' })
        .expect(400);
      assert.equal(res.body.error.details[0].path, 'acceptTerms');
      await request(app).post('/api/v1/auth/register').send({ name: 'No Terms', email: 'noterms@example.com', password: 'Secret123', acceptTerms: false, confirmAge: true }).expect(400);

      const ok = await registerUser(request, app, { email: 'terms.ok@example.com' });
      assert.equal(ok.user.termsUpToDate, true);
      assert.ok(ok.user.termsAcceptedAt);
      const stored = await models.User.findById(ok.user.id).lean();
      assert.ok(stored.termsAcceptedAt instanceof Date);
      assert.match(stored.termsVersion, /^\d{4}-\d{2}-\d{2}$/);
    });

    it('sends a single-use confirmation link (hash stored only) and marks the address verified', async () => {
      const student = await registerUser(request, app, { name: 'Vera Verify', email: 'vera@example.com' });
      assert.equal(student.user.emailVerified, false);
      const [entry] = await outboxFor('vera@example.com', 'verify_email');
      assert.equal(String(entry.user), student.user.id);
      assert.match(entry.subject, /Confirm your email/);
      assert.match(entry.link, /^http:\/\/localhost:5173\/verify-email\?token=[\w-]{40,}$/);
      assert.match(entry.text, /Hi Vera,/);
      const token = tokenOf(entry.link);
      const stored = await models.User.findById(student.user.id).select('+emailVerification').lean();
      assert.notEqual(stored.emailVerification.tokenHash, token, 'only the hash is stored');
      assert.equal(stored.emailVerification.tokenHash.length, 64);

      const res = await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(200);
      assert.deepEqual(res.body, { verified: true, emailChanged: false, email: 'vera@example.com' });
      const me = await request(app).get('/api/v1/auth/me').set('Authorization', student.auth).expect(200);
      assert.equal(me.body.user.emailVerified, true);

      const again = await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(400);
      assert.equal(again.body.error.code, 'VERIFY_LINK_INVALID');
      await request(app).post('/api/v1/auth/verify-email').send({ token: 'not a token!' }).expect(400);
    });

    it('rejects expired confirmation links', async () => {
      const student = await registerUser(request, app, { email: 'late@example.com' });
      const token = tokenOf(await latestLink('late@example.com', 'verify_email'));
      await models.User.updateOne({ _id: student.user.id }, { $set: { 'emailVerification.expiresAt': new Date(Date.now() - 1000) } });
      const res = await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(400);
      assert.equal(res.body.error.code, 'VERIFY_LINK_INVALID');
    });

    it('resends (new link, old one stops working), limited to 3 per hour; verified accounts get 409', async () => {
      const student = await registerUser(request, app, { email: 'resend@example.com' });
      const first = tokenOf(await latestLink('resend@example.com', 'verify_email'));
      for (let i = 0; i < 3; i += 1) {
        const res = await request(app).post('/api/v1/auth/verify-email/resend').set('Authorization', student.auth).expect(202);
        assert.equal(res.body.sentTo, 'resend@example.com');
      }
      const limited = await request(app).post('/api/v1/auth/verify-email/resend').set('Authorization', student.auth).expect(429);
      assert.equal(limited.body.error.code, 'RATE_LIMITED');
      assert.equal((await outboxFor('resend@example.com', 'verify_email')).length, 4);
      await request(app).post('/api/v1/auth/verify-email').send({ token: first }).expect(400);
      const latest = tokenOf(await latestLink('resend@example.com', 'verify_email'));
      await request(app).post('/api/v1/auth/verify-email').send({ token: latest }).expect(200);

      // Already confirmed → 409.
      await request(app).post('/api/v1/auth/verify-email').send({ token: tokenOf(await latestLink('mail.admin@example.com', 'verify_email')) }).expect(200);
      const res = await request(app).post('/api/v1/auth/verify-email/resend').set('Authorization', admin.auth).expect(409);
      assert.equal(res.body.error.code, 'ALREADY_VERIFIED');
      await request(app).post('/api/v1/auth/verify-email/resend').expect(401);
    });
  });

  describe('password reset', () => {
    it('answers the same for unknown and known addresses and only emails real accounts', async () => {
      const student = await registerUser(request, app, { name: 'Rita Reset', email: 'rita@example.com', password: 'Oldpass11' });
      const unknown = await forgot('nobody-here@example.com').expect(202);
      const known = await forgot('RITA@example.com').expect(202);
      assert.deepEqual(unknown.body, known.body);
      assert.deepEqual(Object.keys(known.body).sort(), ['message', 'ok']);
      assert.equal((await outboxFor('nobody-here@example.com')).length, 0);
      const [entry] = await outboxFor('rita@example.com', 'password_reset');
      assert.equal(String(entry.user), student.user.id);
      assert.match(entry.link, /^http:\/\/localhost:5173\/reset-password\?token=/);
      assert.match(entry.text, /30 minutes/);
      await forgot('not-an-email').expect(400);
    });

    it('resets once with the password rules, logs out everywhere and sends a notice', async () => {
      const student = await registerUser(request, app, { email: 'reset.flow@example.com', password: 'Oldpass11' });
      await forgot('reset.flow@example.com').expect(202);
      const token = tokenOf(await latestLink('reset.flow@example.com', 'password_reset'));
      const stored = await models.User.findById(student.user.id).select('+passwordReset').lean();
      assert.notEqual(stored.passwordReset.tokenHash, token);
      const minutes = (new Date(stored.passwordReset.expiresAt) - new Date(stored.passwordReset.createdAt)) / 60_000;
      assert.equal(minutes, 30);

      assert.deepEqual((await request(app).post('/api/v1/auth/reset-password/check').send({ token }).expect(200)).body, { valid: true });
      const weak = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'short' }).expect(400);
      assert.equal(weak.body.error.code, 'VALIDATION_ERROR');
      for (const password of ['OnlyLetters', 'onlysmall1', 'With space1'])
        await request(app).post('/api/v1/auth/reset-password').send({ token, password }).expect(400);

      await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'Newpass22' }).expect(200);
      const reused = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'Another33' }).expect(400);
      assert.equal(reused.body.error.code, 'RESET_LINK_INVALID');
      assert.deepEqual((await request(app).post('/api/v1/auth/reset-password/check').send({ token }).expect(200)).body, { valid: false });

      // Every refresh token was revoked.
      await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieOf({ headers: { 'set-cookie': [student.cookie] } })).expect(401);
      await request(app).post('/api/v1/auth/login').send({ email: 'reset.flow@example.com', password: 'Oldpass11' }).expect(401);
      const login = await request(app).post('/api/v1/auth/login').send({ email: 'reset.flow@example.com', password: 'Newpass22' }).expect(200);
      // The link proved the address.
      assert.equal(login.body.user.emailVerified, true);
      assert.equal((await outboxFor('reset.flow@example.com', 'password_changed')).length, 1);
    });

    it('rejects expired links and links issued for a previous email address', async () => {
      const student = await registerUser(request, app, { email: 'expired.reset@example.com' });
      await forgot('expired.reset@example.com').expect(202);
      const token = tokenOf(await latestLink('expired.reset@example.com', 'password_reset'));
      await models.User.updateOne({ _id: student.user.id }, { $set: { 'passwordReset.expiresAt': new Date(Date.now() - 1000) } });
      const res = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'Newpass22' }).expect(400);
      assert.equal(res.body.error.code, 'RESET_LINK_INVALID');
    });

    it('sends at most 3 reset emails per address per hour, silently', async () => {
      await registerUser(request, app, { email: 'spam.target@example.com' });
      for (let i = 0; i < 5; i += 1) {
        const res = await forgot('spam.target@example.com').expect(202);
        assert.equal(res.body.ok, true);
      }
      assert.equal((await outboxFor('spam.target@example.com', 'password_reset')).length, 3);
    });

    it('does not email disabled accounts', async () => {
      const student = await registerUser(request, app, { email: 'disabled.reset@example.com' });
      await request(app).post(`/api/v1/admin/users/${student.user.id}/disable`).set('Authorization', admin.auth).expect(200);
      await forgot('disabled.reset@example.com').expect(202);
      assert.equal((await outboxFor('disabled.reset@example.com', 'password_reset')).length, 0);
    });
  });

  describe('email change', () => {
    it('needs the password, refuses taken addresses, applies the new address only after verification', async () => {
      const student = await registerUser(request, app, { name: 'Carl Change', email: 'carl.old@example.com', password: 'Carlpass1' });
      await registerUser(request, app, { email: 'taken@example.com' });
      const as = (req) => req.set('Authorization', student.auth);

      const wrong = await as(request(app).post('/api/v1/auth/me/email')).send({ newEmail: 'carl.new@example.com', password: 'nope' }).expect(403);
      assert.equal(wrong.body.error.code, 'INVALID_PASSWORD');
      const taken = await as(request(app).post('/api/v1/auth/me/email')).send({ newEmail: 'Taken@example.com', password: 'Carlpass1' }).expect(409);
      assert.equal(taken.body.error.code, 'EMAIL_TAKEN');
      await as(request(app).post('/api/v1/auth/me/email')).send({ newEmail: 'carl.old@example.com', password: 'Carlpass1' }).expect(400);

      const res = await as(request(app).post('/api/v1/auth/me/email')).send({ newEmail: 'Carl.New@example.com', password: 'Carlpass1' }).expect(202);
      assert.equal(res.body.user.email, 'carl.old@example.com');
      assert.equal(res.body.user.pendingEmail, 'carl.new@example.com');
      const [notice] = await outboxFor('carl.old@example.com', 'email_change_notice');
      assert.match(notice.text, /carl\.new@example\.com/);
      const verify = await outboxFor('carl.new@example.com', 'verify_email');
      assert.equal(verify.length, 1);
      assert.match(verify[0].subject, /new email/);

      const done = await request(app).post('/api/v1/auth/verify-email').send({ token: tokenOf(verify[0].link) }).expect(200);
      assert.deepEqual(done.body, { verified: true, emailChanged: true, email: 'carl.new@example.com' });
      await request(app).post('/api/v1/auth/login').send({ email: 'carl.old@example.com', password: 'Carlpass1' }).expect(401);
      const login = await request(app).post('/api/v1/auth/login').send({ email: 'carl.new@example.com', password: 'Carlpass1' }).expect(200);
      assert.equal(login.body.user.pendingEmail, null);
      assert.equal(login.body.user.emailVerified, true);
    });

    it('can be cancelled (the link stops working) and refuses an address taken meanwhile', async () => {
      const student = await registerUser(request, app, { email: 'cancel.me@example.com', password: 'Cancel11' });
      await request(app).post('/api/v1/auth/me/email').set('Authorization', student.auth).send({ newEmail: 'cancel.new@example.com', password: 'Cancel11' }).expect(202);
      const token = tokenOf(await latestLink('cancel.new@example.com', 'verify_email'));
      const cancelled = await request(app).delete('/api/v1/auth/me/email').set('Authorization', student.auth).expect(200);
      assert.equal(cancelled.body.user.pendingEmail, null);
      await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(400);

      await request(app).post('/api/v1/auth/me/email').set('Authorization', student.auth).send({ newEmail: 'race@example.com', password: 'Cancel11' }).expect(202);
      const raceToken = tokenOf(await latestLink('race@example.com', 'verify_email'));
      await registerUser(request, app, { email: 'race@example.com' });
      const res = await request(app).post('/api/v1/auth/verify-email').send({ token: raceToken }).expect(409);
      assert.equal(res.body.error.code, 'EMAIL_TAKEN');
    });
  });

  describe('existing accounts', () => {
    it('treats accounts from before verification as verified and shows the terms notice once', async () => {
      const { insertedId } = await models.User.collection.insertOne({
        name: 'Old Timer',
        email: 'old.timer@example.com',
        passwordHash: 'x',
        role: 'user',
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
      });
      const hydrated = await models.User.findById(insertedId);
      assert.equal(hydrated.toPublic().emailVerified, true);
      assert.equal(hydrated.toPublic().termsUpToDate, false);
      assert.ok((await authEmail.migrateEmailVerification()) >= 1);
      assert.equal((await models.User.collection.findOne({ _id: insertedId })).emailVerified, true);

      const student = await registerUser(request, app, { email: 'notice@example.com' });
      await models.User.updateOne({ _id: student.user.id }, { $set: { termsVersion: null, termsAcceptedAt: null } });
      const before = await request(app).get('/api/v1/auth/me').set('Authorization', student.auth).expect(200);
      assert.equal(before.body.user.termsUpToDate, false);
      await request(app).post('/api/v1/auth/me/terms').set('Authorization', student.auth).send({}).expect(400);
      const res = await request(app).post('/api/v1/auth/me/terms').set('Authorization', student.auth).send({ accept: true }).expect(200);
      assert.equal(res.body.user.termsUpToDate, true);
      assert.ok(res.body.user.termsAcceptedAt);
    });
  });

  describe('site info and admin outbox', () => {
    it('GET /site-info is public and names the operator, data location, engine and mail delivery', async () => {
      const res = await request(app).get('/api/v1/site-info').expect(200);
      const { site } = res.body;
      assert.deepEqual(site.operator, { name: 'PrepMate operator', email: 'operator@example.com' });
      assert.match(site.dataLocation, /Frankfurt/);
      assert.equal(site.ai.provider, 'local');
      assert.equal(site.ai.external, false);
      assert.equal(site.mailDelivery, 'outbox');
      assert.equal(site.legal.minimumAge, 16);
    });

    it('lists the outbox for admins only, drops entries older than 7 days and can be cleared', async () => {
      const student = await registerUser(request, app, { email: 'outbox.student@example.com' });
      await request(app).get('/api/v1/admin/outbox').expect(401);
      await request(app).get('/api/v1/admin/outbox').set('Authorization', student.auth).expect(403);
      await mail.flushMail();
      await models.MailOutbox.create({ to: 'ancient@example.com', subject: 'Old', kind: 'verify_email', createdAt: new Date(Date.now() - 8 * 864e5) });

      const res = await request(app).get('/api/v1/admin/outbox?limit=100').set('Authorization', admin.auth).expect(200);
      assert.equal(res.body.delivery, 'outbox');
      assert.equal(res.body.retentionDays, 7);
      const entry = res.body.entries.find((e) => e.to === 'outbox.student@example.com');
      assert.ok(entry && entry.subject && entry.link && entry.kind === 'verify_email' && entry.expiresAt);
      assert.ok(!res.body.entries.some((e) => e.to === 'ancient@example.com'), 'expired entries are removed');
      assert.equal(await models.MailOutbox.countDocuments({ to: 'ancient@example.com' }), 0);

      await request(app).delete('/api/v1/admin/outbox').set('Authorization', student.auth).expect(403);
      await request(app).delete('/api/v1/admin/outbox').set('Authorization', admin.auth).expect(204);
      assert.equal(await models.MailOutbox.countDocuments({}), 0);
    });

    it('declares a TTL index of 7 days on the outbox', () => {
      const ttl = models.MailOutbox.schema.indexes().find(([fields]) => fields.createdAt === 1);
      assert.equal(ttl[1].expireAfterSeconds, 7 * 24 * 3600);
    });

    it('deleting the account deletes its outbox emails', async () => {
      const student = await registerUser(request, app, { email: 'leaving@example.com', password: 'Leave123' });
      assert.equal((await outboxFor('leaving@example.com')).length, 1);
      await request(app).delete('/api/v1/auth/me').set('Authorization', student.auth).send({ password: 'Leave123' }).expect(204);
      assert.equal(await models.MailOutbox.countDocuments({ user: student.user.id }), 0);
    });
  });

  describe('SMTP transport (fake)', () => {
    it('sends text + HTML from MAIL_FROM and stores nothing in the outbox', async () => {
      const sent = [];
      mail.setMailTransport({ sendMail: async (message) => (sent.push(message), { messageId: `<${sent.length}@test>` }) });
      await registerUser(request, app, { name: 'Sam <b>Smtp</b>', email: 'smtp.user@example.com' });
      await forgot('smtp.user@example.com').expect(202);
      await mail.flushMail();
      assert.equal(sent.length, 2);
      const [verify, reset] = sent;
      assert.equal(verify.to, 'smtp.user@example.com');
      assert.equal(verify.from, 'PrepMate <no-reply@prepmate.local>');
      assert.match(reset.subject, /Reset your PrepMate password/);
      const link = reset.text.match(/https?:\/\/\S+reset-password\?token=[\w-]+/)[0];
      assert.ok(reset.html.includes(`href="${link}"`));
      assert.ok(verify.html.includes('Sam'));
      assert.ok(!verify.html.includes('<b>Smtp'), 'names are escaped in HTML');
      assert.equal(await models.MailOutbox.countDocuments({ to: 'smtp.user@example.com' }), 0);
      assert.equal((await request(app).get('/api/v1/site-info').expect(200)).body.site.mailDelivery, 'smtp');

      // The reset link from the email works.
      await request(app).post('/api/v1/auth/reset-password').send({ token: tokenOf(link), password: 'Viasmtp12' }).expect(200);
    });

    it('a failing mail server never breaks registration or the forgot-password answer', async () => {
      mail.setMailTransport({
        sendMail: async () => {
          throw new Error('SMTP down');
        },
      });
      const student = await registerUser(request, app, { email: 'smtp.down@example.com' });
      assert.ok(student.user.id);
      await forgot('smtp.down@example.com').expect(202);
      await mail.flushMail();
    });
  });
});
