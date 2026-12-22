/**
 * What happens around the student's midnight, with injected clocks: flashcard learn-ahead, daily counts,
 * activity/streak days, countdown and the first day of the study plan.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

const at = (iso) => new Date(iso);
const MINUTE = 60_000;

describe('day boundaries', { skip }, () => {
  let app;
  let request;
  let models;
  let student;
  let flashcards;
  let time;

  const newSubject = async (cards, body = {}) => {
    const auth = (req) => req.set('Authorization', student.auth);
    const { subject } = (await auth(request(app).post('/api/v1/subjects')).send({ name: 'Midnight', ...body }).expect(201)).body;
    for (let i = 0; i < cards; i += 1) {
      await auth(request(app).post(`/api/v1/subjects/${subject.id}/flashcards`)).send({ front: `Front ${i}`, back: `Back ${i}` }).expect(201);
    }
    return subject;
  };

  before(async () => {
    ({ app, request, models } = await startTestApp());
    student = await registerUser(request, app);
    flashcards = await import('../../src/services/flashcard.service.js');
    time = await import('../../src/services/progress/time.js');
  });
  after(stopTestApp);

  // tzOffset = Date#getTimezoneOffset(): Vilnius in winter −120, Baku −240.
  for (const [place, tzOffset, midnight] of [
    ['UTC', 0, '2026-12-22T00:00:00Z'],
    ['Vilnius', -120, '2026-12-21T22:00:00Z'],
    ['Baku', -240, '2026-12-21T20:00:00Z'],
    ['New York', 300, '2026-12-22T05:00:00Z'],
  ]) {
    it(`a card answered shortly before midnight stays in the session (${place})`, async () => {
      const subject = await newSubject(1);
      const id = student.user.id;
      const before = (minutes) => new Date(at(midnight).getTime() - minutes * MINUTE);
      const queue = (now) => flashcards.getQueue(id, subject.id, { tzOffset }, { now });

      const [card] = (await queue(before(5))).cards;
      const { card: answered } = await flashcards.answerFlashcard(id, card.id, { rating: 3 }, { now: before(5) });
      assert.equal(new Date(answered.due).getTime(), before(-5).getTime(), 'due 5 minutes after midnight');

      const late = await queue(before(4));
      assert.deepEqual(late.counts, { new: 0, learning: 1, review: 0, total: 1 });
      assert.deepEqual(late.cards.map((c) => c.id), [card.id], 'offered ahead, nothing else is left');
      assert.equal(late.doneToday.new, 1);
      const overview = await flashcards.getOverview(id, { tzOffset }, { now: before(4) });
      assert.equal(overview.subjects.find((s) => s.subjectId === subject.id).due.learning, 1);

      const nextDay = await queue(before(-6));
      assert.equal(nextDay.counts.learning, 1);
      assert.equal(nextDay.doneToday.new, 0, 'a new day starts at the local midnight');
      await Promise.all([models.Flashcard.deleteMany({ owner: id }), models.FlashcardReview.deleteMany({ owner: id })]);
    });
  }

  it('counts activity, streak and the countdown in the student’s day, not the UTC day', async () => {
    const { getToday } = await import('../../src/services/today.service.js');
    const { getProgressOverview } = await import('../../src/services/progress.service.js');
    const subject = await newSubject(0, { examDate: '2026-12-24' });
    // 23:30 on 21 December in Vilnius, and 00:30 on the 22nd (still the 21st in UTC).
    for (const reviewedAt of [at('2026-12-21T21:30:00Z'), at('2026-12-21T22:30:00Z')]) {
      await models.FlashcardReview.create({
        owner: student.user.id, subject: subject.id, card: new models.Flashcard()._id, rating: 3, kind: 'review', reviewedAt,
      });
    }
    const options = { now: at('2026-12-21T22:31:00Z') };
    const today = await getToday(student.user.id, { tz: 'Europe/Vilnius' }, options);
    assert.equal(today.date, '2026-12-22');
    assert.equal(today.done.flashcards, 1);
    assert.deepEqual(today.week.slice(-2).map((d) => [d.date, d.flashcards]), [['2026-12-21', 1], ['2026-12-22', 1]]);
    const row = async (tz) => (await getProgressOverview(student.user.id, { tz, ...options })).find((r) => r.id === subject.id);
    assert.deepEqual([(await row('Europe/Vilnius')).daysToExam, (await row('Europe/Vilnius')).streak], [2, 2]);
    assert.deepEqual([(await row('UTC')).daysToExam, (await row('UTC')).streak], [3, 1]);
  });

  it('starts the study plan on the student’s today', async () => {
    const { buildStudyPlan } = await import('../../src/services/generation/studyPlan.js');
    const now = at('2026-12-21T22:30:00Z');
    const plan = (tz) => buildStudyPlan({ topics: [{ id: '1', title: 'A' }, { id: '2', title: 'B' }], examDate: '2026-12-24', today: time.localToday(now, tz) });
    assert.equal(plan('Europe/Vilnius').days[0].date.toISOString(), '2026-12-22T00:00:00.000Z');
    assert.equal(plan('Europe/Vilnius').days.length, 2);
    assert.equal(plan('America/New_York').days[0].date.toISOString(), '2026-12-21T00:00:00.000Z');
    assert.equal(plan('Not/AZone').days[0].date.toISOString(), '2026-12-21T00:00:00.000Z', 'unknown zones fall back to UTC');
  });
});
