import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

describe('preferences, focus sessions and Today API (W2-B)', { skip }, () => {
  let app;
  let request;
  let models;
  let alice;
  let bob;
  let subject;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    patch: (url) => request(app).patch(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });
  let counter = 0;
  const session = (overrides = {}) => {
    counter += 1;
    return {
      clientId: `test-session-${counter}-${Date.now()}`,
      startedAt: new Date(Date.now() - 30 * MIN).toISOString(),
      durationMin: 25,
      ...overrides,
    };
  };

  before(async () => {
    ({ app, request, models } = await startTestApp());
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    subject = (await api(alice).post('/subjects').send({ name: 'Strategy' }).expect(201)).body.subject;
  });

  after(async () => {
    await stopTestApp();
  });

  describe('preferences', () => {
    it('requires auth', async () => {
      await request(app).get('/api/v1/preferences').expect(401);
      await request(app).get('/api/v1/today').expect(401);
      await request(app).post('/api/v1/study-sessions').send(session()).expect(401);
    });

    it('returns defaults for a new user', async () => {
      const { body } = await api(alice).get('/preferences').expect(200);
      assert.equal(body.preferences.theme, 'system');
      assert.deepEqual(body.preferences.dailyGoal, { flashcards: 20, questions: 10, minutes: 25, mode: 'any' });
      assert.equal(body.preferences.pomodoro.focusMin, 25);
      assert.equal(body.preferences.pomodoro.longBreakEvery, 4);
      assert.equal(body.preferences.reminder.enabled, false);
    });

    it('updates partially and merges groups', async () => {
      await api(alice).patch('/preferences').send({ theme: 'dark', pomodoro: { focusMin: 50 } }).expect(200);
      const { body } = await api(alice)
        .patch('/preferences')
        .send({ pomodoro: { sound: false }, reminder: { enabled: true, time: '07:30', days: [1, 3, 5] } })
        .expect(200);
      assert.equal(body.preferences.theme, 'dark');
      assert.equal(body.preferences.pomodoro.focusMin, 50);
      assert.equal(body.preferences.pomodoro.sound, false);
      assert.equal(body.preferences.pomodoro.shortBreakMin, 5);
      assert.deepEqual(body.preferences.reminder, { enabled: true, time: '07:30', days: [1, 3, 5] });
      const again = await api(alice).get('/preferences').expect(200);
      assert.deepEqual(again.body.preferences, body.preferences);
      // other users are unaffected; the public user object is unchanged (contract)
      assert.equal((await api(bob).get('/preferences').expect(200)).body.preferences.theme, 'system');
      const me = await api(alice).get('/auth/me').expect(200);
      assert.equal(me.body.user.preferences, undefined);
    });

    it('validates input', async () => {
      await api(alice).patch('/preferences').send({}).expect(400);
      await api(alice).patch('/preferences').send({ theme: 'blue' }).expect(400);
      await api(alice).patch('/preferences').send({ reminder: { time: '25:00' } }).expect(400);
      await api(alice).patch('/preferences').send({ pomodoro: { focusMin: 0 } }).expect(400);
      await api(alice).patch('/preferences').send({ pomodoro: { focusMin: 25, extra: 1 } }).expect(400);
      await api(alice).patch('/preferences').send({ reminder: { days: [] } }).expect(400);
      const res = await api(alice).patch('/preferences').send({ dailyGoal: { flashcards: 0, questions: 0, minutes: 0 } }).expect(400);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    });
  });

  describe('study sessions', () => {
    it('records a session idempotently by clientId', async () => {
      const body = session({ subjectId: subject.id });
      const first = await api(alice).post('/study-sessions').send(body).expect(201);
      assert.equal(first.body.session.subjectId, subject.id);
      assert.equal(first.body.session.durationMin, 25);
      assert.equal(first.body.duplicate, false);
      const second = await api(alice).post('/study-sessions').send(body).expect(200);
      assert.equal(second.body.session.id, first.body.session.id);
      assert.equal(second.body.duplicate, true);
      assert.equal(await models.StudySession.countDocuments({ owner: alice.user.id }), 1);
    });

    it('rejects foreign subjects, future and stale sessions, bad input', async () => {
      await api(bob).post('/study-sessions').send(session({ subjectId: subject.id })).expect(404);
      await api(alice).post('/study-sessions').send(session({ startedAt: new Date(Date.now() + 60 * MIN).toISOString() })).expect(400);
      await api(alice).post('/study-sessions').send(session({ startedAt: new Date(Date.now() - 8 * DAY).toISOString() })).expect(400);
      await api(alice).post('/study-sessions').send(session({ durationMin: 0 })).expect(400);
      await api(alice).post('/study-sessions').send(session({ clientId: 'bad id!' })).expect(400);
      await api(alice).post('/study-sessions').send({ ...session(), extra: true }).expect(400);
    });

    it('lists own sessions with totals and deletes them (404 for others)', async () => {
      const created = (await api(alice).post('/study-sessions').send(session({ durationMin: 15 })).expect(201)).body.session;
      const list = await api(alice).get('/study-sessions?days=7').expect(200);
      assert.equal(list.body.totals.count, 2);
      assert.equal(list.body.totals.minutes, 40);
      const bySubject = await api(alice).get(`/study-sessions?subjectId=${subject.id}`).expect(200);
      assert.equal(bySubject.body.totals.count, 1);
      assert.equal((await api(bob).get('/study-sessions').expect(200)).body.totals.count, 0);
      await api(bob).delete(`/study-sessions/${created.id}`).expect(404);
      await api(alice).delete(`/study-sessions/${created.id}`).expect(204);
      await api(alice).delete(`/study-sessions/${created.id}`).expect(404);
      await api(alice).get('/study-sessions?days=500').expect(400);
    });

    it('shows focus sessions in the subject heat-map without changing readiness', async () => {
      const { body } = await api(alice).get(`/subjects/${subject.id}/progress?tz=UTC`).expect(200);
      const total = body.progress.activity.days.reduce((sum, d) => sum + (d.byKind.focus ?? 0), 0);
      assert.equal(total, 1);
      assert.ok(!body.progress.readiness.components.some((c) => c.id === 'focus'));
      const overview = await api(alice).get('/progress/overview?tz=UTC').expect(200);
      assert.equal(overview.body.subjects[0].activeDays >= 1, true);
    });
  });

  describe('today', () => {
    it('reports goal progress, streak, plan tasks and weak topics', async () => {
      await api(alice).patch('/preferences').send({ dailyGoal: { flashcards: 2, questions: 1, minutes: 0, mode: 'all' } }).expect(200);
      const owner = alice.user.id;
      const now = Date.now();
      const card = new models.Flashcard()._id;
      const review = (at) => ({ owner, subject: subject.id, card, rating: 3, kind: 'review', reviewedAt: new Date(at) });
      await models.FlashcardReview.insertMany([review(now - 2000), review(now - 1000), review(now - DAY), review(now - DAY)]);
      await models.QuestionAttempt.insertMany([
        { owner, subject: subject.id, type: 'mcq', score: 10, createdAt: new Date(now - DAY) },
      ]);
      const todayKey = new Date(now).toISOString().slice(0, 10);
      const yesterdayKey = new Date(now - DAY).toISOString().slice(0, 10);
      await models.StudyPlan.create({
        owner,
        subject: subject.id,
        days: [
          { date: new Date(`${yesterdayKey}T00:00:00Z`), title: 'Day 1', tasks: ['Read chapter 1', 'Flashcards'] },
          { date: new Date(`${todayKey}T00:00:00Z`), title: 'Day 2', tasks: ['Read chapter 2', 'Mock exam'], kind: 'review' },
        ],
      });

      let { body } = await api(alice).get('/today?tz=UTC').expect(200);
      let today = body.today;
      assert.equal(today.date, todayKey);
      // sessions recorded above started 30 min ago: they count for today unless that was before midnight (UTC)
      const minutesToday = (await models.StudySession.find({ owner }).lean())
        .filter((s) => s.startedAt.toISOString().slice(0, 10) === todayKey)
        .reduce((sum, s) => sum + s.durationMin, 0);
      assert.deepEqual(today.done, { flashcards: 2, questions: 0, minutes: minutesToday });
      assert.equal(today.goalMet, false);
      assert.equal(today.percent, 50);
      assert.equal(today.streak, 1); // yesterday met (2 cards + 1 question); today still open
      assert.equal(today.week.length, 7);
      assert.equal(today.week.at(-2).met, true);
      assert.equal(today.plan.length, 1);
      assert.equal(today.plan[0].subjectName, 'Strategy');
      assert.deepEqual(
        today.plan[0].today.tasks.map((t) => [t.key, t.done]),
        [
          ['1:0', false],
          ['1:1', false],
        ],
      );
      assert.equal(today.plan[0].overdue, 2);
      assert.ok(Array.isArray(today.weakTopics));

      await api(alice)
        .post(`/subjects/${subject.id}/plan/progress`)
        .send({ planVersion: today.plan[0].planVersion, key: '1:0', done: true })
        .expect(200);
      await models.QuestionAttempt.create({ owner, subject: subject.id, type: 'open', score: 5 });
      ({ body } = await api(alice).get('/today?tz=UTC').expect(200));
      today = body.today;
      assert.equal(today.goalMet, true);
      assert.equal(today.streak, 2);
      assert.equal(today.plan[0].today.tasks[0].done, true);

      const other = await api(bob).get('/today').expect(200);
      assert.deepEqual(other.body.today.done, { flashcards: 0, questions: 0, minutes: 0 });
      assert.equal(other.body.today.plan.length, 0);
    });
  });

  describe('cascades', () => {
    it('deleting a subject deletes its sessions; deleting the account deletes all', async () => {
      const temp = (await api(alice).post('/subjects').send({ name: 'Temp' }).expect(201)).body.subject;
      await api(alice).post('/study-sessions').send(session({ subjectId: temp.id })).expect(201);
      await api(alice).delete(`/subjects/${temp.id}`).expect(204);
      assert.equal(await models.StudySession.countDocuments({ subject: temp.id }), 0);
      assert.ok((await models.StudySession.countDocuments({ owner: alice.user.id })) > 0);
      await api(alice).delete('/auth/me').send({ password: alice.password }).expect(204);
      assert.equal(await models.StudySession.countDocuments({ owner: alice.user.id }), 0);
    });
  });
});
