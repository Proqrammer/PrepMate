import './helpers/setEnv.js';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Job, Material, Question, StudyPlan, Subject, Topic, User } from '../../src/models/index.js';
import { __setProviderForTests } from '../../src/services/ai/index.js';
import * as mock from '../../src/services/ai/providers/mock.js';
import { LEASE_MS, RESTART_MESSAGE } from '../../src/jobs/lease.js';
import { enqueueGenerationJob, initQueue, stopQueue } from '../../src/jobs/queue.js';
import { useMemoryDatabase } from '../helpers/memoryDb.js';

// Uses a database in memory, or the test database that is provided:
//   MONGODB_URI_TEST=mongodb://127.0.0.1:27017/prepmate_unit_test node --test tests/unit/pipeline.integration.test.js
const uri = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:1/memory';
if (!process.env.MONGODB_URI_TEST) useMemoryDatabase();

const LECTURE_1 = `Resource-Based View
The Resource-Based View (RBV) explains how firms gain Competitive Advantage from internal resources. This is important for the exam.
Resources must be valuable, rare, inimitable and non-substitutable (VRIN). For example, a strong brand can be a VRIN resource.

Dynamic Capabilities
Dynamic Capabilities describe how firms renew their resources when markets change quickly.
Sensing, seizing and transforming are the three core activities of dynamic capabilities.`;

const LECTURE_2 = `Contingency Theory
Lawrence and Lorsch showed that differentiation and integration must fit the environment of the organisation.
There is no one best way to organise; the right structure depends on the situation and the environment.

Porter Five Forces
The Five Forces model analyses industry attractiveness through supplier power, buyer power and rivalry.
New entrants and substitutes also shape the profitability of an industry over time.`;

