import './helpers/setLocalEnv.js';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { Job, Material, Question, StudyPlan, Subject, Topic, User } from '../../src/models/index.js';
import { __setProviderForTests } from '../../src/services/ai/index.js';
import { enqueueGenerationJob, initQueue, stopQueue } from '../../src/jobs/queue.js';
import { env } from '../../src/config/env.js';
import { useMemoryDatabase } from '../helpers/memoryDb.js';

// Uses the test database of MONGODB_URI_TEST (mongodb://127.0.0.1:27017/prepmate_test), or one in memory.
const base = process.env.MONGODB_URI_TEST;
const uri = base ? base.replace(/\/([^/?]*)(\?|$)/, (_, db, q) => `/${db || 'prepmate_test'}_local_${process.pid}${q}`) : 'mongodb://127.0.0.1:1/memory';
if (!base) useMemoryDatabase();
const read = (name) => fs.readFileSync(new URL(`../fixtures/local/${name}`, import.meta.url), 'utf8');

const waitForJob = async (jobId, timeoutMs = 30_000) => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const job = await Job.findById(jobId).lean();
    if (job && ['completed', 'failed'].includes(job.status)) return job;
    if (Date.now() > deadline) throw new Error(`Job ${jobId} did not finish (status ${job?.status})`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

describe('generation pipeline with the free local engine (MongoDB)', () => {
  let user;
  let subject;
  let aiCalls = 0;

  before(async () => {
    assert.equal(env.AI_PROVIDER, 'local');
    mongoose.set('sanitizeFilter', true);
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    await mongoose.connection.dropDatabase();
    // Any AI call would be a bug in local mode.
    __setProviderForTests({ name: 'forbidden', complete: async () => { aiCalls += 1; throw new Error('AI must not be called'); } });
    user = await User.create({ name: 'Test Student', email: 'local@example.com', passwordHash: 'x' });
    subject = await Subject.create({ owner: user._id, name: 'Strategy', language: 'az', examDate: new Date(Date.now() + 14 * 86_400_000) });
    await Material.create([
      { owner: user._id, subject: subject._id, originalName: 'rbv-lecture.pdf', kind: 'pdf', text: read('rbv-lecture.txt'), charCount: 1, status: 'ready' },
      { owner: user._id, subject: subject._id, originalName: 'design.pptx', kind: 'pptx', text: read('design-thinking-slides.txt'), charCount: 1, status: 'ready' },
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

  test('generates notes, questions and a plan without any AI call', async () => {
    const job = await waitForJob((await enqueueGenerationJob({ userId: user._id, subjectId: subject._id }))._id);
    assert.equal(job.status, 'completed', job.error);
    assert.equal(job.progress, 100);
    const topics = await Topic.find({ subject: subject._id }).sort({ order: 1 }).lean();
    const questions = await Question.find({ subject: subject._id }).lean();
    const plan = await StudyPlan.findOne({ subject: subject._id }).lean();
    assert.ok(topics.length >= 6);
    assert.ok(topics.every((t) => t.explanation.startsWith('## ') && t.sourceMaterials.length >= 1 && t.isSupplementary === false));
    // The notes stay in the language of the materials; the explanations of the questions use the subject's (az).
    assert.doesNotMatch(topics.map((t) => t.explanation).join(), /[əƏ]/);
    assert.ok(questions.some((q) => /[əƏ]/.test(q.explanation ?? '')), 'question explanations in the subject language');
    assert.ok(questions.length >= topics.length * 2);
    assert.ok(questions.every((q) => topics.some((t) => String(t._id) === String(q.topic))));
    assert.ok(questions.some((q) => q.type === 'mcq') && questions.some((q) => q.type === 'open'));
    assert.deepEqual(job.result, { topics: topics.length, questions: questions.length, planDays: plan.days.length });
    assert.ok(topics.some((t) => t.sourceMaterials.length && String(t.sourceMaterials[0])));
    assert.equal(aiCalls, 0);
  });

  test('questions-only regeneration keeps topics and links questions to them', async () => {
    const topicIds = (await Topic.find({ subject: subject._id }).lean()).map((t) => String(t._id)).sort();
    const oldQuestionIds = new Set((await Question.find({ subject: subject._id }).lean()).map((q) => String(q._id)));
    const job = await waitForJob((await enqueueGenerationJob({ userId: user._id, subjectId: subject._id, parts: ['questions'] }))._id);
    assert.equal(job.status, 'completed', job.error);
    assert.deepEqual((await Topic.find({ subject: subject._id }).lean()).map((t) => String(t._id)).sort(), topicIds);
    const questions = await Question.find({ subject: subject._id }).lean();
    assert.ok(questions.length > 0 && questions.every((q) => !oldQuestionIds.has(String(q._id))));
    assert.ok(questions.every((q) => q.topic && topicIds.includes(String(q.topic))));
    assert.ok(new Set(questions.map((q) => String(q.topic))).size >= topicIds.length / 2, 'questions spread over the existing topics');
    assert.equal(aiCalls, 0);
  });

  test('notes-only regeneration re-links existing questions', async () => {
    const count = await Question.countDocuments({ subject: subject._id });
    const job = await waitForJob((await enqueueGenerationJob({ userId: user._id, subjectId: subject._id, parts: ['notes'] }))._id);
    assert.equal(job.status, 'completed', job.error);
    const topics = await Topic.find({ subject: subject._id }).lean();
    const questions = await Question.find({ subject: subject._id }).lean();
    assert.equal(questions.length, count);
    assert.ok(questions.every((q) => topics.some((t) => String(t._id) === String(q.topic))));
    assert.equal(aiCalls, 0);
  });

  test('a subject deleted while the engine runs writes nothing', async () => {
    const doomed = await Subject.create({ owner: user._id, name: 'Doomed', language: 'en' });
    await Material.create({ owner: user._id, subject: doomed._id, originalName: 'x.txt', kind: 'text', text: read('motivation-theories-pdf.txt'), charCount: 1, status: 'ready' });
    const queued = await enqueueGenerationJob({ userId: user._id, subjectId: doomed._id });
    await Subject.deleteOne({ _id: doomed._id });
    const job = await waitForJob(queued._id);
    assert.equal(job.status, 'failed');
    for (const Model of [Topic, Question, StudyPlan]) assert.equal(await Model.countDocuments({ subject: doomed._id }), 0);
  });
});
