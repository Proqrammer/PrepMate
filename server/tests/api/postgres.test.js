/**
 * Postgres below the models gives the same answers as the documents in plain JavaScript, also when requests come at the same moment.
 * Needs a Postgres server only for tests: DATABASE_URL_TEST=postgresql://... npm test
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startTestApp, stopTestApp } from '../helpers/setup.js';

const skip = process.env.DATABASE_URL_TEST ? false : 'DATABASE_URL_TEST is not set';

describe('documents in Postgres', { skip }, () => {
  let models;
  let mongoose;
  let js;
  let raw;
  const id = () => new mongoose.Types.ObjectId();

  before(async () => {
    ({ models, mongoose } = await startTestApp());
    js = await import('../../src/db/documents.js');
    raw = models.Question.collection;
  });
  after(stopTestApp);
  beforeEach(() => mongoose.connection.dropDatabase());

  it('gives back what was stored', async () => {
    const doc = {
      _id: id(),
      zeta: 1, // the order of the keys stays
      alpha: { list: [id(), null, 'ə“ş”😀', 1.5, true, new Date('2026-01-02T03:04:05.000Z')], empty: {}, none: null },
      picture: new mongoose.mongo.Binary(Buffer.from([0, 255, 7])),
    };
    await raw.insertOne(doc);
    const found = await raw.findOne({ _id: doc._id });
    assert.deepEqual(Object.keys(found), Object.keys(doc));
    assert.deepEqual(found.alpha, doc.alpha);
    assert.deepEqual([...found.picture.buffer], [0, 255, 7]);
    await raw.updateOne({ _id: doc._id }, { $set: { alpha: 'a\u0000b\ud800' } });
    assert.equal((await raw.findOne({ _id: doc._id })).alpha, 'ab\ufffd');
  });

  it('filters, sorts and pages like plain JavaScript', async () => {
    const { Material } = models;
    const paths = Object.fromEntries(['ObjectId', 'String', 'Number', 'Date', 'Array'].map((type) => [type, Object.values(models).flatMap((model) => (model?.schema ? Object.values(model.schema.paths) : [])).find((path) => path.instance === type)?.path]));
    assert.ok(paths.Date && paths.Number);
    const owners = [id(), id()];
    const values = {
      owner: owners,
      originalName: ['a', 'B', 'ç', 'Zz', '', null],
      size: [0, 2, 10, -3, null],
      status: ['ready', 'failed', undefined],
      createdAt: [new Date('2026-12-25T10:00:00.000Z'), new Date('2026-12-25T10:00:00.120Z'), new Date('2025-01-01T00:00:00.000Z'), null],
      other: [['x', 'y'], [{ user: owners[0] }], 'x', undefined],
    };
    let seed = 7;
    const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
    const pick = (list) => list[random(list.length)];
    const docs = Array.from({ length: 80 }, () => js.clone({ _id: id(), ...Object.fromEntries(Object.entries(values).map(([key, list]) => [key, pick(list)])) }));
    await Material.collection.insertMany(docs);
    const operators = ['$eq', '$ne', '$gt', '$gte', '$lt', '$lte', '$in', '$nin', '$exists'];
    const part = () => {
      const key = pick(Object.keys(values));
      const value = () => pick(values[key].filter((item) => item !== undefined && !Array.isArray(item)));
      const operator = pick(operators);
      if (random(3) === 0) return { [key]: value() };
      if (operator === '$exists') return { [key]: { $exists: random(2) === 0 } };
      return { [key]: { [operator]: operator.endsWith('in') ? [value(), value()] : value() } };
    };
    const names = (list) => list.map((doc) => String(doc._id));
    for (let i = 0; i < 400; i += 1) {
      const filter = [part(), { $and: [part(), part()] }, { $or: [part(), part()] }, { ...part(), $nor: [part()] }, { 'other.user': owners[0] }][random(5)];
      const sort = pick([undefined, { size: 1 }, { createdAt: -1, originalName: 1 }, { originalName: -1 }]);
      const [skipped, limit] = [random(4), random(12)];
      const expected = js.sortRows(docs.filter((doc) => js.matches(doc, filter)), sort);
      const label = JSON.stringify({ filter, sort, skipped, limit });
      const found = await Material.collection.find(filter, { sort, skip: skipped, limit }).toArray();
      assert.deepEqual(names(found), names(expected.slice(skipped, limit ? skipped + limit : undefined)), label);
      assert.equal(await Material.collection.countDocuments(filter), expected.length, label);
    }
    const projection = { originalName: 1, size: 1 };
    assert.deepEqual(await Material.collection.find({ 'other.user': owners[0] }, { projection }).toArray(), docs.filter((doc) => js.matches(doc, { 'other.user': owners[0] })).map((doc) => js.project(doc, projection)));
    assert.ok(!('originalName' in (await Material.collection.findOne({}, { projection: { originalName: 0 } }))));
  });

  it('loses no change when many come at once', async () => {
    const _id = id();
    await raw.insertOne({ _id, count: 0, list: [] });
    await Promise.all(Array.from({ length: 40 }, (_, i) => raw.updateOne({ _id }, { $inc: { count: 1 }, $push: { list: i } })));
    const doc = await raw.findOne({ _id });
    assert.equal(doc.count, 40);
    assert.equal(new Set(doc.list).size, 40);
    // A quota: only as many as allowed get through.
    const taken = await Promise.all(Array.from({ length: 20 }, () => raw.updateOne({ _id, count: { $lt: 45 } }, { $inc: { count: 1 } })));
    assert.equal(taken.filter((result) => result.modifiedCount).length, 5);
  });

  it('keeps unique values unique, with the error the services know', async () => {
    const { Job, PlanProgress, User } = models;
    await User.collection.insertOne({ email: 'a@example.com' });
    await assert.rejects(User.collection.insertOne({ email: 'a@example.com' }), { code: 11000 });
    const subject = id();
    await Job.collection.insertMany([{ subject, active: false }, { subject, active: false }, { subject, active: true }]);
    await assert.rejects(Job.collection.insertOne({ subject, active: true }), { code: 11000 });
    const key = { owner: id(), subject };
    await Promise.all(Array.from({ length: 10 }, () => PlanProgress.collection.updateOne(key, { $inc: { n: 1 } }, { upsert: true })));
    assert.deepEqual((await PlanProgress.collection.find(key).toArray()).map((doc) => doc.n), [10]);
  });

  it('stores the others when one of a list is there already', async () => {
    const { User } = models;
    const people = ['a', 'b', 'a', 'c'].map((name) => ({ email: `${name}@example.com` }));
    await assert.rejects(User.collection.insertMany(people, { ordered: false }), { code: 11000 });
    assert.equal(await User.collection.countDocuments({}), 3);
    await User.collection.deleteMany({});
    await assert.rejects(User.collection.insertMany(people), { code: 11000 });
    assert.equal(await User.collection.countDocuments({}), 2);
  });
});
