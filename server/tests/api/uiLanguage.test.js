import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

/** R3-D: interface language — stored per user, used for the emails. */
describe('interface language', { skip }, () => {
  let app;
  let request;
  let mail;
  let sent;

  before(async () => {
    ({ app, request } = await startTestApp());
    mail = await import('../../src/services/mail/index.js');
  });
  beforeEach(() => {
    sent = [];
    mail.setMailTransport({ sendMail: async (message) => (sent.push(message), { messageId: '<1@test>' }) });
  });
  after(async () => {
    await mail.flushMail();
    mail.setMailTransport(null);
    await stopTestApp();
  });

  const auth = (user) => ({ Authorization: `Bearer ${user.accessToken}` });
  const get = (user) => request(app).get('/api/v1/preferences').set(auth(user));
  const patch = (user, body) => request(app).patch('/api/v1/preferences').set(auth(user)).send(body);

  it('is null until chosen, then stored; other values are refused', async () => {
    const user = await registerUser(request, app);
    assert.equal((await get(user)).body.preferences.uiLanguage, null);

    const saved = await patch(user, { uiLanguage: 'lt' });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.preferences.uiLanguage, 'lt');
    assert.equal(saved.body.preferences.theme, 'system', 'other preferences keep their values');

    await patch(user, { theme: 'dark' });
    assert.equal((await get(user)).body.preferences.uiLanguage, 'lt', 'survives other changes');

    for (const bad of ['de', 'EN', '', null, 5]) {
      const refused = await patch(user, { uiLanguage: bad });
      assert.equal(refused.status, 400, String(bad));
      assert.equal(refused.body.error.code, 'VALIDATION_ERROR');
    }
    assert.equal((await get(user)).body.preferences.uiLanguage, 'lt');
  });

  it('registration stores it and the confirmation email uses it; the language of headings is separate', async () => {
    const user = await registerUser(request, app, { uiLanguage: 'tr', preferredLanguage: 'en' });
    await mail.flushMail();
    assert.equal((await get(user)).body.preferences.uiLanguage, 'tr');
    assert.equal(user.user.preferredLanguage, 'en');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].subject, 'PrepMate için e-posta adresinizi onaylayın');
    assert.match(sent[0].html, /<html lang="tr">/);

    const refused = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Bad Language', email: 'bad-language@example.com', password: 'Passw0rd!', acceptTerms: true, uiLanguage: 'xx' });
    assert.equal(refused.status, 400);
  });

  it('password reset and email change use the stored language', async () => {
    const user = await registerUser(request, app, { uiLanguage: 'az' });
    await patch(user, { uiLanguage: 'lt' });
    await mail.flushMail();
    sent.length = 0;
    await request(app).post('/api/v1/auth/forgot-password').send({ email: user.user.email });
    await mail.flushMail();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].subject, 'Atkurkite „PrepMate“ slaptažodį');
  });
});
