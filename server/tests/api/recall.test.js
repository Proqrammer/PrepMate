import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { recallCases } from '../helpers/recallCases.js';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

// Must be set before the app (and config/env.js) is imported by startTestApp.
process.env.ADMIN_EMAILS = 'recall.admin@example.com';

describe('recall API', { skip }, () => {
  let ctx;
  after(stopTestApp);

  recallCases(async () => {
    const { app, request, models } = await startTestApp();
    const user = async (overrides) => {
      const { user: { id }, auth } = await registerUser(request, app, overrides);
      return { id, auth };
    };
    ctx = { app, request, models, admin: await user({ email: 'recall.admin@example.com' }), alice: await user(), bob: await user() };
    return ctx;
  });

  it('deleting the account removes answers and events', async () => {
    const { app, request, models, alice } = ctx;
    const api = (method, url) => request(app)[method](`/api/v1${url}`).set('Authorization', alice.auth);
    const { subject } = (await api('post', '/subjects').send({ name: 'Second' }).expect(201)).body;
    const { questions } = (await api('post', `/subjects/${subject.id}/recall/questions`).send({ items: [{ text: 'What is a system?' }], origin: 'own' }).expect(201)).body;
    const attempt = { owner: alice.id, subject: subject.id, question: questions[0].id, day: '2026-01-01', result: 'none' };
    await models.RecallAttempt.create(attempt);
    await api('delete', '/auth/me').send({ password: 'Secret123' }).expect(204);
    assert.equal(await models.RecallAttempt.countDocuments({ owner: alice.id }), 0);
    assert.equal(await models.UsageEvent.countDocuments({ owner: alice.id }), 0);
  });
});