const waitForJob = async (jobId, timeoutMs = 20_000) => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const job = await Job.findById(jobId).lean();
    if (job && ['completed', 'failed'].includes(job.status)) return job;
    if (Date.now() > deadline) throw new Error(`Job ${jobId} did not finish (status ${job?.status})`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

describe('generation queue + pipeline (MongoDB)', () => {
  let user;
  let subject;

  before(async () => {
    mongoose.set('sanitizeFilter', true);
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    await mongoose.connection.dropDatabase();
    __setProviderForTests(mock, { retryBaseDelayMs: 1 });

    user = await User.create({ name: 'Test Student', email: 'student@example.com', passwordHash: 'x' });
    subject = await Subject.create({
      owner: user._id,
      name: 'Strategic Management',
      language: 'az',
      examDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
    });
    await Material.create([
      { owner: user._id, subject: subject._id, originalName: 'Lecture 1.txt', kind: 'text', text: LECTURE_1, charCount: LECTURE_1.length, status: 'ready' },
      { owner: user._id, subject: subject._id, originalName: 'Lecture 2.txt', kind: 'text', text: LECTURE_2, charCount: LECTURE_2.length, status: 'ready' },
      { owner: user._id, subject: subject._id, originalName: 'Broken.pdf', kind: 'pdf', status: 'failed', error: 'x' },
    ]);
    await initQueue();
  });

  after(async () => {
    await stopQueue({ timeoutMs: 5000 });
    __setProviderForTests(null);
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  test('generates topics, questions and a plan', async () => {
    const queued = await enqueueGenerationJob({ userId: user._id, subjectId: subject._id });
    assert.equal(queued.status, 'queued');
    const job = await waitForJob(queued._id);
    assert.equal(job.status, 'completed', job.error);
    assert.equal(job.progress, 100);
    assert.ok(job.startedAt && job.finishedAt);
    assert.equal(queued.active, true, 'a new job holds the active slot of its subject');
    assert.equal(job.active, undefined, 'a finished job releases the active slot');

    const topics = await Topic.find({ subject: subject._id }).sort({ order: 1 }).lean();
    const questions = await Question.find({ subject: subject._id }).lean();
    const plan = await StudyPlan.findOne({ subject: subject._id }).lean();
    assert.ok(topics.length >= 2);
    assert.equal(questions.length, topics.length * 5);
    assert.deepEqual(job.result, { topics: topics.length, questions: questions.length, planDays: plan.days.length });
    assert.ok(topics.every((t) => t.explanation.startsWith('## ') && t.sourceMaterials.length >= 1));
    assert.ok(questions.every((q) => topics.some((t) => String(t._id) === String(q.topic))));
    assert.equal(plan.days.length, 10);
    assert.ok((await Subject.findById(subject._id).lean()).lastGeneratedAt);
  });

  test('regeneration replaces old topics and questions', async () => {
    const oldTopicIds = (await Topic.find({ subject: subject._id }).lean()).map((t) => String(t._id));
    const oldQuestionIds = (await Question.find({ subject: subject._id }).lean()).map((q) => String(q._id));

    const job = await waitForJob((await enqueueGenerationJob({ userId: user._id, subjectId: subject._id, parts: ['notes', 'questions'] }))._id);
    assert.equal(job.status, 'completed', job.error);

    const topics = await Topic.find({ subject: subject._id }).lean();
    const questions = await Question.find({ subject: subject._id }).lean();
    assert.equal(topics.length, oldTopicIds.length);
    assert.ok(topics.every((t) => !oldTopicIds.includes(String(t._id))));
    assert.ok(questions.every((q) => !oldQuestionIds.includes(String(q._id))));
    // Plan existed and topics changed, so it was rebuilt with the new topic ids.
    const plan = await StudyPlan.findOne({ subject: subject._id }).lean();
    const planTopicIds = new Set(plan.days.flatMap((d) => d.topics.map(String)));
    assert.ok([...planTopicIds].every((id) => topics.some((t) => String(t._id) === id)));
  });

  test('plan-only keeps topics; notes-only re-links existing questions', async () => {
    const topicIds = (await Topic.find({ subject: subject._id }).lean()).map((t) => String(t._id)).sort();
    let job = await waitForJob((await enqueueGenerationJob({ userId: user._id, subjectId: subject._id, parts: ['plan'] }))._id);
    assert.equal(job.status, 'completed', job.error);
    assert.deepEqual((await Topic.find({ subject: subject._id }).lean()).map((t) => String(t._id)).sort(), topicIds);
    assert.equal(job.result.questions, 0);

    const questionCount = await Question.countDocuments({ subject: subject._id });
    job = await waitForJob((await enqueueGenerationJob({ userId: user._id, subjectId: subject._id, parts: ['notes'] }))._id);
    assert.equal(job.status, 'completed', job.error);
    const topics = await Topic.find({ subject: subject._id }).lean();
    const questions = await Question.find({ subject: subject._id }).lean();
    assert.equal(questions.length, questionCount);
    assert.ok(questions.every((q) => topics.some((t) => String(t._id) === String(q.topic))));
  });

  test('a failing AI provider fails the job, keeps the old data and gives the daily generation back', async () => {
    const before = await Topic.countDocuments({ subject: subject._id });
    const today = new Date().toISOString().slice(0, 10);
    await User.updateOne({ _id: user._id }, { $set: { usage: { day: today, generations: 1, gradings: 0 } } });
    __setProviderForTests({ name: 'down', complete: async () => { throw Object.assign(new Error('down'), { status: 503 }); } }, { retryBaseDelayMs: 1 });
    try {
      const job = await waitForJob((await enqueueGenerationJob({ userId: user._id, subjectId: subject._id }))._id);
      assert.equal(job.status, 'failed');
      assert.match(job.error, /try again/i);
      assert.equal(job.active, undefined);
      assert.equal(await Topic.countDocuments({ subject: subject._id }), before);
      assert.equal((await User.findById(user._id).lean()).usage.generations, 0, 'quota released on AI_PROVIDER_ERROR');
    } finally {
      __setProviderForTests(mock, { retryBaseDelayMs: 1 });
    }
  });

  test('stops spending AI calls and writes nothing once the subject is deleted mid-run', async () => {
    const doomed = await Subject.create({ owner: user._id, name: 'Doomed Subject', language: 'en' });
    await Material.create({
      owner: user._id, subject: doomed._id, originalName: 'L.txt', kind: 'text', text: LECTURE_1, charCount: LECTURE_1.length, status: 'ready',
    });
    const tasksAfterDelete = [];
    let deleted = false;
    __setProviderForTests(
      {
        name: 'deleting',
        async complete(args) {
          if (deleted) tasksAfterDelete.push(args.task);
          if (!deleted && args.task === 'extract_outline') {
            deleted = true;
            await Subject.deleteOne({ _id: doomed._id }); // the student deletes the subject meanwhile
          }
          return mock.complete(args);
        },
      },
      { retryBaseDelayMs: 1 },
    );
    try {
      const queued = await enqueueGenerationJob({ userId: user._id, subjectId: doomed._id });
      const job = await waitForJob(queued._id);
      assert.equal(job.status, 'failed');
      assert.equal(job.error, 'This subject no longer exists.');
      assert.ok(!tasksAfterDelete.some((task) => ['merge_topics', 'topic_notes', 'topic_questions'].includes(task)), String(tasksAfterDelete));
      for (const Model of [Topic, Question, StudyPlan]) {
        assert.equal(await Model.countDocuments({ subject: doomed._id }), 0, Model.modelName);
      }
    } finally {
      __setProviderForTests(mock, { retryBaseDelayMs: 1 });
    }
  });

  test('a job deleted while running finishes quietly without being re-created', async () => {
    const queued = await enqueueGenerationJob({ userId: user._id, subjectId: subject._id, parts: ['plan'] });
    await Job.deleteOne({ _id: queued._id });
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(await Job.countDocuments({ _id: queued._id }), 0);
  });

  test('a starting server leaves the work of another one alone', async () => {
    await stopQueue();
    const busy = await Job.create({ owner: user._id, subject: subject._id, status: 'running', active: true });
    await initQueue();
    const job = await Job.findById(busy._id).lean();
    assert.equal(job.status, 'running');
    assert.equal(job.active, true);
    await Job.deleteOne({ _id: busy._id });
  });

  test('initQueue fails jobs without a sign of life', async () => {
    await stopQueue();
    const stale = await Job.create({ owner: user._id, subject: subject._id, status: 'running', active: true });
    await Job.updateOne({ _id: stale._id }, { $set: { updatedAt: new Date(Date.now() - LEASE_MS - 1000) } }, { timestamps: false });
    await initQueue();
    const job = await Job.findById(stale._id).lean();
    assert.equal(job.status, 'failed');
    assert.equal(job.error, RESTART_MESSAGE);
    assert.equal(job.active, undefined, 'restart recovery frees the active slot');
  });
});
