/** AI_MODE=local (default): Ollama is never contacted, by any endpoint, job or grading. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';
import { startFakeOllama } from '../helpers/fakeOllama.js';

let fake;
delete process.env.AI_MODE;
process.env.OLLAMA_HEALTH_CACHE_MS = '0';
process.env.ADMIN_EMAILS = 'admin.local@example.com';

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');

describe('AI_MODE=local makes no local-AI call', { skip }, () => {
  let app;
  let request;
  let models;
  let admin;

  const api = (method, url) => request(app)[method](`/api/v1${url}`).set('Authorization', admin.auth);

  before(async () => {
    fake = await startFakeOllama();
    process.env.OLLAMA_URL = fake.url;
    ({ app, request, models } = await startTestApp({ withQueue: true }));
    admin = await registerUser(request, app, { email: 'admin.local@example.com' });
  });
  after(async () => {
    await stopTestApp();
    await fake?.close();
  });

  it('status, test, admin system info, generation and grading work without contacting Ollama', async () => {
    const { logLocalAiMode } = await import('../../src/services/localAi/startup.js');
    logLocalAiMode();
    const { localAi } = (await api('get', '/local-ai/status?refresh=true').expect(200)).body;
    assert.deepEqual([localAi.mode, localAi.state, localAi.enabled, localAi.ready, localAi.error], ['local', 'off', false, false, null]);
    assert.ok(localAi.recommended.length >= 3, 'the setup help is still there');
    const { test } = (await api('post', '/local-ai/test').send({}).expect(200)).body;
    assert.deepEqual([test.ok, test.state], [false, 'off']);
    assert.equal((await api('get', '/admin/system').expect(200)).body.system.localAi.state, 'off');

    const { subject } = (await api('post', '/subjects').send({ name: 'Offline', language: 'az' }).expect(201)).body;
    await api('post', `/subjects/${subject.id}/materials`).attach('files', TXT).expect(201);
    let { job } = (await api('post', `/subjects/${subject.id}/generate`).send({ tz: 'Europe/Vilnius' }).expect(202)).body;
    for (let i = 0; i < 300 && ['queued', 'running'].includes(job.status); i += 1) {
      await sleep(50);
      ({ job } = (await api('get', `/jobs/${job.id}`).expect(200)).body);
    }
    assert.equal(job.status, 'completed', job.error);
    assert.equal((await api('get', `/subjects/${subject.id}/local-ai`).expect(200)).body.localAi.enabled, false);
    assert.equal((await api('post', `/subjects/${subject.id}/local-ai/run`).expect(409)).body.error.code, 'LOCAL_AI_OFF');

    const { mockExam } = (await api('post', `/subjects/${subject.id}/mock-exams`).send({ questionCount: 12 }).expect(201)).body;
    const index = mockExam.items.findIndex((item) => item.type === 'open');
    await api('post', `/mock-exams/${mockExam.id}/answers`).send({ index, answer: 'Culture and teams shape behaviour in organisations.' }).expect(200);

    assert.equal(await models.AiEnhancement.countDocuments({}), 0);
    assert.equal(fake.requests.length, 0, JSON.stringify(fake.requests.map((r) => r.path)));
  });
});
