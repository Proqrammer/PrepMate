import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
const { default: request } = await import('supertest');
const { app } = await import('../../src/app.js');
const { ExamQuestion, SharedList, Subject, UsageEvent, User } = await import('../../src/models/index.js');
const { deleteSharesOf, importSharedList, slideLabel } = await import('../../src/services/share.service.js');
const { signAccessToken } = await import('../../src/services/token.service.js');

/** No database here: the models read and write lists in memory. */
const db = { users: [], subjects: [], questions: [], shares: [] };
const id = () => String(new mongoose.Types.ObjectId());
const matches = (filter) => (doc) => Object.entries(filter).every(([key, value]) => String(doc[key]) === String(value));
const query = (value) => {
  const chain = { select: () => chain, sort: () => chain, lean: () => chain, then: (resolve) => resolve(structuredClone(value)) };
  return chain;
};

before(() => {
  User.findById = (userId) => query(db.users.find(matches({ _id: userId })) ?? null);
  Subject.exists = async (filter) => db.subjects.find(matches(filter)) ?? null;
  Subject.findOne = (filter) => query(db.subjects.find(matches(filter)) ?? null);
  Subject.countDocuments = async (filter) => db.subjects.filter(matches(filter)).length;
  Subject.create = async (doc) => {
    db.subjects.push({ _id: id(), ...doc });
    return db.subjects.at(-1);
  };
  ExamQuestion.find = (filter) => query(db.questions.filter(matches(filter)).sort((a, b) => a.order - b.order));
  ExamQuestion.countDocuments = async (filter) => db.questions.filter(matches(filter)).length;
  ExamQuestion.insertMany = async (docs) => {
    db.questions.push(...docs.map((doc) => ({ _id: id(), ...doc })));
  };
  SharedList.findOne = (filter) => query(db.shares.find(matches(filter)) ?? null);
  SharedList.findOneAndUpdate = (filter, { $setOnInsert }) => {
    if (!db.shares.some(matches(filter))) db.shares.push({ _id: id(), ...filter, ...$setOnInsert });
    return query(db.shares.find(matches(filter)));
  };
  SharedList.deleteMany = async (filter) => {
    db.shares = db.shares.filter((doc) => !matches(filter)(doc));
  };
  UsageEvent.updateOne = async () => ({ upsertedCount: 1 });
});

let owner;
let reader;
let subject;

beforeEach(() => {
  owner = { _id: id(), name: 'Owner Surname', email: 'owner@example.com' };
  reader = { _id: id(), name: 'Reader' };
  subject = { _id: id(), owner: owner._id, name: 'Systems' };
  db.users = [owner, reader];
  db.subjects = [subject];
  db.shares = [];
  db.questions = [
    {
      _id: id(), owner: owner._id, subject: subject._id, order: 0, text: 'What is an open system?', parts: ['Give an example.'], group: 'Systems',
      matchStrength: 'strong', userAnswer: 'SECRET answer', confidence: 'ready', sourceName: 'SECRET list.pdf',
      outline: { points: [{ text: 'SECRET slide text', source: 'SECRET.pdf, slide 4' }], sources: [{ material: 'SECRET.pdf', slides: '4', topicTitle: 'SECRET topic' }] },
    },
    { _id: id(), owner: owner._id, subject: subject._id, order: 1, text: 'What is synergy?', parts: [], group: null, matchStrength: 'none', outline: {} },
  ];
});
after(() => mongoose.disconnect());

const as = (user, req) => req.set('Authorization', `Bearer ${signAccessToken(user._id)}`);
const shareUrl = () => `/api/v1/subjects/${subject._id}/share`;
const share = async () => (await as(owner, request(app).post(shareUrl())).expect(200)).body.token;

