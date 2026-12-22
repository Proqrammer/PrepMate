import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

describe('shared question lists API', { skip }, () => {
  let app;
  let request;
  let models;
  let alice;
  let bob;
  let subject;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });

  before(async () => {
    ({ app, request, models } = await startTestApp());
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    subject = (await api(alice).post('/subjects').send({ name: 'Systems' }).expect(201)).body.subject;
    await api(alice).post(`/subjects/${subject.id}/exam-questions`).send({ text: '1. What is an open system?\n2. What is synergy?' }).expect(201);
  });
  after(stopTestApp);

  it('shares, imports without duplicates and stops', async () => {
    // Two requests at once: still one link.
    const [first, second] = await Promise.all([api(alice).post(`/subjects/${subject.id}/share`), api(alice).post(`/subjects/${subject.id}/share`)]);
    const { token } = first.body;
    assert.equal(second.body.token, token);
    assert.equal(first.body.count, 2);
    assert.equal(await models.SharedList.countDocuments({}), 1);

    const list = (await request(app).get(`/api/v1/shared-lists/${token}`).expect(200)).body;
    assert.deepEqual([list.name, list.count, list.questions.length], ['Systems', 2, 2]);

    const imported = (await api(bob).post(`/shared-lists/${token}/import`).send({}).expect(201)).body;
    assert.equal(imported.added, 2);
    const again = (await api(bob).post(`/shared-lists/${token}/import`).send({ subjectId: imported.subjectId }).expect(201)).body;
    assert.deepEqual(again, { subjectId: imported.subjectId, added: 0 });
    const own = (await api(bob).get(`/subjects/${imported.subjectId}/exam-questions`).expect(200)).body.examQuestions;
    assert.deepEqual(own.map((q) => q.text), ['What is an open system?', 'What is synergy?']);

    await api(alice).delete(`/subjects/${subject.id}/share`).expect(204);
    await request(app).get(`/api/v1/shared-lists/${token}`).expect(404);
  });

  it('a deleted subject takes its link with it', async () => {
    const { token } = (await api(alice).post(`/subjects/${subject.id}/share`).expect(200)).body;
    await api(alice).delete(`/subjects/${subject.id}`).expect(204);
    await request(app).get(`/api/v1/shared-lists/${token}`).expect(404);
    assert.equal(await models.SharedList.countDocuments({ subject: subject.id }), 0);
  });
});
