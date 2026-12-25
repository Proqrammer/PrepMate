import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');
const MD = path.join(FIXTURES_DIR, 'strategy-notes.md');
const HIDDEN = ['correctOptionIndex', 'modelAnswer', 'explanation'];
const todayUtc = () => new Date().toISOString().slice(0, 10);

describe('generation, study content and mock exams API (free local engine)', { skip }, () => {
  let app;
  let request;
  let models;
  let env;
  let alice;
  let bob;
  let subject;
  let job;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });

  const waitForJob = async (user, jobId, timeoutMs = 20_000) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const res = await api(user).get(`/jobs/${jobId}`).expect(200);
      if (['completed', 'failed'].includes(res.body.job.status)) return res.body.job;
      if (Date.now() > deadline) throw new Error(`Job still ${res.body.job.status} after ${timeoutMs} ms`);
      await sleep(200);
    }
  };

  const examDate = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  before(async () => {
    ({ app, request, models } = await startTestApp({ withQueue: true }));
    ({ env } = await import('../../src/config/env.js'));
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    subject = (await api(alice).post('/subjects').send({ name: 'Organizational Behaviour', examDate }).expect(201)).body.subject;
  });
  after(stopTestApp);

  it('refuses to generate without ready materials (400 NO_MATERIALS)', async () => {
    const res = await api(alice).post(`/subjects/${subject.id}/generate`).send({}).expect(400);
    assert.equal(res.body.error.code, 'NO_MATERIALS');
    // A failed upload alone is not enough.
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', Buffer.from(' '), 'blank.txt').expect(201);
    await api(alice).post(`/subjects/${subject.id}/generate`).expect(400);
  });

  it('validates the requested parts', async () => {
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).attach('files', MD).expect(201);
    const res = await api(alice).post(`/subjects/${subject.id}/generate`).send({ parts: ['notes', 'videos'] }).expect(400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    await api(alice).post(`/subjects/${subject.id}/generate`).send({ parts: [] }).expect(400);
  });

  it('rejects a second generation while one is queued or running (409 JOB_IN_PROGRESS)', async () => {
    const other = (await api(alice).post('/subjects').send({ name: 'Busy Subject' }).expect(201)).body.subject;
    await api(alice).post(`/subjects/${other.id}/materials`).attach('files', TXT).expect(201);
    await models.Job.create({ owner: alice.user.id, subject: other.id, status: 'running' });
    const res = await api(alice).post(`/subjects/${other.id}/generate`).send({}).expect(409);
    assert.equal(res.body.error.code, 'JOB_IN_PROGRESS');
  });

  it('a duplicate active job rejected by the unique index returns 409 and gives the quota back', async (t) => {
    const indexes = await models.Job.collection.indexes();
    if (!indexes.some((i) => i.name === 'one_active_job_per_subject')) {
      t.skip('server does not support partial indexes (e.g. FerretDB); the pre-check covers it there');
      return;
    }
    const raced = (await api(alice).post('/subjects').send({ name: 'Raced Subject' }).expect(201)).body.subject;
    await api(alice).post(`/subjects/${raced.id}/materials`).attach('files', TXT).expect(201);
    // Simulates the race: the pre-check saw no queued/running job, but another request's job is active.
    await models.Job.create({ owner: alice.user.id, subject: raced.id, status: 'completed', active: true });
    const usageBefore = (await models.User.findById(alice.user.id)).usage.generations;
    const res = await api(alice).post(`/subjects/${raced.id}/generate`).send({}).expect(409);
    assert.equal(res.body.error.code, 'JOB_IN_PROGRESS');
    assert.equal((await models.User.findById(alice.user.id)).usage.generations, usageBefore);
    await models.Job.deleteMany({ subject: raced.id });
  });

  it('starts a generation job (202) and consumes one daily generation', async () => {
    const res = await api(alice).post(`/subjects/${subject.id}/generate`).send({}).expect(202);
    job = res.body.job;
    assert.ok(job.id);
    assert.deepEqual([...job.parts].sort(), ['notes', 'plan', 'questions']);
    assert.ok(['queued', 'running', 'completed'].includes(job.status));
    const user = await models.User.findById(alice.user.id);
    assert.equal(user.usage.day, todayUtc());
    assert.equal(user.usage.generations, 1);
  });

  it('job polling is owner-scoped and the job completes', async () => {
    await api(bob).get(`/jobs/${job.id}`).expect(404);
    await api(alice).get('/jobs/123').expect(400);
    const finished = await waitForJob(alice, job.id);
    assert.equal(finished.status, 'completed', finished.error || '');
    assert.equal(finished.progress, 100);
    assert.ok(finished.result.topics > 0);
    assert.ok(finished.result.questions > 0);
  });

  it('the first pack gives the subject questions to answer, at once and only once', async () => {
    const list = await models.ExamQuestion.find({ subject: subject.id }).lean();
    assert.ok(list.length > 0 && list.every((question) => question.origin === 'suggested'));
    const today = (await api(alice).get(`/recall/today?subjectId=${subject.id}`).expect(200)).body;
    assert.ok(today.next.ideas.length > 0, 'the first question has ideas to compare with');
    assert.equal(today.course.gaps, 0);
  });

  it('serves topics sorted by order, and single topics owner-scoped', async () => {
    const res = await api(alice).get(`/subjects/${subject.id}/topics`).expect(200);
    const { topics } = res.body;
    assert.ok(topics.length > 0);
    const orders = topics.map((t) => t.order);
    assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
    assert.ok(topics.every((t) => t.title && t.id));

    const single = await api(alice).get(`/topics/${topics[0].id}`).expect(200);
    assert.equal(single.body.topic.id, topics[0].id);
    await api(bob).get(`/topics/${topics[0].id}`).expect(404);
  });

  it('serves questions with filters', async () => {
    const all = (await api(alice).get(`/subjects/${subject.id}/questions`).expect(200)).body.questions;
    assert.ok(all.length > 0);
    const mcq = (await api(alice).get(`/subjects/${subject.id}/questions?type=mcq`).expect(200)).body.questions;
    const open = (await api(alice).get(`/subjects/${subject.id}/questions?type=open`).expect(200)).body.questions;
    assert.ok(mcq.every((q) => q.type === 'mcq'));
    assert.ok(open.every((q) => q.type === 'open'));
    assert.equal(mcq.length + open.length, all.length);

    const topicId = all[0].topic;
    const byTopic = (await api(alice).get(`/subjects/${subject.id}/questions?topicId=${topicId}`).expect(200)).body.questions;
    assert.ok(byTopic.length > 0 && byTopic.every((q) => q.topic === topicId));

    const high = (await api(alice).get(`/subjects/${subject.id}/questions?likelihood=high`).expect(200)).body.questions;
    assert.ok(high.every((q) => q.likelihood === 'high'));

    await api(alice).get(`/subjects/${subject.id}/questions?type=essay`).expect(400);
    await api(alice).get(`/subjects/${subject.id}/questions?topicId=nope`).expect(400);
  });

  it('serves the study plan and subject stats', async () => {
    const plan = (await api(alice).get(`/subjects/${subject.id}/plan`).expect(200)).body.plan;
    assert.ok(plan);
    assert.ok(plan.days.length > 0);

    const details = (await api(alice).get(`/subjects/${subject.id}`).expect(200)).body;
    assert.equal(details.latestJob.id, job.id);
    assert.equal(details.latestJob.status, 'completed');
    assert.ok(details.stats.topicCount > 0);
    assert.ok(details.stats.questionCount > 0);
    assert.equal(details.stats.bestScore, null);
    assert.ok(details.subject.lastGeneratedAt);

    const empty = (await api(alice).post('/subjects').send({ name: 'No Plan Yet' }).expect(201)).body.subject;
    const none = await api(alice).get(`/subjects/${empty.id}/plan`).expect(200);
    assert.equal(none.body.plan, null);
  });

  describe('mock exams', () => {
    let exam;

    it('refuses to create a mock exam without questions (409 NO_QUESTIONS)', async () => {
      const empty = (await api(alice).post('/subjects').send({ name: 'Empty Bank' }).expect(201)).body.subject;
      const res = await api(alice).post(`/subjects/${empty.id}/mock-exams`).send({}).expect(409);
      assert.equal(res.body.error.code, 'NO_QUESTIONS');
      const unknownTopic = await api(alice)
        .post(`/subjects/${subject.id}/mock-exams`)
        .send({ topicIds: ['0123456789abcdef01234567'] })
        .expect(409);
      assert.equal(unknownTopic.body.error.code, 'NO_QUESTIONS');
    });

    it('validates questionCount', async () => {
      await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 2 }).expect(400);
      await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 31 }).expect(400);
    });

    it('creates a mock exam with hidden answers and mixed question types', async () => {
      const bankSize = await models.Question.countDocuments({ subject: subject.id });
      const res = await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 10 }).expect(201);
      exam = res.body.mockExam;
      assert.equal(exam.status, 'in_progress');
      assert.equal(exam.itemCount, Math.min(10, bankSize));
      assert.equal(exam.items.length, exam.itemCount);
      assert.equal(exam.answeredCount, 0);
      assert.equal(exam.totalScore, null);
      for (const item of exam.items) {
        for (const key of HIDDEN) assert.equal(item[key], undefined, `${key} must be hidden`);
        assert.ok(item.prompt);
        if (item.type === 'mcq') assert.ok(item.options.length >= 2);
      }
      const types = new Set(exam.items.map((i) => i.type));
      const bankTypes = await models.Question.distinct('type', { subject: subject.id });
      if (bankTypes.length === 2 && exam.itemCount >= 2) assert.equal(types.size, 2, 'types are mixed');

      const fetched = (await api(alice).get(`/mock-exams/${exam.id}`).expect(200)).body.mockExam;
      assert.equal(fetched.id, exam.id);
      assert.ok(fetched.items.every((item) => item.correctOptionIndex === undefined));
      await api(bob).get(`/mock-exams/${exam.id}`).expect(404);
    });

    it('limits a mock exam to selected topics', async () => {
      const questions = await models.Question.find({ subject: subject.id }).lean();
      const { topic } = questions.find((q) => q.topic);
      const res = await api(alice)
        .post(`/subjects/${subject.id}/mock-exams`)
        .send({ questionCount: 30, topicIds: [String(topic)] })
        .expect(201);
      assert.ok(res.body.mockExam.items.every((item) => item.topic === String(topic)));
    });

    it('grades a multiple-choice answer locally (10 or 0) and reveals the answer', async () => {
      const index = exam.items.findIndex((i) => i.type === 'mcq');
      assert.ok(index >= 0, 'exam has an MCQ');
      const stored = await models.MockExam.findById(exam.id).lean();
      const correct = stored.items[index].correctOptionIndex;

      await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index, selectedOptionIndex: 99 }).expect(400);
      await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index, answer: 'text' }).expect(400);
      await api(bob).post(`/mock-exams/${exam.id}/answers`).send({ index, selectedOptionIndex: correct }).expect(404);

      const res = await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index, selectedOptionIndex: correct }).expect(200);
      assert.equal(res.body.item.score, 10);
      assert.equal(res.body.item.selectedOptionIndex, correct);
      assert.equal(res.body.item.correctOptionIndex, correct);
      assert.ok(res.body.item.feedback);
      assert.ok(res.body.item.answeredAt);
      assert.equal(res.body.mockExam.answeredCount, 1);

      const again = await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index, selectedOptionIndex: correct }).expect(409);
      assert.equal(again.body.error.code, 'ALREADY_ANSWERED');

      const wrongIndex = exam.items.findIndex((i, n) => i.type === 'mcq' && n !== index);
      if (wrongIndex >= 0) {
        const wrongOption = (stored.items[wrongIndex].correctOptionIndex + 1) % stored.items[wrongIndex].options.length;
        const wrong = await api(alice)
          .post(`/mock-exams/${exam.id}/answers`)
          .send({ index: wrongIndex, selectedOptionIndex: wrongOption })
          .expect(200);
        assert.equal(wrong.body.item.score, 0);
      }
    });

    it('grades an open answer with the local grader (0..10) and counts the grading quota', async () => {
      const index = exam.items.findIndex((i) => i.type === 'open');
      assert.ok(index >= 0, 'exam has an open question');
      await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index, answer: '   ' }).expect(400);
      await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: exam.itemCount }).expect(400);
      await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: exam.itemCount, answer: 'x' }).expect(400);

      const res = await api(alice)
        .post(`/mock-exams/${exam.id}/answers`)
        .send({ index, answer: 'Herzberg separates hygiene factors such as salary from motivators such as recognition.' })
        .expect(200);
      const { item } = res.body;
      assert.ok(Number.isInteger(item.score) && item.score >= 0 && item.score <= 10);
      assert.equal(typeof item.feedback, 'string');
      assert.ok(item.modelAnswer !== undefined, 'model answer revealed after answering');
      const user = await models.User.findById(alice.user.id);
      assert.equal(user.usage.gradings, 1);
    });

    it('an open item being graded cannot be graded twice; an abandoned claim can be retaken', async () => {
      const other = (await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 30 }).expect(201)).body.mockExam;
      const openIndexes = other.items.map((item, i) => (item.type === 'open' ? i : -1)).filter((i) => i >= 0);
      assert.ok(openIndexes.length >= 1, 'exam has an open question');
      const [index] = openIndexes;
      const gradings = async () => (await models.User.findById(alice.user.id)).usage.gradings;
      const before = await gradings();

      // Another request holds the grading claim: 409 at once, no AI call, no quota used.
      await models.MockExam.updateOne({ _id: other.id }, { $set: { [`items.${index}.gradingAt`]: new Date() } });
      const busy = await api(alice).post(`/mock-exams/${other.id}/answers`).send({ index, answer: 'Double submit' }).expect(409);
      assert.equal(busy.body.error.code, 'ALREADY_ANSWERED');
      assert.equal(await gradings(), before);

      // A claim older than the TTL is considered abandoned.
      await models.MockExam.updateOne(
        { _id: other.id },
        { $set: { [`items.${index}.gradingAt`]: new Date(Date.now() - 10 * 60 * 1000) } },
      );
      const ok = await api(alice).post(`/mock-exams/${other.id}/answers`).send({ index, answer: 'Second try' }).expect(200);
      assert.equal(ok.body.item.gradingAt, undefined, 'internal claim marker is not exposed');
      assert.equal(await gradings(), before + 1);
      const stored = await models.MockExam.findById(other.id).lean();
      assert.equal(stored.items[index].gradingAt, null);
      assert.ok(stored.items[index].answeredAt);

      // Concurrent double submit: the item is graded and stored once (exactly one 200 on MongoDB).
      if (openIndexes.length > 1) {
        const second = openIndexes[1];
        const results = await Promise.all([
          api(alice).post(`/mock-exams/${other.id}/answers`).send({ index: second, answer: 'Tab one' }),
          api(alice).post(`/mock-exams/${other.id}/answers`).send({ index: second, answer: 'Tab two' }),
        ]);
        const statuses = results.map((r) => r.status);
        assert.ok(statuses.includes(200) && statuses.every((s) => s === 200 || s === 409), String(statuses));
      }
      await api(alice).post(`/mock-exams/${other.id}/finish`).expect(200);
    });

    it('lists mock exam summaries', async () => {
      const res = await api(alice).get(`/subjects/${subject.id}/mock-exams`).expect(200);
      const summary = res.body.mockExams.find((m) => m.id === exam.id);
      // Original keys plus the timed-mode / weak-focus fields (CONTRACT.md, feature W1-C).
      assert.deepEqual(Object.keys(summary).sort(), [
        'answeredCount', 'autoSubmitted', 'completedAt', 'deadline', 'focus', 'id', 'itemCount', 'mode', 'startedAt',
        'status', 'timeLimitSec', 'timeUsedSec', 'totalScore',
      ]);
      assert.equal(summary.mode, 'practice');
      assert.equal(summary.deadline, null);
      assert.equal(summary.status, 'in_progress');
      assert.ok(summary.answeredCount >= 2);
    });

    it('finishes with totalScore = average over all items (unanswered = 0)', async () => {
      const res = await api(alice).post(`/mock-exams/${exam.id}/finish`).expect(200);
      const finished = res.body.mockExam;
      assert.equal(finished.status, 'completed');
      assert.ok(finished.completedAt);
      const sum = finished.items.reduce((acc, item) => acc + (item.score ?? 0), 0);
      assert.equal(finished.totalScore, Math.round((sum / finished.items.length) * 10) / 10);
      // Everything is revealed for review once completed.
      assert.ok(finished.items.filter((i) => i.type === 'mcq').every((i) => Number.isInteger(i.correctOptionIndex)));

      const unanswered = finished.items.findIndex((i) => i.score === null);
      if (unanswered >= 0) {
        const late = await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: unanswered, answer: 'late' }).expect(409);
        assert.equal(late.body.error.code, 'MOCK_EXAM_COMPLETED');
      }
      const again = await api(alice).post(`/mock-exams/${exam.id}/finish`).expect(200);
      assert.equal(again.body.mockExam.totalScore, finished.totalScore);

      const details = (await api(alice).get(`/subjects/${subject.id}`).expect(200)).body;
      assert.equal(details.stats.bestScore, finished.totalScore);
    });
  });

  it('enforces daily limits with 429 DAILY_LIMIT_REACHED', async () => {
    await models.User.updateOne(
      { _id: alice.user.id },
      { $set: { usage: { day: todayUtc(), generations: env.DAILY_GENERATION_LIMIT, gradings: env.DAILY_GRADING_LIMIT } } },
    );
    const gen = await api(alice).post(`/subjects/${subject.id}/generate`).send({}).expect(429);
    assert.equal(gen.body.error.code, 'DAILY_LIMIT_REACHED');

    const exam = (await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 30 }).expect(201)).body.mockExam;
    const openIndex = exam.items.findIndex((i) => i.type === 'open');
    assert.ok(openIndex >= 0);
    const grade = await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: openIndex, answer: 'An answer' }).expect(429);
    assert.equal(grade.body.error.code, 'DAILY_LIMIT_REACHED');
    // MCQ answers are graded locally and do not use the AI quota.
    const mcqIndex = exam.items.findIndex((i) => i.type === 'mcq');
    if (mcqIndex >= 0) {
      await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: mcqIndex, selectedOptionIndex: 0 }).expect(200);
    }

    // A new UTC day resets the counters.
    await models.User.updateOne(
      { _id: alice.user.id },
      { $set: { usage: { day: '2000-01-01', generations: env.DAILY_GENERATION_LIMIT, gradings: env.DAILY_GRADING_LIMIT } } },
    );
    await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: openIndex, answer: 'An answer' }).expect(200);
    const user = await models.User.findById(alice.user.id);
    assert.equal(user.usage.day, todayUtc());
    assert.equal(user.usage.gradings, 1);
    assert.equal(user.usage.generations, 0);
  });

  it('deleting the account removes the user and all of their data', async () => {
    const bobSubject = (await api(bob).post('/subjects').send({ name: 'Bob Subject' }).expect(201)).body.subject;
    await api(bob).post(`/subjects/${bobSubject.id}/materials`).attach('files', TXT).expect(201);

    await api(alice).delete('/auth/me').send({ password: alice.password }).expect(204);
    await api(alice).get('/auth/me').expect(401);
    await request(app).post('/api/v1/auth/login').send({ email: alice.email, password: alice.password }).expect(401);

    const owner = alice.user.id;
    for (const Model of [
      models.Subject, models.Material, models.Topic, models.Question, models.MockExam, models.StudyPlan, models.Job,
    ]) {
      assert.equal(await Model.countDocuments({ owner }), 0, Model.modelName);
    }
    assert.equal(await models.User.countDocuments({ _id: owner }), 0);
    assert.equal(await models.Material.countDocuments({ owner: bob.user.id }), 1, "other users' data is untouched");
  });
});
