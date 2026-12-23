/** Background queue of the local AI: hanging model, crash, late writes after Skip, turns between students. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';
import { startFakeOllama } from '../helpers/fakeOllama.js';

let fake;
process.env.AI_MODE = 'hybrid';
process.env.OLLAMA_HEALTH_CACHE_MS = '0';
process.env.OLLAMA_TIMEOUT_MS = '250';

describe('local AI queue', { skip }, () => {
  let app;
  let request;
  let models;
  let enhancement;
  let ann;
  let ben;

  const api = (user, method, url) => request(app)[method](`/api/v1${url}`).set('Authorization', user.auth);
  const newSubject = async (user, topicCount = 4) => {
    const { subject } = (await api(user, 'post', '/subjects').send({ name: 'Queue', language: 'az' }).expect(201)).body;
    await models.Topic.insertMany(
      Array.from({ length: topicCount }, (_, i) => ({
        owner: user.user.id,
        subject: subject.id,
        order: i,
        title: `Employee motivation ${i}`,
        summary: 'Motivation is the process that starts, guides and maintains the behaviour of employees at work.',
        explanation: 'The two-factor theory of Herzberg separates hygiene factors from motivators. Hygiene factors prevent dissatisfaction, but they do not motivate people by themselves.',
        keyPoints: ['Managers should understand the needs of their employees before they choose rewards.'],
      })),
    );
    return subject;
  };
  const runOf = (subject) => models.AiEnhancement.findOne({ subject: subject.id }).lean();

  before(async () => {
    fake = await startFakeOllama();
    process.env.OLLAMA_URL = fake.url.replace('http://', 'http://user:hunter2@');
    ({ app, request, models } = await startTestApp());
    enhancement = await import('../../src/services/localAi/enhancement.service.js');
    ann = await registerUser(request, app);
    ben = await registerUser(request, app);
  });
  beforeEach(() => {
    fake.behavior.delayMs = 0;
  });
  after(async () => {
    await enhancement?.stopEnhancementQueue();
    await stopTestApp();
    await fake?.close();
  });

  it('never shows credentials of OLLAMA_URL', async () => {
    const res = await api(ann, 'get', '/local-ai/status').expect(200);
    assert.equal(res.body.localAi.state, 'ready');
    assert.equal(res.body.localAi.url, fake.url);
    assert.ok(!JSON.stringify(res.body).includes('hunter2'));
  });

  it('gives up when the model does not answer, instead of blocking the queue for every topic', async () => {
    const subject = await newSubject(ann);
    fake.behavior.delayMs = 1500;
    const chats = fake.chats().length;
    await api(ann, 'post', `/subjects/${subject.id}/local-ai/run`).expect(202);
    await enhancement.waitForEnhancementIdle();
    const run = await runOf(subject);
    assert.equal(run.status, 'failed');
    assert.match(run.note, /does not answer in time/);
    assert.ok(fake.chats().length - chats <= 6, 'two steps with three attempts each');
  });

  it('a crash leaves the run failed (it can be started again), not running', async () => {
    const subject = await newSubject(ann, 1);
    const { find } = models.TopicTranslation;
    models.TopicTranslation.find = () => {
      throw new Error('unexpected');
    };
    try {
      await api(ann, 'post', `/subjects/${subject.id}/local-ai/run`).expect(202);
      await enhancement.waitForEnhancementIdle();
    } finally {
      models.TopicTranslation.find = find;
    }
    const run = await runOf(subject);
    assert.equal(run.status, 'failed');
    assert.match(run.note, /unexpected error/);
    await api(ann, 'post', `/subjects/${subject.id}/local-ai/run`).expect(202);
    await enhancement.waitForEnhancementIdle();
    assert.equal((await runOf(subject)).status, 'completed');
  });

  it('Skip is final: the stopped run does not write over it', async () => {
    const subject = await newSubject(ann);
    fake.behavior.delayMs = 100;
    await api(ann, 'post', `/subjects/${subject.id}/local-ai/run`).expect(202);
    for (let i = 0; i < 100 && !(await runOf(subject)).phase; i += 1) await sleep(10);
    await api(ann, 'post', `/subjects/${subject.id}/local-ai/skip`).expect(200);
    await enhancement.waitForEnhancementIdle();
    const run = await runOf(subject);
    assert.equal(run.status, 'cancelled');
    assert.equal(run.phase, null);
    assert.match(run.note, /^Skipped/);
  });

  it('students take turns; runs of a stopped server become resumable', async () => {
    await enhancement.stopEnhancementQueue();
    const subjects = [await newSubject(ann, 1), await newSubject(ann, 1), await newSubject(ben, 1)];
    for (const [i, subject] of subjects.entries()) {
      await models.AiEnhancement.create({
        owner: subject.owner, subject: subject.id, status: 'queued', language: 'az', queuedAt: new Date(Date.now() - 60_000 + i * 1000),
      });
    }
    enhancement.restartEnhancementQueue();
    await enhancement.waitForEnhancementIdle();
    const started = await Promise.all(subjects.map(async (s) => (await runOf(s)).startedAt.getTime()));
    assert.ok(started[0] < started[2] && started[2] < started[1], `order ${started.join()}`);

    await models.AiEnhancement.updateMany({ subject: subjects[0].id }, { $set: { status: 'running' } });
    await enhancement.recoverInterruptedEnhancements();
    assert.equal((await runOf(subjects[0])).status, 'interrupted');
    await api(ann, 'post', `/subjects/${subjects[0].id}/local-ai/run`).expect(202);
    await enhancement.waitForEnhancementIdle();
    assert.equal((await runOf(subjects[0])).status, 'completed');
  });
});
