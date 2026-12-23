import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';
import { noonToday, startClockAt } from '../helpers/clock.js';

startClockAt(noonToday()); // "today" must not end while the tests run

const DAY = 24 * 60 * 60 * 1000;
const HIDDEN = ['correctOptionIndex', 'modelAnswer', 'explanation'];

describe('weak-topic tracking, timed exams and progress API', { skip }, () => {
  let app;
  let request;
  let models;
  let mongoose;
  let alice;
  let bob;
  let subject;
  let topics;
  let questions;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });

  const TITLES = ['Motivation theories', 'Leadership styles', 'Organisational culture', 'Change management'];

  /** Inserts topics and 6 questions per topic (4 MCQ + 2 open) directly. */
  const seedContent = async (user, subjectId) => {
    const created = await models.Topic.insertMany(
      TITLES.map((title, order) => ({ owner: user.user.id, subject: subjectId, order, title, explanation: `${title} notes` })),
    );
    const docs = [];
    for (const topic of created) {
      for (let i = 0; i < 6; i += 1) {
        const mcq = i < 4;
        docs.push({
          owner: user.user.id,
          subject: subjectId,
          topic: topic._id,
          type: mcq ? 'mcq' : 'open',
          prompt: `${topic.title} question ${i + 1}?`,
          options: mcq ? ['Alpha', 'Beta', 'Gamma', 'Delta'] : [],
          correctOptionIndex: mcq ? i % 4 : null,
          modelAnswer: `${topic.title} is about goals, needs and expectancy of employees at work.`,
          explanation: 'Because the materials say so.',
        });
      }
    }
    return { topics: created, questions: await models.Question.insertMany(docs) };
  };

  const byTopic = (topicId) => questions.filter((q) => String(q.topic) === String(topicId));
  const topicLevel = (mastery, topicId) => mastery.topics.find((t) => t.topicId === String(topicId));

  before(async () => {
    ({ app, request, models, mongoose } = await startTestApp());
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    const examDate = new Date(Date.now() + 10 * DAY).toISOString().slice(0, 10);
    subject = (await api(alice).post('/subjects').send({ name: 'Organizational Behaviour', examDate }).expect(201)).body.subject;
    ({ topics, questions } = await seedContent(alice, subject.id));
  });
  after(stopTestApp);

  describe('practice attempts (Questions tab)', () => {
    it('checks MCQ answers on the server and stores open self-assessments', async () => {
      const [mcq] = byTopic(topics[0]._id);
      const wrong = (mcq.correctOptionIndex + 1) % 4;
      const res = await api(alice).post(`/questions/${mcq._id}/attempts`).send({ selectedOptionIndex: wrong }).expect(201);
      assert.equal(res.body.attempt.correct, false);
      assert.equal(res.body.attempt.score, 0);
      assert.equal(res.body.attempt.topicTitle, TITLES[0]);
      assert.equal(res.body.attempt.retry, false);
      // Same question again within minutes = retry (counts less).
      const again = await api(alice)
        .post(`/questions/${mcq._id}/attempts`)
        .send({ selectedOptionIndex: mcq.correctOptionIndex })
        .expect(201);
      assert.equal(again.body.attempt.correct, true);
      assert.equal(again.body.attempt.score, 10);
      assert.equal(again.body.attempt.retry, true);

      const open = byTopic(topics[0]._id).find((q) => q.type === 'open');
      const self = await api(alice).post(`/questions/${open._id}/attempts`).send({ selfAssessment: 'partly' }).expect(201);
      assert.equal(self.body.attempt.score, 5);
      assert.equal(self.body.attempt.correct, null);
    });

    it('validates attempts and scopes them to the owner', async () => {
      const [mcq] = byTopic(topics[0]._id);
      const open = byTopic(topics[0]._id).find((q) => q.type === 'open');
      await api(alice).post(`/questions/${mcq._id}/attempts`).send({}).expect(400);
      await api(alice).post(`/questions/${mcq._id}/attempts`).send({ selectedOptionIndex: 1, selfAssessment: 'knew' }).expect(400);
      await api(alice).post(`/questions/${mcq._id}/attempts`).send({ selectedOptionIndex: 9 }).expect(400);
      await api(alice).post(`/questions/${mcq._id}/attempts`).send({ selfAssessment: 'knew' }).expect(400);
      await api(alice).post(`/questions/${open._id}/attempts`).send({ selectedOptionIndex: 0 }).expect(400);
      await api(alice).post(`/questions/${open._id}/attempts`).send({ selfAssessment: 'perfect' }).expect(400);
      await api(alice).post('/questions/not-an-id/attempts').send({ selfAssessment: 'knew' }).expect(400);
      const res = await api(bob).post(`/questions/${mcq._id}/attempts`).send({ selectedOptionIndex: 0 }).expect(404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    });
  });

  describe('mastery', () => {
    it('returns per-topic levels (not started / weak / developing / strong)', async () => {
      // Topic 1: three wrong mock-quality answers → weak. Topic 2: four right → strong.
      for (const q of byTopic(topics[1]._id).filter((x) => x.type === 'mcq').slice(0, 3)) {
        await api(alice).post(`/questions/${q._id}/attempts`).send({ selectedOptionIndex: (q.correctOptionIndex + 1) % 4 }).expect(201);
      }
      const strongQs = byTopic(topics[2]._id).filter((x) => x.type === 'mcq');
      for (const q of strongQs) {
        await api(alice).post(`/questions/${q._id}/attempts`).send({ selectedOptionIndex: q.correctOptionIndex }).expect(201);
      }
      const res = await api(alice).get(`/subjects/${subject.id}/mastery`).expect(200);
      assert.equal(res.body.topics.length, 4);
      assert.equal(topicLevel(res.body, topics[1]._id).level, 'weak');
      assert.equal(topicLevel(res.body, topics[2]._id).level, 'strong');
      assert.equal(topicLevel(res.body, topics[3]._id).level, 'not_started');
      assert.equal(res.body.summary.notStarted, 1);
      assert.equal(res.body.evidence, undefined);
      await api(bob).get(`/subjects/${subject.id}/mastery`).expect(404);
    });
  });

  describe('mock exams', () => {
    it('practice mode works as before and snapshots topic titles', async () => {
      const res = await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 5 }).expect(201);
      const exam = res.body.mockExam;
      assert.equal(exam.mode, 'practice');
      assert.equal(exam.focus, 'all');
      assert.equal(exam.deadline, null);
      assert.ok(exam.items.every((item) => TITLES.includes(item.topicTitle)));
      for (const key of HIDDEN) assert.ok(exam.items.every((item) => !(key in item)));
      const index = exam.items.findIndex((item) => item.type === 'mcq');
      const answered = await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index, selectedOptionIndex: 0 }).expect(200);
      assert.equal(typeof answered.body.item.score, 'number');
      assert.ok('correctOptionIndex' in answered.body.item);
      await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index, selectedOptionIndex: 1 }).expect(409);
      const finished = (await api(alice).post(`/mock-exams/${exam.id}/finish`).expect(200)).body.mockExam;
      assert.equal(finished.status, 'completed');
      assert.equal(typeof finished.timeUsedSec, 'number');
    });

    it('a weak-topics mock draws mostly from weak and never-practised topics', async () => {
      const mastery = (await api(alice).get(`/subjects/${subject.id}/mastery`).expect(200)).body;
      const focusIds = new Set(mastery.topics.filter((t) => ['weak', 'not_started'].includes(t.level)).map((t) => t.topicId));
      assert.ok(focusIds.has(String(topics[1]._id)));
      assert.ok(!focusIds.has(String(topics[2]._id)));
      const res = await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 10, focus: 'weak' }).expect(201);
      const exam = res.body.mockExam;
      assert.equal(exam.focus, 'weak');
      assert.equal(exam.itemCount, 10);
      const fromFocus = exam.items.filter((item) => focusIds.has(item.topic)).length;
      assert.ok(fromFocus >= 7, `${fromFocus} of 10 from weak/new topics`);
      assert.ok(exam.focusTopics.includes(String(topics[1]._id)));
      assert.ok(exam.focusTopics.every((id) => focusIds.has(id)));
      await api(alice).post(`/mock-exams/${exam.id}/finish`).expect(200);
    });

    it('validates the new options', async () => {
      await api(alice)
        .post(`/subjects/${subject.id}/mock-exams`)
        .send({ focus: 'weak', topicIds: [String(topics[0]._id)] })
        .expect(400);
      await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ timeLimitMinutes: 10 }).expect(400);
      await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ mode: 'exam', timeLimitMinutes: 0 }).expect(400);
      await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ mode: 'speedrun' }).expect(400);
      await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ focus: 'strong' }).expect(400);
    });
  });

  describe('timed exam mode', () => {
    let exam;

    it('creates a timed attempt with the default time limit and a server deadline', async () => {
      const res = await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 10, mode: 'exam' }).expect(201);
      exam = res.body.mockExam;
      assert.equal(exam.mode, 'exam');
      const mcq = exam.items.filter((item) => item.type === 'mcq').length;
      const open = exam.items.length - mcq;
      assert.equal(exam.timeLimitSec, Math.ceil(mcq * 1.5 + open * 6) * 60);
      assert.equal(new Date(exam.deadline) - new Date(exam.startedAt), exam.timeLimitSec * 1000);
      assert.ok(exam.serverNow);

      const custom = await api(alice)
        .post(`/subjects/${subject.id}/mock-exams`)
        .send({ questionCount: 5, mode: 'exam', timeLimitMinutes: 7 })
        .expect(201);
      assert.equal(custom.body.mockExam.timeLimitSec, 420);
    });

    it('saves answers without feedback and lets the student change them', async () => {
      const mcqIndex = exam.items.findIndex((item) => item.type === 'mcq');
      const openIndex = exam.items.findIndex((item) => item.type === 'open');
      let res = await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: mcqIndex, selectedOptionIndex: 0 }).expect(200);
      assert.equal(res.body.item.selectedOptionIndex, 0);
      assert.equal(res.body.item.score, null);
      assert.equal(res.body.item.feedback, '');
      assert.ok(res.body.item.savedAt);
      for (const key of HIDDEN) assert.ok(res.body.mockExam.items.every((item) => !(key in item)), key);
      // Change the answer (allowed until submission).
      res = await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: mcqIndex, selectedOptionIndex: 2 }).expect(200);
      assert.equal(res.body.item.selectedOptionIndex, 2);
      await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: mcqIndex, selectedOptionIndex: 9 }).expect(400);
      await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: mcqIndex, answer: 'text' }).expect(400);

      res = await api(alice)
        .post(`/mock-exams/${exam.id}/answers`)
        .send({ index: openIndex, answer: 'Motivation is about goals and needs.' })
        .expect(200);
      assert.equal(res.body.item.score, null);
      assert.equal(res.body.mockExam.answeredCount, 2);
      // An empty open answer clears it.
      res = await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: openIndex, answer: '  ' }).expect(200);
      assert.equal(res.body.item.savedAt, null);
      assert.equal(res.body.mockExam.answeredCount, 1);
      res = await api(alice)
        .post(`/mock-exams/${exam.id}/answers`)
        .send({ index: openIndex, answer: 'Employees have needs, goals and expectancy at work.' })
        .expect(200);
      assert.equal(res.body.mockExam.answeredCount, 2);

      const fetched = (await api(alice).get(`/mock-exams/${exam.id}`).expect(200)).body.mockExam;
      assert.equal(fetched.status, 'in_progress');
      for (const key of HIDDEN) assert.ok(fetched.items.every((item) => !(key in item)), key);
      const list = (await api(alice).get(`/subjects/${subject.id}/mock-exams`).expect(200)).body.mockExams;
      const summary = list.find((m) => m.id === exam.id);
      assert.equal(summary.mode, 'exam');
      assert.equal(summary.answeredCount, 2);
      assert.equal(summary.timeLimitSec, exam.timeLimitSec);
      await api(bob).post(`/mock-exams/${exam.id}/answers`).send({ index: mcqIndex, selectedOptionIndex: 1 }).expect(404);
    });

    it('grades everything on submission (open answers with the local grader)', async () => {
      const res = await api(alice).post(`/mock-exams/${exam.id}/finish`).expect(200);
      const done = res.body.mockExam;
      assert.equal(done.status, 'completed');
      assert.equal(done.autoSubmitted, false);
      assert.ok(done.timeUsedSec >= 0 && done.timeUsedSec <= done.timeLimitSec);
      const graded = done.items.filter((item) => item.answeredAt);
      assert.equal(graded.length, 2);
      const mcq = graded.find((item) => item.type === 'mcq');
      assert.equal(mcq.score, mcq.selectedOptionIndex === mcq.correctOptionIndex ? 10 : 0);
      const open = graded.find((item) => item.type === 'open');
      assert.ok(open.score >= 0 && open.score <= 10);
      assert.ok(open.feedback.length > 0);
      assert.ok(open.modelAnswer.length > 0);
      const sum = graded.reduce((acc, item) => acc + item.score, 0);
      assert.equal(done.totalScore, Math.round((sum / done.items.length) * 10) / 10);
      // Unanswered items stay unanswered (count as 0); no more changes after submission.
      assert.ok(done.items.filter((item) => !item.answeredAt).every((item) => item.score === null));
      const late = await api(alice).post(`/mock-exams/${exam.id}/answers`).send({ index: 0, selectedOptionIndex: 1 }).expect(409);
      assert.equal(late.body.error.code, 'MOCK_EXAM_COMPLETED');
      const again = await api(alice).post(`/mock-exams/${exam.id}/finish`).expect(200);
      assert.equal(again.body.mockExam.totalScore, done.totalScore);
    });

    it('rejects answers after the deadline and auto-submits the attempt (server-side)', async () => {
      const created = (
        await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 5, mode: 'exam', timeLimitMinutes: 1 }).expect(201)
      ).body.mockExam;
      const index = created.items.findIndex((item) => item.type === 'mcq');
      await api(alice).post(`/mock-exams/${created.id}/answers`).send({ index, selectedOptionIndex: 1 }).expect(200);

      // Within the grace period an answer is still accepted.
      const startedAt = new Date(Date.now() - 65_000);
      await models.MockExam.updateOne(
        { _id: created.id },
        { $set: { startedAt, deadline: new Date(startedAt.getTime() + 60_000) } },
      );
      await api(alice).post(`/mock-exams/${created.id}/answers`).send({ index, selectedOptionIndex: 3 }).expect(200);

      // After the grace period: rejected, and the attempt is submitted with what was saved.
      const oldStart = new Date(Date.now() - 5 * 60_000);
      await models.MockExam.updateOne(
        { _id: created.id },
        { $set: { startedAt: oldStart, deadline: new Date(oldStart.getTime() + 60_000) } },
      );
      const res = await api(alice).post(`/mock-exams/${created.id}/answers`).send({ index, selectedOptionIndex: 0 }).expect(409);
      assert.equal(res.body.error.code, 'TIME_UP');
      const fetched = (await api(alice).get(`/mock-exams/${created.id}`).expect(200)).body.mockExam;
      assert.equal(fetched.status, 'completed');
      assert.equal(fetched.autoSubmitted, true);
      assert.equal(fetched.timeUsedSec, 60);
      assert.equal(fetched.items[index].selectedOptionIndex, 3);
      assert.equal(typeof fetched.items[index].score, 'number');
    });

    it('expired attempts are submitted lazily when listing (client closed)', async () => {
      const created = (
        await api(alice).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 3, mode: 'exam', timeLimitMinutes: 1 }).expect(201)
      ).body.mockExam;
      const oldStart = new Date(Date.now() - 10 * 60_000);
      await models.MockExam.updateOne({ _id: created.id }, { $set: { startedAt: oldStart, deadline: new Date(oldStart.getTime() + 60_000) } });
      const list = (await api(alice).get(`/subjects/${subject.id}/mock-exams`).expect(200)).body.mockExams;
      const summary = list.find((m) => m.id === created.id);
      assert.equal(summary.status, 'completed');
      assert.equal(summary.autoSubmitted, true);
      assert.equal(summary.totalScore, 0);
    });
  });

  describe('study plan progress on the server', () => {
    let plan;
    let version;

    before(async () => {
      const today = new Date();
      const day = (offset) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offset));
      plan = await models.StudyPlan.create({
        owner: alice.user.id,
        subject: subject.id,
        examDate: day(10),
        days: [
          { date: day(-2), title: 'Learn 1', tasks: ['Read notes', 'Learn terms'], kind: 'learn' },
          { date: day(-1), title: 'Learn 2', tasks: ['Read notes'], kind: 'learn' },
          { date: day(0), title: 'Learn 3', tasks: ['Read notes', 'Answer questions'], kind: 'learn' },
          { date: day(1), title: 'Review', tasks: ['Review'], kind: 'review' },
        ],
        generatedAt: new Date(),
      });
      version = plan.generatedAt.toISOString();
    });

    it('starts empty and ticks / unticks tasks', async () => {
      let res = await api(alice).get(`/subjects/${subject.id}/plan/progress`).expect(200);
      assert.deepEqual(res.body.progress, { planId: String(plan._id), planVersion: version, done: {}, completed: 0, total: 6 });
      res = await api(alice).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: version, key: '0:1', done: true }).expect(200);
      assert.ok(res.body.progress.done['0:1']);
      res = await api(alice).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: version, key: '2:0', done: true }).expect(200);
      assert.deepEqual(Object.keys(res.body.progress.done).sort(), ['0:1', '2:0']);
      res = await api(alice).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: version, key: '2:0', done: false }).expect(200);
      assert.deepEqual(Object.keys(res.body.progress.done), ['0:1']);
      assert.equal(res.body.progress.completed, 1);
    });

    it('validates keys and plan versions', async () => {
      await api(alice).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: version, key: '9:0', done: true }).expect(400);
      await api(alice).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: version, key: '0:5', done: true }).expect(400);
      await api(alice).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: version, key: 'x', done: true }).expect(400);
      const stale = await api(alice)
        .post(`/subjects/${subject.id}/plan/progress`)
        .send({ planVersion: '2020-01-01T00:00:00.000Z', key: '0:0', done: true })
        .expect(409);
      assert.equal(stale.body.error.code, 'PLAN_CHANGED');
      await api(bob).get(`/subjects/${subject.id}/plan/progress`).expect(404);
      await api(bob).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: version, key: '0:0', done: true }).expect(404);
    });

    it('imports browser ticks once (adds, never removes, without a date)', async () => {
      const res = await api(alice)
        .post(`/subjects/${subject.id}/plan/progress/import`)
        .send({ planVersion: version, keys: ['0:0', '0:1', '1:0', '7:7'] })
        .expect(200);
      assert.deepEqual(Object.keys(res.body.progress.done).sort(), ['0:0', '0:1', '1:0']);
      assert.equal(res.body.progress.done['0:0'], null);
      assert.notEqual(res.body.progress.done['0:1'], null); // ticked earlier on the server: date kept
    });

    it('a regenerated plan starts without ticks', async () => {
      await models.StudyPlan.updateOne({ _id: plan._id }, { $set: { generatedAt: new Date(Date.now() + 1000) } });
      const res = await api(alice).get(`/subjects/${subject.id}/plan/progress`).expect(200);
      assert.deepEqual(res.body.progress.done, {});
      const newVersion = res.body.progress.planVersion;
      assert.notEqual(newVersion, version);
      const ticked = await api(alice).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: newVersion, key: '1:0', done: true }).expect(200);
      assert.deepEqual(Object.keys(ticked.body.progress.done), ['1:0']);
      version = newVersion;
    });
  });

  describe('progress dashboard', () => {
    it('returns readiness, mastery, mock trend, activity and recommendations', async () => {
      const res = await api(alice).get(`/subjects/${subject.id}/progress?tz=UTC`).expect(200);
      const p = res.body.progress;
      assert.equal(p.daysToExam, 10);
      assert.ok(p.readiness.score > 0 && p.readiness.score < 100);
      assert.deepEqual(p.readiness.components.map((c) => c.id), ['mastery', 'mocks', 'plan', 'flashcards']);
      assert.equal(p.readiness.components.find((c) => c.id === 'flashcards').included, false); // no reviews yet
      assert.ok(['on_track', 'behind', 'at_risk', 'ready'].includes(p.readiness.pace.status));
      assert.equal(p.mastery.topics.length, 4);
      // Weakest first (levels themselves are checked deterministically in the mastery test above).
      const rank = { weak: 0, not_started: 1, developing: 2, strong: 3 };
      const ranks = p.mastery.topics.map((t) => rank[t.level]);
      assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
      assert.ok(p.mocks.completed >= 4);
      assert.ok(p.mocks.points.every((point) => typeof point.score === 'number'));
      assert.ok(p.mocks.points.some((point) => point.mode === 'exam'));
      // The open tasks of the two past days were moved to new days; what is done stays done.
      assert.equal(p.plan.completed, 1);
      const moved = await models.StudyPlan.findOne({ subject: subject.id }).lean();
      const today = new Date().toISOString().slice(0, 10);
      const past = moved.days.filter((day) => day.date.toISOString().slice(0, 10) < today);
      assert.deepEqual(past.map((day) => day.tasks), [['Read notes']]);
      assert.equal(moved.movedTasks, 2);
      assert.equal(p.plan.total, moved.days.reduce((sum, day) => sum + day.tasks.length, 0));
      assert.equal(p.activity.days.length, 30);
      assert.ok(p.activity.days.at(-1).total > 0);
      assert.ok(p.activity.streak >= 1);
      assert.ok(p.recommendations.length > 0 && p.recommendations.length <= 5);
      // Recommendations name the weakest weak topics (order from the server's weakest-first list).
      const weakIds = p.mastery.topics.filter((t) => t.level === 'weak').map((t) => t.topicId);
      assert.deepEqual(
        p.recommendations.filter((r) => r.type === 'practiseTopic').map((r) => r.topicId),
        weakIds.slice(0, 2),
      );
      const local = (await api(alice).get(`/subjects/${subject.id}/progress?tz=Asia/Baku`).expect(200)).body.progress;
      assert.ok([9, 10].includes(local.daysToExam));
      // Unknown time zones fall back to UTC instead of failing.
      await api(alice).get(`/subjects/${subject.id}/progress?tz=Mars/Base`).expect(200);
      await api(bob).get(`/subjects/${subject.id}/progress`).expect(404);
      await request(app).get(`/api/v1/subjects/${subject.id}/progress`).expect(401);
    });

    it('flashcard reviews add a recall component and heat-map activity', async () => {
      const before = (await api(alice).get(`/subjects/${subject.id}/progress?tz=UTC`).expect(200)).body.progress;
      const now = Date.now();
      await models.FlashcardReview.insertMany(
        [4, 3, 3, 2, 1, 1].map((rating, i) => ({
          owner: alice.user.id,
          subject: subject.id,
          card: new mongoose.Types.ObjectId(),
          rating,
          kind: 'review',
          reviewedAt: new Date(now - i * 60_000),
        })),
      );
      // Another user's reviews never count.
      await models.FlashcardReview.create({
        owner: bob.user.id,
        subject: subject.id,
        card: new mongoose.Types.ObjectId(),
        rating: 1,
        kind: 'review',
        reviewedAt: new Date(),
      });
      const p = (await api(alice).get(`/subjects/${subject.id}/progress?tz=UTC`).expect(200)).body.progress;
      const cards = p.readiness.components.find((c) => c.id === 'flashcards');
      assert.equal(cards.included, true);
      assert.equal(cards.value, 0.67);
      assert.equal(p.activity.days.at(-1).total, before.activity.days.at(-1).total + 6);
      assert.equal(p.activity.days.at(-1).byKind.flashcards, 6);
    });

    it('overview lists every subject, nearest exam first', async () => {
      const later = new Date(Date.now() + 40 * DAY).toISOString().slice(0, 10);
      const sooner = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10);
      await api(alice).post('/subjects').send({ name: 'Later exam', examDate: later }).expect(201);
      await api(alice).post('/subjects').send({ name: 'Sooner exam', examDate: sooner }).expect(201);
      await api(alice).post('/subjects').send({ name: 'No date' }).expect(201);
      const res = await api(alice).get('/progress/overview?tz=Asia/Baku').expect(200);
      assert.deepEqual(res.body.subjects.map((s) => s.name), ['Sooner exam', 'Organizational Behaviour', 'Later exam', 'No date']);
      const main = res.body.subjects[1];
      assert.ok(main.readiness > 0);
      assert.equal(main.topicCount, 4);
      const subjectProgress = (await api(alice).get(`/subjects/${subject.id}/progress?tz=Asia/Baku`).expect(200)).body.progress;
      assert.equal(main.weakestTopic.id, subjectProgress.mastery.topics.find((t) => t.level === 'weak').topicId);
      assert.equal(main.readiness, subjectProgress.readiness.score);
      assert.ok(main.nextStep);
      assert.equal(res.body.subjects[0].readiness, 0);
      assert.equal(res.body.subjects[0].nextStep.type, 'generate');
      const other = await api(bob).get('/progress/overview').expect(200);
      assert.deepEqual(other.body.subjects, []);
    });
  });

  describe('regeneration and deletion', () => {
    it('re-links evidence to regenerated topics by title and drops vanished topics', async () => {
      const before = (await api(alice).get(`/subjects/${subject.id}/mastery`).expect(200)).body;
      const weakBefore = topicLevel(before, topics[1]._id);
      // Simulate a notes regeneration: new topic ids, one topic renamed.
      await models.Topic.deleteMany({ subject: subject.id });
      const renamed = [...TITLES];
      renamed[2] = 'Corporate culture (renamed)';
      const fresh = await models.Topic.insertMany(
        renamed.map((title, order) => ({ owner: alice.user.id, subject: subject.id, order, title })),
      );
      const after = (await api(alice).get(`/subjects/${subject.id}/mastery`).expect(200)).body;
      const weakAfter = topicLevel(after, fresh[1]._id);
      assert.equal(weakAfter.level, weakBefore.level);
      assert.equal(weakAfter.answered, weakBefore.answered);
      assert.equal(topicLevel(after, fresh[2]._id).level, 'not_started');
      assert.equal(after.topics.length, 4);
      // The progress dashboard still works after regeneration.
      await api(alice).get(`/subjects/${subject.id}/progress`).expect(200);
    });

    it('deleting the subject deletes attempts and plan progress', async () => {
      assert.ok((await models.QuestionAttempt.countDocuments({ subject: subject.id })) > 0);
      assert.ok((await models.PlanProgress.countDocuments({ subject: subject.id })) > 0);
      await api(alice).delete(`/subjects/${subject.id}`).expect(204);
      assert.equal(await models.QuestionAttempt.countDocuments({ subject: subject.id }), 0);
      assert.equal(await models.PlanProgress.countDocuments({ subject: subject.id }), 0);
    });
  });
});
