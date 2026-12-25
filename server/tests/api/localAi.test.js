/**
 * R3-C: hybrid mode end to end against a fake Ollama server — status, test translation, generation
 * followed by background translation/simple explanations, translation storage, user-edit protection,
 * Skip/resume, LLM grading with fallback, and the enhancement being skipped when Ollama is down.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';
import { startFakeOllama } from '../helpers/fakeOllama.js';

let fake;
// Must be set before the app (and config/env.js) is imported by startTestApp.
process.env.AI_MODE = 'hybrid';
process.env.OLLAMA_HEALTH_CACHE_MS = '0';
process.env.OLLAMA_GRADING_TIMEOUT_MS = '1500';
process.env.ADMIN_EMAILS = 'operator@example.com';

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');

describe('local AI (Ollama) in hybrid mode', { skip }, () => {
  let app;
  let request;
  let models;
  let enhancement;
  let alice;
  let bob;
  let subject;
  let topics;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    patch: (url) => request(app).patch(`/api/v1${url}`).set('Authorization', user.auth),
  });

  const waitForJob = async (user, jobId) => {
    for (let i = 0; i < 400; i += 1) {
      const { job } = (await api(user).get(`/jobs/${jobId}`).expect(200)).body;
      if (job.status === 'completed') return job;
      if (job.status === 'failed') throw new Error(`generation failed: ${job.error}`);
      await sleep(50);
    }
    throw new Error('generation did not finish');
  };

  /** Polls the run; collects every step text seen. */
  const waitForRun = async (user, subjectId, seen = []) => {
    for (let i = 0; i < 600; i += 1) {
      const { localAi } = (await api(user).get(`/subjects/${subjectId}/local-ai`).expect(200)).body;
      if (localAi.run?.step) seen.push(localAi.run.step);
      if (localAi.run && !['queued', 'running'].includes(localAi.run.status)) return localAi.run;
      await sleep(15);
    }
    throw new Error('local-AI run did not finish');
  };

  const translationsOf = async (user, subjectId) => (await api(user).get(`/subjects/${subjectId}/translations`).expect(200)).body;

  before(async () => {
    fake = await startFakeOllama();
    process.env.OLLAMA_URL = fake.url;
    ({ app, request, models } = await startTestApp({ withQueue: true }));
    enhancement = await import('../../src/services/localAi/enhancement.service.js');
    alice = await registerUser(request, app, { name: 'Ali Student', email: 'operator@example.com' });
    bob = await registerUser(request, app);
  });
  after(async () => {
    await enhancement?.stopEnhancementQueue();
    await stopTestApp();
    await fake?.close();
  });

  it('reports the status (auth required) and runs the test translation', async () => {
    await request(app).get('/api/v1/local-ai/status').expect(401);
    await api(bob).get('/local-ai/status').expect(403);
    await api(bob).post('/local-ai/test').send({ language: 'az' }).expect(403);
    const { localAi } = (await api(alice).get('/local-ai/status?refresh=true').expect(200)).body;
    assert.equal(localAi.mode, 'hybrid');
    assert.equal(localAi.state, 'ready');
    assert.equal(localAi.version, '0.12.0');
    assert.deepEqual(localAi.configured, { smart: 'gemma3:4b', fast: 'gemma3:4b' });
    assert.ok(localAi.recommended.length >= 3);

    const { test } = (await api(alice).post('/local-ai/test').send({ language: 'az' }).expect(200)).body;
    assert.equal(test.ok, true);
    assert.equal(test.language, 'az');
    assert.match(test.output, /^AZ: Supply chain management/);
    await api(alice).post('/local-ai/test').send({ language: 'xx' }).expect(400);
  });

  it('generates with the local engine without queuing background translation or simple explanations', async () => {
    subject = (await api(alice).post('/subjects').send({ name: 'Organizational Behaviour', language: 'az' }).expect(201)).body.subject;
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).expect(201);
    const { job } = (await api(alice).post(`/subjects/${subject.id}/generate`).send({}).expect(202)).body;
    const done = await waitForJob(alice, job.id);
    assert.equal(done.result.enhancement, undefined, 'background note translation and simple explanations are disabled');
    assert.ok(done.result.topics > 0);

    topics = (await api(alice).get(`/subjects/${subject.id}/topics`).expect(200)).body.topics;
    const { language, translations } = await translationsOf(alice, subject.id);
    assert.equal(language, 'az');
    assert.equal(translations.length, 0);
  });

  it('per-subject switches stay off and owner scoping is enforced', async () => {
    await api(bob).get(`/subjects/${subject.id}/local-ai`).expect(404);
    await api(bob).get(`/subjects/${subject.id}/translations`).expect(404);
    await api(bob).post(`/subjects/${subject.id}/local-ai/run`).expect(404);
    await api(alice).patch(`/subjects/${subject.id}/local-ai`).send({}).expect(400);
    await api(alice).patch(`/subjects/${subject.id}/local-ai`).send({ translate: 'yes' }).expect(400);

    const { settings } = (await api(alice).patch(`/subjects/${subject.id}/local-ai`).send({ simple: false }).expect(200)).body;
    assert.deepEqual(settings, { translate: false, simple: false });

    const { run } = (await api(alice).post(`/subjects/${subject.id}/local-ai/run`).expect(202)).body;
    assert.equal(run.status, 'queued');
    const finished = await waitForRun(alice, subject.id);
    assert.equal(finished.status, 'completed');
    assert.equal(finished.total, 0);
  });

  it('grades open answers with the local AI and falls back to the local grader when it is too slow', async () => {
    const mock = (await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 12 }).expect(201)).body.mockExam;
    const opens = mock.items.map((item, index) => ({ item, index })).filter(({ item }) => item.type === 'open');
    assert.ok(opens.length >= 2, 'the mock has open questions');
    const answer = 'Organisational behaviour studies how people act in organisations, for example motivation and teams.';

    const first = (await api(alice).post(`/mock-exams/${mock.id}/answers`).send({ index: opens[0].index, answer }).expect(200)).body.item;
    assert.equal(first.score, 7);
    assert.match(first.feedback, /Fake local AI feedback/);
    assert.match(first.feedback, /lokal süni intellekt \(gemma3:4b\)/);

    fake.behavior.delayMs = 4000; // longer than OLLAMA_GRADING_TIMEOUT_MS
    const started = Date.now();
    const second = (await api(alice).post(`/mock-exams/${mock.id}/answers`).send({ index: opens[1].index, answer }).expect(200)).body.item;
    fake.behavior.delayMs = 0;
    assert.ok(Date.now() - started < 3500, 'the student does not wait for the slow model');
    assert.doesNotMatch(second.feedback, /Fake local AI/);
    assert.ok(second.score >= 0 && second.score <= 10);
  });

  it('a timed exam: submitted by the student the local AI grades it, one whose time ran out is graded by words', async () => {
    await sleep(4100); // let the slow fake answer of the previous test finish
    const answer = 'Organisational behaviour studies how people act in organisations, for example motivation and teams.';
    const start = async () => {
      const { mockExam } = (await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 12, mode: 'exam' }).expect(201)).body;
      const index = mockExam.items.findIndex((item) => item.type === 'open');
      await api(alice).post(`/mock-exams/${mockExam.id}/answers`).send({ index, answer }).expect(200);
      return { id: mockExam.id, index };
    };

    const submitted = await start();
    fake.behavior.delayMs = 400;
    const both = await Promise.all([1, 2].map(() => api(alice).post(`/mock-exams/${submitted.id}/finish`).expect(200)));
    fake.behavior.delayMs = 0;
    for (const { body } of both) {
      assert.equal(body.mockExam.status, 'completed');
      assert.equal(body.mockExam.items[submitted.index].score, 7);
      assert.match(body.mockExam.items[submitted.index].feedback, /Fake local AI feedback/);
    }

    const late = await start();
    const past = new Date(Date.now() - 60_000);
    await models.MockExam.updateOne({ _id: late.id }, { $set: { deadline: past, finishingAt: new Date() } });
    const list = () => api(alice).get(`/subjects/${subject.id}/mock-exams`).expect(200);
    const statusOf = async () => (await list()).body.mockExams.find((m) => m.id === late.id).status;
    assert.equal(await statusOf(), 'in_progress', 'an exam that is being graded is left alone, the page does not wait for it');
    await models.MockExam.updateOne({ _id: late.id }, { $set: { finishingAt: null } });
    const chats = fake.chats().length;
    assert.equal(await statusOf(), 'completed');
    assert.equal(fake.chats().length, chats, 'no call to the model');
  });

  it('a self-test answer is graded by the local AI against the outline', async () => {
    const text = '1. Herzberg two-factor theory: hygiene factors and motivators';
    await api(alice).post(`/subjects/${subject.id}/exam-questions`).send({ text }).expect(201);
    // The first study pack has put questions of its own before this one.
    const question = (await api(alice).get(`/subjects/${subject.id}/exam-questions`).expect(200)).body.examQuestions.find((q) => q.text.startsWith('Herzberg'));
    const { body } = await api(alice)
      .post(`/exam-questions/${question.id}/grade`)
      .send({ answer: 'Pay and rules only stop people from being unhappy; success and praise really drive them.' })
      .expect(200);
    assert.equal(body.result.score, 7);
    assert.match(body.result.feedback, /Fake local AI feedback/);
    assert.equal(body.examQuestion.practice.attempts, 1);
    assert.equal(body.examQuestion.practice.lastScore, 7);
  });

  it('keeps grading working with local fallback when Ollama is not running', async () => {
    await sleep(4100); // let the slow fake answer of the previous test finish
    await fake.close();
    const { localAi } = (await api(alice).get('/local-ai/status?refresh=1').expect(200)).body;
    assert.equal(localAi.state, 'not_reachable');

    const { job } = (await api(alice).post(`/subjects/${subject.id}/generate`).send({ parts: ['notes'] }).expect(202)).body;
    const done = await waitForJob(alice, job.id);
    assert.equal(done.status, 'completed');
    assert.ok(done.result.topics > 0, 'the study pack is delivered');
    assert.equal(done.result.enhancement, undefined);

    const res = await api(alice).post(`/subjects/${subject.id}/local-ai/run`).expect(409);
    assert.equal(res.body.error.code, 'LOCAL_AI_NOT_READY');
    assert.match(res.body.error.message, /Start Ollama/);

    // Grading still works (local grader).
    const mock = (await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 12 }).expect(201)).body.mockExam;
    const open = mock.items.findIndex((item) => item.type === 'open');
    const item = (await api(alice).post(`/mock-exams/${mock.id}/answers`).send({ index: open, answer: 'Motivation and teams in organisations.' }).expect(200)).body.item;
    assert.doesNotMatch(item.feedback, /local AI/i);

    await fake.reopen();
    fake.state.models = [];
    const missing = (await api(alice).get('/local-ai/status?refresh=1').expect(200)).body.localAi;
    assert.equal(missing.state, 'model_missing');
    const res2 = await api(alice).post(`/subjects/${subject.id}/local-ai/run`).expect(409);
    assert.match(res2.body.error.message, /ollama pull gemma3:4b/);
    fake.state.models = ['gemma3:4b'];
  });

  it('removes existing translations with the subject', async () => {
    await models.TopicTranslation.create({
      owner: alice.user.id,
      subject: subject.id,
      topic: topics[0].id,
      language: 'az',
      simple: [{ text: 'Old simple explanation', grounded: true }],
    });
    assert.ok((await models.TopicTranslation.countDocuments({ subject: subject.id })) > 0);
    await request(app).delete(`/api/v1/subjects/${subject.id}`).set('Authorization', alice.auth).expect(204);
    assert.equal(await models.TopicTranslation.countDocuments({ subject: subject.id }), 0);
    assert.equal(await models.AiEnhancement.countDocuments({ subject: subject.id }), 0);
  });
});