describe('sharing a question list', () => {
  test('one unguessable link per subject, only for its owner', async () => {
    assert.deepEqual((await as(owner, request(app).get(shareUrl())).expect(200)).body, { token: null, count: 2 });
    const token = await share();
    assert.match(token, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(await share(), token);
    assert.deepEqual((await as(owner, request(app).get(shareUrl())).expect(200)).body, { token, count: 2 });
    for (const method of ['get', 'post', 'delete']) {
      await as(reader, request(app)[method](shareUrl())).expect(404);
      await request(app)[method](shareUrl()).expect(401);
    }
  });

  test('the public list has the questions and slide numbers, nothing else', async () => {
    const res = await request(app).get(`/api/v1/shared-lists/${await share()}`).expect(200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.match(res.headers['x-robots-tag'], /noindex/);
    assert.deepEqual(res.body, {
      name: 'Systems',
      count: 2,
      questions: [
        { text: 'What is an open system?', parts: ['Give an example.'], group: 'Systems', slides: 'slide 4' },
        { text: 'What is synergy?', parts: [], group: null, slides: '' },
      ],
    });
    assert.ok(!/SECRET|Surname|example\.com/.test(res.text));
  });

  test('a stopped link is dead at once and a new one is different', async () => {
    const token = await share();
    await as(owner, request(app).delete(shareUrl())).expect(204);
    const gone = await request(app).get(`/api/v1/shared-lists/${token}`).expect(404);
    assert.equal(gone.headers['cache-control'], 'no-store');
    await as(reader, request(app).post(`/api/v1/shared-lists/${token}/import`)).expect(404);
    assert.notEqual(await share(), token);
  });

  test('unknown links, deleted subjects and disabled accounts answer 404', async () => {
    await request(app).get('/api/v1/shared-lists/short').expect(404);
    await request(app).get(`/api/v1/shared-lists/${'a'.repeat(32)}`).expect(404);
    const token = await share();
    owner.disabled = true;
    await request(app).get(`/api/v1/shared-lists/${token}`).expect(404);
    owner.disabled = false;
    db.subjects = [];
    await request(app).get(`/api/v1/shared-lists/${token}`).expect(404);
  });

  test('import makes a new subject with the questions only', async () => {
    const token = await share();
    await request(app).post(`/api/v1/shared-lists/${token}/import`).expect(401);
    const { body } = await as(reader, request(app).post(`/api/v1/shared-lists/${token}/import`).send({})).expect(201);
    assert.equal(body.added, 2);
    const copy = db.subjects.find(matches({ _id: body.subjectId }));
    assert.deepEqual([copy.name, copy.owner], ['Systems', reader._id]);
    const [first] = db.questions.filter(matches({ subject: body.subjectId }));
    const { _id, ...rest } = first;
    assert.deepEqual(rest, {
      owner: reader._id, subject: body.subjectId, order: 0, text: 'What is an open system?', parts: ['Give an example.'], group: 'Systems', origin: 'lecturer',
    });
  });

  test('import into an existing subject goes to its end and skips what is there', async () => {
    const own = { _id: id(), owner: reader._id, name: 'My systems' };
    db.subjects.push(own);
    db.questions.push({ _id: id(), owner: reader._id, subject: own._id, order: 7, text: 'what is SYNERGY', parts: [] });
    const token = await share();
    const send = (body) => as(reader, request(app).post(`/api/v1/shared-lists/${token}/import`).send(body));
    assert.deepEqual((await send({ subjectId: own._id }).expect(201)).body, { subjectId: own._id, added: 1 });
    assert.equal(db.questions.at(-1).order, 8);
    assert.deepEqual((await send({ subjectId: own._id }).expect(201)).body, { subjectId: own._id, added: 0 });
    await send({ subjectId: subject._id }).expect(404); // somebody else's subject
    await send({ subjectId: 'x' }).expect(400);
  });

  test('a double click makes one subject; a full subject refuses', async () => {
    const token = await share();
    const [a, b] = await Promise.all([importSharedList(reader._id, token), importSharedList(reader._id, token)]);
    assert.equal(a.subjectId, b.subjectId);
    assert.equal(db.subjects.length, 2);

    const full = { _id: id(), owner: reader._id, name: 'Full' };
    db.subjects.push(full);
    db.questions.push(...Array.from({ length: 499 }, (_, i) => ({ _id: id(), owner: reader._id, subject: full._id, order: i, text: `Question ${i}`, parts: [] })));
    await assert.rejects(importSharedList(reader._id, token, { subjectId: full._id }), { code: 'EXAM_QUESTION_LIMIT' });
  });

  test('cascades remove the links of a subject or of an account', async () => {
    db.shares = [{ owner: 'o', subject: '1' }, { owner: 'o', subject: '2' }, { owner: 'p', subject: '3' }];
    await deleteSharesOf({ owner: 'o', subject: '1' });
    assert.equal(db.shares.length, 2);
    await deleteSharesOf({ owner: 'o' });
    assert.deepEqual(db.shares, [{ owner: 'p', subject: '3' }]);
  });

  test('slide labels hold numbers only', () => {
    const label = (slides, matchStrength = 'strong') => slideLabel({ matchStrength, outline: { sources: [{ slides: '' }, { slides }] } });
    assert.equal(label('12'), 'slide 12');
    assert.equal(label('3–5, 7'), 'slides 3–5, 7');
    assert.equal(label('12', 'weak'), '');
    assert.equal(label('Lecture.pdf, slide 3'), '');
    assert.equal(slideLabel({ matchStrength: 'strong' }), '');
  });
});
