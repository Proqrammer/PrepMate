/**
 * Every student reaches only their own data. The routes are read from the routers themselves, so a new route
 * makes these tests fail until it asks for a login and is listed below with a request in its right shape.
 */
import { startTestApp, stopTestApp, registerUser, sleep, FIXTURES_DIR } from '../helpers/setup.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';

const API = '/api/v1';
const PREFIX = { 'auth.routes.js': '/auth', 'subject.routes.js': '/subjects', 'admin.routes.js': '/admin' };
/** Open to everybody on purpose. */
const PUBLIC = new Set([
  'POST /auth/register', 'POST /auth/login', 'POST /auth/refresh', 'POST /auth/logout', 'POST /auth/forgot-password',
  'POST /auth/reset-password', 'POST /auth/reset-password/check', 'POST /auth/verify-email', 'GET /site-info',
  'GET /calendar/:token.ics', 'GET /shared-lists/:token', // the secret link is the key
]);
/** Not about another student's document: an invitation is meant for others, and an MP3 only exists with the voices installed. */
const OTHER = /^\w+ \/(invites\/:code|speech\/mp3\/:id)/;

let ctx;
let owner;
let stranger;
let ids;
const routes = [];

const send = (user, method, url, body) => {
  let req = ctx.request(ctx.app)[method.toLowerCase()](API + url);
  if (user) req = req.set('Authorization', user.auth);
  return body?.file ? req.attach(body.file, Buffer.from('some text for the test'), body.name) : req.send(body);
};
const ok = async (...args) => {
  const res = await send(owner, ...args);
  assert.ok(res.status < 300, `${args[0]} ${args[1]} → ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
  return res.body;
};

before(async () => {
  const folder = new URL('../../src/routes/', import.meta.url);
  ctx = await startTestApp({ withQueue: true });
  for (const file of await fs.readdir(folder)) {
    if (file === 'index.js') continue;
    const { default: router } = await import(new URL(file, folder).href);
    for (const { route } of router.stack) {
      if (!route) continue;
      const methods = new Set(route.stack.map((layer) => layer.method.toUpperCase()));
      for (const method of methods) routes.push(`${method} ${((PREFIX[file] ?? '') + route.path).replace(/(.)\/$/, '$1')}`);
    }
  }
  owner = await registerUser(ctx.request, ctx.app, { name: 'Alice Owner' });
  stranger = await registerUser(ctx.request, ctx.app, { name: 'Carol Stranger' });

  const { subject } = await ok('POST', '/subjects', { name: 'Private course' });
  await ctx.request(ctx.app).post(`${API}/subjects/${subject.id}/materials`).set('Authorization', owner.auth)
    .attach('files', path.join(FIXTURES_DIR, 'organizational-behaviour.txt')).expect(201);
  const { job } = await ok('POST', `/subjects/${subject.id}/generate`, {});
  for (let i = 0; i < 400; i += 1) {
    const { status } = (await ok('GET', `/jobs/${job.id}`)).job;
    if (status === 'completed') break;
    assert.notEqual(status, 'failed');
    await sleep(100);
  }
  const at = `/subjects/${subject.id}`;
  await ok('POST', `${at}/exam-questions`, { text: '1. Explain what motivates people at work.\n2. Compare two theories of motivation.' });
  const { topics } = await ok('GET', `${at}/topics`);
  const { questions } = await ok('GET', `${at}/questions`);
  const { topicNote } = await ok('PUT', `/topics/${topics[0].id}/note`, { body: 'my private note' });
  const { topic } = await ok('GET', `/topics/${topics[0].id}`);
  const word = topic.explanation.match(/\p{L}{6,}/u)[0];
  await ok('POST', `/topics/${topics[0].id}/highlights`, { exact: word });
  const note = await ctx.models.TopicNote.findOne({ topic: topics[0].id }).lean();
  assert.equal(topicNote ? String(topicNote.id ?? note._id) : String(note._id), String(note._id));
  const { group } = await ok('POST', '/groups', { name: 'Private group' });
  const { set } = await ok('POST', `/groups/${group.id}/sets`, { subjectId: subject.id, title: 'Private set', questionIds: questions.filter((q) => q.type === 'mcq').slice(0, 5).map((q) => q.id), confirmRights: true });
  await ok('POST', `/shared-sets/${set.id}/attempts`, {});
  await ok('POST', `/groups/${group.id}/rooms`, { setId: set.id });
  const { mockExam } = await ok('POST', `${at}/mock-exams`, { questionCount: 5, mode: 'practice' });
  await ok('POST', '/calendar/feeds', { subjectId: subject.id });
  await ok('POST', '/study-sessions', { subjectId: subject.id, startedAt: new Date(Date.now() - 30 * 60_000).toISOString(), durationMin: 25, clientId: 'isolation-1' });
  const { token } = await ok('POST', `${at}/share`, {});
  await ok('GET', `${at}/flashcards`);
  await ok('POST', `${at}/flashcards`, { front: 'private front', back: 'private back' });

  const { models } = ctx;
  const one = async (model, filter = {}) => String((await model.findOne({ owner: owner.user.id, ...filter }).lean())._id);
  ids = {
    subjectId: subject.id, topicId: topics[0].id, jobId: job.id, questionId: questions[0].id, noteId: String(note._id),
    highlightId: String(note.highlights[0]._id ?? note.highlights[0].id), materialId: await one(models.Material), examQuestionId: await one(models.ExamQuestion),
    cardId: await one(models.Flashcard), feedId: await one(models.CalendarFeed), sessionId: await one(models.StudySession), attemptId: await one(models.SetAttempt),
    mockExamId: mockExam.id, groupId: group.id, setId: set.id, roomId: String((await models.QuizRoom.findOne({ group: group.id }).lean())._id),
    userId: owner.user.id, token, topics: topics.map((t) => t.id), number: 1,
  };
  ids.own = (await send(stranger, 'POST', '/subjects', { name: 'Course of the stranger' })).body.subject.id;
});
after(stopTestApp);

const planVersion = '2026-12-24T00:00:00.000Z';
/** Requests that would work for the owner. No entry: the route needs no body. */
const BODY = {
  'PATCH /subjects/:subjectId': () => ({ name: 'taken over' }),
  'POST /subjects/:subjectId/cover': () => ({ file: 'file', name: 'a.jpg' }),
  'POST /subjects/:subjectId/materials': () => ({ file: 'files', name: 'a.txt' }),
  'POST /subjects/:subjectId/generate': () => ({}),
  'POST /subjects/:subjectId/mock-exams': () => ({ questionCount: 5, mode: 'practice' }),
  'POST /subjects/:subjectId/chat': () => ({ question: 'What is motivation?' }),
  'POST /subjects/:subjectId/exam-questions': () => ({ text: '1. What is a team?' }),
  'POST /subjects/:subjectId/exam-questions/preview': () => ({ text: '1. What is a team?' }),
  'POST /subjects/:subjectId/exam-questions/upload': () => ({ file: 'files', name: 'a.txt' }),
  'PATCH /exam-questions/:examQuestionId': () => ({ text: 'What is a changed question?' }),
  'POST /exam-questions/:examQuestionId/grade': () => ({ answer: 'People work for more than money.' }),
  'PATCH /materials/:materialId/role': () => ({ role: 'exam_questions' }),
  'POST /subjects/:subjectId/flashcards': () => ({ front: 'a', back: 'b' }),
  'POST /subjects/:subjectId/flashcards/import': () => ({ cards: [{ front: 'a', back: 'b' }] }),
  'PATCH /subjects/:subjectId/flashcards/settings': () => ({ newPerDay: 1 }),
  'GET /subjects/:subjectId/flashcards/export': () => undefined,
  'PATCH /flashcards/:cardId': () => ({ front: 'changed' }),
  'POST /flashcards/:cardId/answer': () => ({ rating: 3, durationMs: 10 }),
  'PATCH /groups/:groupId': () => ({ name: 'taken over' }),
  'POST /groups/:groupId/transfer': () => ({ userId: owner.user.id }),
  'PATCH /groups/:groupId/me': () => ({ leaderboardOptIn: true }),
  'POST /groups/:groupId/sets': () => ({ subjectId: ids.own, title: 'My set', questionIds: [ids.questionId], confirmRights: true }),
  'POST /groups/:groupId/rooms': () => ({ setId: ids.setId }),
  'POST /shared-sets/:setId/copy': () => ({ subjectId: ids.own }),
  'POST /set-attempts/:attemptId/answers': () => ({ index: 0, selectedOptionIndex: 0 }),
  'POST /rooms/:roomId/answer': () => ({ index: 0, optionIndex: 0 }),
  'PATCH /subjects/:subjectId/local-ai': () => ({ simple: true }),
  'PATCH /topics/:topicId': () => ({ title: 'taken over' }),
  'PUT /subjects/:subjectId/topics/order': () => ({ topicIds: ids.topics }),
  'PUT /topics/:topicId/note': () => ({ body: 'taken over' }),
  'POST /topics/:topicId/highlights': () => ({ exact: 'work' }),
  'PATCH /topics/:topicId/highlights/:highlightId': () => ({ color: 'green' }),
  'POST /questions/:questionId/attempts': () => ({ selfAssessment: 'knew' }),
  'POST /subjects/:subjectId/plan/progress': () => ({ planVersion, key: '0:0', done: true }),
  'POST /subjects/:subjectId/plan/progress/import': () => ({ planVersion, keys: ['0:0'] }),
  'POST /recall/questions/:questionId/attempts': () => ({ answer: 'People work for more than money.' }),
  'POST /subjects/:subjectId/recall/questions': () => ({ items: [{ text: 'What is a team?' }], origin: 'own' }),
  'POST /mock-exams/:mockExamId/answers': () => ({ index: 0, selectedOptionIndex: 0 }),
  'POST /shared-lists/:token/import': () => ({ subjectId: ids.subjectId }),
};
const QUERY = { 'GET /subjects/:subjectId/flashcards/export': '?format=csv' };

const fill = (route) => {
  const url = route.replace(/^\w+ /, '').replace(/:(\w+)/g, (_all, name) => (route.includes('/recall/questions/') && name === 'questionId' ? ids.examQuestionId : ids[name] ?? `missing-${name}`));
  return url + (QUERY[route] ?? '');
};
const about = (route) => route.includes('/:') && !PUBLIC.has(route) && !OTHER.test(route) && !/^\w+ \/admin\//.test(route);
/** Everything in the database that does not belong to the stranger. */
const everything = async () => {
  const found = {};
  for (const [name, model] of Object.entries(ctx.models)) {
    if (typeof model?.find !== 'function' || !model.collection) continue;
    const docs = await model.find({}).lean();
    found[name] = JSON.stringify(docs.filter((doc) => ![doc._id, doc.owner, doc.user].map(String).includes(stranger.user.id)).sort((a, b) => String(a._id).localeCompare(String(b._id))));
  }
  return found;
};

describe('isolation of the students', () => {
  test('without a login every route answers 401, except the public ones', async () => {
    assert.ok(routes.length > 120, `only ${routes.length} routes found`);
    for (const route of PUBLIC) assert.ok(routes.includes(route), `${route} does not exist any more`);
    for (const route of routes.filter((name) => !PUBLIC.has(name))) {
      const res = await send(null, route.split(' ')[0], fill(route));
      assert.equal(res.status, 401, `${route} → ${res.status}`);
    }
  });

  test('a normal student gets 403 on every admin route', async () => {
    const admin = routes.filter((route) => /^\w+ \/admin\//.test(route));
    assert.ok(admin.length >= 13);
    for (const route of admin) {
      const res = await send(stranger, route.split(' ')[0], fill(route));
      assert.equal(res.status, 403, `${route} → ${res.status}`);
    }
  });

  test("another student gets 404 for everything of the owner, and nothing changes", async () => {
    const list = routes.filter(about);
    assert.ok(list.length > 85, `only ${list.length} routes found`);
    const before = await everything();
    assert.match(before.TopicNote, /my private note/);
    const wrong = [];
    for (const route of list) {
      const res = await send(stranger, route.split(' ')[0], fill(route), BODY[route]?.());
      // 400 would only say that the request had the wrong shape, not that the door is closed.
      if (res.status !== 404) wrong.push(`${route} → ${res.status} ${JSON.stringify(res.body).slice(0, 140)}`);
    }
    assert.deepEqual(wrong, []);
    const now = await everything();
    for (const name of Object.keys(before)) assert.equal(now[name], before[name], `${name} was changed`);
  });

  test('ids of others inside a request are refused too', async () => {
    assert.equal((await send(stranger, 'POST', '/calendar/feeds', { subjectId: ids.subjectId })).status, 404);
    const sent = await send(stranger, 'PATCH', `/subjects/${ids.own}`, { name: 'Still mine', owner: owner.user.id });
    assert.equal(sent.status, 200);
    assert.equal(String((await ctx.models.Subject.findById(ids.own).lean()).owner), stranger.user.id);
    const me = await send(stranger, 'PATCH', '/auth/me', { name: 'Carol Stranger', role: 'admin', emailVerified: true });
    assert.equal(me.body.user.role, 'user');
  });

  test('a member of the group is not its owner and still cannot open the course', async () => {
    const member = await registerUser(ctx.request, ctx.app, { name: 'Bob Member' });
    const { group } = await ok('GET', `/groups/${ids.groupId}`);
    assert.ok((await send(member, 'POST', `/invites/${group.invite.code}/join`)).status < 300);
    const seen = await send(member, 'GET', `/groups/${ids.groupId}`);
    assert.equal(seen.status, 200);
    assert.ok(!JSON.stringify(seen.body).includes('@example.com'), 'members never see email addresses');
    assert.equal((await send(member, 'PATCH', `/groups/${ids.groupId}`, { name: 'By Bob' })).status, 403);
    assert.equal((await send(member, 'DELETE', `/shared-sets/${ids.setId}`)).status, 403);
    assert.equal((await send(member, 'GET', `/set-attempts/${ids.attemptId}`)).status, 404);
    assert.equal((await send(member, 'GET', `/subjects/${ids.subjectId}`)).status, 404);
  });
});
