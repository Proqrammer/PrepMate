/**
 * The cases of the recall API. They run against a test database (tests/api/recall.test.js) and, so that
 * they also run without one, with the models kept in memory (tests/unit/recallApi.test.js).
 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import mongoose from 'mongoose';
import { addDays } from '../../src/services/recall/schedule.js';

const SLIDES = `--- Slide 1 ---
Open systems
An open system exchanges energy and information with its environment.
A closed system does not exchange anything with its environment.
--- Slide 2 ---
Equifinality
Equifinality means that a system can reach the same final state from different starting points.
Negative entropy is the energy that a system imports in order to survive.`;

/** `setup()` → { app, request, models, alice, bob, admin }; users: { id, auth }. */
export function recallCases(setup) {
  let ctx;
  let subject;
  let questions;
  const send = (method, url, body, user = ctx.alice) => {
    const call = ctx.request(ctx.app)[method](`/api/v1${url}`).set('Authorization', user.auth);
    return body === undefined ? call : call.send(body);
  };
  const get = async (url, status = 200) => (await send('get', url).expect(status)).body;
  const answer = async (question, ticked, text = 'What I remember', status = 200) =>
    (await send('post', `/recall/questions/${question.id}/attempts`, { answer: text, ticked, tz: 'UTC' }).expect(status)).body;
  const today = () => get(`/recall/today?subjectId=${subject.id}&tz=UTC`);
  const utcToday = () => new Date().toISOString().slice(0, 10);

  /** Moves everything stored n days into the past, as if n days went by. */
  const daysPass = async (n) => {
    const { ExamQuestion, RecallAttempt, UsageEvent } = ctx.models;
    const back = (day) => (day ? addDays(day, -n) : day);
    for (const doc of await ExamQuestion.find({ subject: subject.id })) {
      if (!doc.recall?.lastDay) continue;
      const shift = (p) => ({ ...p, lastDay: back(p.lastDay), dueOn: back(p.dueOn) });
      const { prev, ...now } = doc.toObject().recall;
      await ExamQuestion.updateOne({ _id: doc._id }, { $set: { recall: { ...shift(now), ...(prev ? { prev: shift(prev) } : {}) } } });
    }
    for (const doc of await RecallAttempt.find({}).sort({ day: 1 }).lean()) await RecallAttempt.updateOne({ _id: doc._id }, { $set: { day: back(doc.day) } });
    for (const doc of await UsageEvent.find({}).sort({ day: 1 }).lean()) await UsageEvent.updateOne({ _id: doc._id }, { $set: { day: back(doc.day) } });
  };
  const events = async () => (await ctx.models.UsageEvent.find({ owner: ctx.alice.id }).lean()).map((event) => event.name).sort();

  it('a new course has nothing to do', async () => {
    ctx = await setup();
    const { Subject, Material, Topic, Question } = ctx.models;
    assert.deepEqual(await get('/recall/today'), { course: null, courses: [], target: 3, doneToday: [], next: null, remaining: 0, plan: null });
    subject = await Subject.create({ owner: ctx.alice.id, name: 'Systems', examDate: new Date(Date.now() + 40 * 864e5) });
    const scope = { owner: ctx.alice.id, subject: subject.id };
    ctx.material = await Material.create({ ...scope, originalName: 'week 1.pdf', kind: 'pdf', status: 'ready', text: SLIDES, charCount: SLIDES.length });
    // Older documents have no role.
    await Material.updateOne({ _id: ctx.material._id }, { $unset: { role: 1 } });
    const topic = await Topic.create({
      ...scope,
      order: 0,
      title: 'Open systems',
      summary: 'An open system exchanges energy with its environment and it can reach the same final state in many ways.',
      keyTerms: [{ term: 'Equifinality', definition: 'A system can reach the same final state from different starting points.' }],
    });
    await Question.create({ ...scope, topic: topic._id, type: 'open', prompt: 'Compare “open system” and “closed system”: what is the difference between them?' });
    const [course] = (await get('/recall/courses')).courses;
    assert.deepEqual({ ...course, examDate: null }, { id: subject.id, name: 'Systems', examDate: null, daysLeft: 40, known: 0, total: 0, gaps: 0, answeredToday: 0, hasMaterials: true });
  });

  it('suggests questions and stores the chosen ones once, matched with the slides', async () => {
    const { suggestions } = await get(`/subjects/${subject.id}/recall/suggestions`);
    assert.deepEqual(suggestions.map((s) => s.text), [
      'Define “Equifinality” and explain why this concept is important.',
      'Compare “open system” and “closed system”: what is the difference between them?',
    ]);
    const url = `/subjects/${subject.id}/recall/questions`;
    const { questions: added } = (await send('post', url, { items: [...suggestions, suggestions[0]], origin: 'suggested' }).expect(201)).body;
    assert.deepEqual(added.map((q) => [q.order, q.origin, q.group, q.lastAnsweredOn]), [[0, 'suggested', 'Open systems', null], [1, 'suggested', 'Open systems', null]]);
    assert.deepEqual((await send('post', url, { items: suggestions, origin: 'suggested' }).expect(201)).body.questions, []);
    assert.deepEqual((await get(`/subjects/${subject.id}/recall/suggestions`)).suggestions.filter((s) => /Equifinality|closed/.test(s.text)), []);
    await send('post', url, { items: [], origin: 'own' }).expect(400);
    await send('post', url, { items: [{ text: 'Something' }], origin: 'lecturer' }).expect(400);
    const own = [1, 2, 3].map((n) => ({ text: `Own question number ${n} about systems and their environment` }));
    await send('post', url, { items: own, origin: 'own' }).expect(201);
    assert.ok((await ctx.models.ExamQuestion.find({ subject: subject.id })).every((q) => q.matchStrength !== 'pending'));
    assert.deepEqual(await events(), ['setup_finished']);
  });

  it('shows ideas with their slide; old questions without the new fields work', async () => {
    // A fixed outline, so that changes of the matching do not change these cases. The third question is a gap.
    const { ExamQuestion } = ctx.models;
    const points = [1, 2, 3, 4].map((n) => ({ text: `Idea ${n}`, kind: 'explanation', source: `week 1.pdf, slide ${n}` }));
    for (const doc of await ExamQuestion.find({ subject: subject.id })) {
      const change = doc.order === 2 ? { matchStrength: 'none', outline: { points: [], keyTerms: [], sources: [] } } : { matchStrength: doc.order === 1 ? 'weak' : 'strong', 'outline.points': points };
      await ExamQuestion.updateOne({ _id: doc._id }, { $set: change, ...(doc.order === 0 ? { $unset: { origin: 1, recall: 1 } } : {}) });
    }
    const list = await get(`/subjects/${subject.id}/recall?tz=Europe/Vilnius`);
    questions = list.questions;
    assert.deepEqual(questions.map((q) => [q.state, q.unsure]), [['none', false], ['none', true], ['none', false], ['none', false], ['none', false]]);
    assert.deepEqual(questions.map((q) => q.uncovered), [false, false, true, false, false]);
    assert.equal(questions[0].origin, 'lecturer');
    assert.equal(questions[0].ideas, undefined);
    assert.deepEqual([list.course.total, list.course.gaps, list.course.known], [5, 1, 0]);
    const one = await get(`/recall/questions/${questions[0].id}`);
    assert.deepEqual(one.question.ideas[2], { text: 'Idea 3', source: 'week 1.pdf, slide 3', material: String(ctx.material._id), page: 3 });
    assert.equal(one.course.id, subject.id);
    assert.deepEqual((await get(`/recall/questions/${questions[2].id}`)).question.ideas, []);
  });

  it('three questions finish the day; the same question again replaces the answer', async () => {
    let state = await today();
    assert.deepEqual([state.course.id, state.next.id, state.next.ideas.length, state.remaining, state.doneToday.length], [subject.id, questions[0].id, 4, 3, 0]);
    const first = await answer(questions[0], [0, 1, 1]);
    assert.deepEqual([first.result, first.returnsIn, first.dayFinished, first.question.state, first.question.lastAnsweredOn], ['part', 3, false, 'part', utcToday()]);
    const better = await answer(questions[0], [0, 1, 2, 3], 'More');
    assert.deepEqual([better.result, better.returnsIn, better.question.state], ['full', 4, 'once']);
    const stored = await ctx.models.RecallAttempt.find({ question: questions[0].id }).lean();
    assert.deepEqual(stored.map((a) => [a.answer, a.ticked, a.result, String(a.owner)]), [['More', [0, 1, 2, 3], 'full', ctx.alice.id]]);

    const blank = await answer(questions[1], [], '');
    assert.deepEqual([blank.result, blank.returnsIn, blank.question.state], ['none', 1, 'none']);
    state = await today();
    assert.deepEqual([state.next.id, state.remaining, state.doneToday.map((q) => q.id), state.course.answeredToday], [questions[3].id, 1, [questions[0].id, questions[1].id], 2]);
    assert.equal((await answer(questions[3], [0, 1])).dayFinished, true);
    state = await today();
    assert.deepEqual([state.next, state.remaining, state.doneToday.length], [null, 0, 3]);
    assert.deepEqual(await events(), ['day_finished', 'first_answer', 'setup_finished']);
  });

  it('refuses ticks for an empty answer, unknown ideas and a gap without an own mark', async () => {
    assert.equal((await answer(questions[4], [0], ' ', 400)).error.code, 'VALIDATION_ERROR');
    assert.equal((await answer(questions[4], [4], 'x', 400)).error.code, 'VALIDATION_ERROR');
    assert.equal((await answer(questions[2], [], 'x', 409)).error.code, 'QUESTION_NOT_COVERED');
    assert.equal((await get(`/recall/questions/${questions[4].id}`)).question.lastAnsweredOn, null);
  });

  it('missed questions return first, two good days make a question known', async () => {
    await daysPass(4);
    const state = await today();
    assert.deepEqual([state.next.id, state.remaining, state.doneToday], [questions[1].id, 3, []]);
    const known = await answer(questions[0], [0, 1, 2, 3]);
    assert.deepEqual([known.question.state, known.returnsIn], ['known', 10]);
    assert.equal((await today()).course.known, 1);
    assert.deepEqual(await events(), ['day_finished', 'first_answer', 'returned', 'setup_finished']);
    await ctx.models.Subject.updateOne({ _id: subject.id }, { $set: { examDate: new Date(`${addDays(utcToday(), 6)}T00:00:00Z`) } });
    const capped = (await get(`/recall/questions/${questions[0].id}`)).question;
    assert.deepEqual([capped.returnsIn, capped.dueOn], [5, addDays(utcToday(), 5)]);
  });

  it('chooses the course with the nearest exam that has something to do', async () => {
    const later = await ctx.models.Subject.create({ owner: ctx.alice.id, name: 'Later' });
    await send('post', `/subjects/${later.id}/recall/questions`, { items: [{ text: 'A question without slides' }], origin: 'own' }).expect(201);
    const state = await get('/recall/today');
    assert.equal(state.course.id, subject.id);
    assert.deepEqual(state.courses.map((course) => [course.name, course.gaps, course.hasMaterials]), [['Systems', 1, true], ['Later', 1, false]]);
    // Without slides the student marks the own answer; nothing written is never "known".
    const { next } = await get(`/recall/today?subjectId=${later.id}`);
    assert.deepEqual([next.text, next.uncovered, next.ideas], ['A question without slides', true, []]);
    const mark = async (body) => (await send('post', `/recall/questions/${next.id}/attempts`, { tz: 'UTC', ...body }).expect(200)).body;
    assert.deepEqual([(await mark({ answer: 'I know it', self: 'full' })).question.state, (await mark({ answer: ' ', self: 'full' })).result], ['once', 'none']);
    await send('post', `/recall/questions/${next.id}/attempts`, { answer: 'x', self: 'best' }).expect(400);
    await ctx.models.RecallAttempt.deleteMany({ subject: later.id });
    await ctx.models.ExamQuestion.deleteMany({ subject: later.id });
    await ctx.models.Subject.deleteOne({ _id: later.id });
  });

  it('collects what is still open for the last day', async () => {
    const page = await get(`/subjects/${subject.id}/recall/last-day?tz=UTC`);
    const list = (await get(`/subjects/${subject.id}/recall?tz=UTC`)).questions;
    const ids = (rows) => rows.map((row) => row.id).sort();
    assert.equal(page.course.id, subject.id);
    assert.deepEqual(ids(page.gaps), ids(list.filter((row) => row.uncovered)));
    assert.deepEqual(ids(page.open), ids(list.filter((row) => !row.uncovered && row.state !== 'known')));
    assert.ok(page.open.length && page.open.every((row) => row.ideas.length));
    const order = page.open.map((row) => ['none', 'part', 'once'].indexOf(row.state));
    assert.deepEqual(order, [...order].sort());
    assert.deepEqual(page.weakTopics, []); // nothing was practised
    assert.equal(page.topicCount, 1);
    await send('get', `/subjects/${subject.id}/recall/last-day`, undefined, ctx.bob).expect(404);
  });

  it('plans tomorrow', async () => {
    const plan = { when: 'afterLectures', forDate: addDays(utcToday(), 1) };
    assert.deepEqual((await send('put', '/recall/plan', { when: 'afterLectures', tz: 'UTC' }).expect(200)).body, { plan });
    assert.deepEqual((await today()).plan, plan);
    await send('put', '/recall/plan', { when: 'midnight' }).expect(400);
    assert.deepEqual((await send('put', '/recall/plan', { when: null, tz: 'Not/AZone' }).expect(200)).body, { plan: null });
    assert.equal((await today()).plan, null);
  });

  it("other people's data is not found", async () => {
    const id = questions[0].id;
    for (const [method, url, body] of [
      ['get', `/recall/today?subjectId=${subject.id}`],
      ['get', `/subjects/${subject.id}/recall`],
      ['get', `/subjects/${subject.id}/recall/suggestions`],
      ['post', `/subjects/${subject.id}/recall/questions`, { items: [{ text: 'Question' }], origin: 'own' }],
      ['get', `/recall/questions/${id}`],
      ['post', `/recall/questions/${id}/attempts`, { answer: 'x', ticked: [] }],
    ]) {
      assert.equal((await send(method, url, body, ctx.bob).expect(404)).body.error.code, 'NOT_FOUND', url);
    }
    await ctx.request(ctx.app).get('/api/v1/recall/today').expect(401);
    await send('get', '/recall/questions/nope').expect(400);
  });

  it('counts events for the admin only', async () => {
    await send('get', '/admin/usage-events').expect(403);
    const { events: counts } = (await send('get', '/admin/usage-events', undefined, ctx.admin).expect(200)).body;
    assert.deepEqual(counts.find((event) => event.name === 'returned'), { name: 'returned', users: 1, events: 1 });
    assert.equal(counts.length, 5);
  });

  it('answers go with their question', async () => {
    const { ExamQuestion, RecallAttempt } = ctx.models;
    assert.equal(await RecallAttempt.countDocuments({ question: questions[0].id }), 2);
    await send('delete', `/exam-questions/${questions[0].id}`).expect(204);
    assert.equal(await RecallAttempt.countDocuments({ question: questions[0].id }), 0);
    // A list that is read again replaces its questions by their ids.
    await ExamQuestion.deleteMany({ _id: mongoose.trusted({ $in: [questions[1].id] }), owner: ctx.alice.id });
    assert.equal(await RecallAttempt.countDocuments({ question: questions[1].id }), 0);
    assert.ok(await RecallAttempt.countDocuments({ owner: ctx.alice.id }));
    await send('delete', `/subjects/${subject.id}/exam-questions`).expect(204);
    assert.equal(await RecallAttempt.countDocuments({ owner: ctx.alice.id }), 0);
  });

  it('deleting the course leaves only the counts', async () => {
    const { ExamQuestion, RecallAttempt, UsageEvent } = ctx.models;
    const url = `/subjects/${subject.id}/recall/questions`;
    const [question] = (await send('post', url, { items: [{ text: 'What is an open system?' }], origin: 'own' }).expect(201)).body.questions;
    await RecallAttempt.create({ owner: ctx.alice.id, subject: subject.id, question: question.id, day: utcToday(), result: 'none' });
    const before = await events();
    await send('delete', `/subjects/${subject.id}`).expect(204);
    assert.equal(await ExamQuestion.countDocuments({ subject: subject.id }), 0);
    assert.equal(await RecallAttempt.countDocuments({ subject: subject.id }), 0);
    assert.deepEqual(await events(), before);
    assert.equal(JSON.stringify(await UsageEvent.find({}).lean()).includes(subject.id), false);
    assert.deepEqual((await get('/recall/courses')).courses, []);
  });
}
