/**
 * The few driver calls the recall feature needs, kept in memory: the real models, services and routes run
 * without a database. Import setEnv.js first.
 */
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Types;
const plain = (value) => (value instanceof ObjectId || value?._bsontype === 'ObjectId' ? String(value) : value instanceof Date ? value.getTime() : value);
const clone = (value) => {
  if (Array.isArray(value)) return value.map(clone);
  if (value && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clone(v)]));
  return value;
};
const get = (doc, path) => path.split('.').reduce((value, key) => value?.[key], doc);
const set = (doc, path, value) => {
  const keys = path.split('.');
  const last = keys.pop();
  let target = doc;
  for (const key of keys) target = target[key] ??= {};
  if (value === undefined) delete target[last];
  else target[last] = clone(value);
};

const OPERATORS = {
  $in: (value, list) => list.some((item) => same(value, item)),
  $ne: (value, other) => !same(value, other),
  $gt: (value, other) => plain(value) > plain(other),
  $gte: (value, other) => plain(value) >= plain(other),
  $lt: (value, other) => plain(value) < plain(other),
  $lte: (value, other) => plain(value) <= plain(other),
  $exists: (value, wanted) => (value !== undefined) === wanted,
};
function same(value, other) {
  if (Array.isArray(value) && !Array.isArray(other)) return value.some((item) => same(item, other));
  return (plain(value) ?? null) === (plain(other) ?? null);
}
const matches = (doc, filter) =>
  Object.entries(filter ?? {}).every(([path, wanted]) => {
    if (path === '$and') return wanted.every((part) => matches(doc, part));
    const value = get(doc, path);
    const operators = wanted && typeof wanted === 'object' && Object.keys(wanted).filter((key) => key.startsWith('$'));
    if (operators?.length) {
      return operators.every((key) => {
        if (!OPERATORS[key]) throw new Error(`recallStore: ${key} is not supported`);
        return OPERATORS[key](value, wanted[key]);
      });
    }
    return same(value, wanted);
  });

const apply = (doc, update, inserted) => {
  for (const [path, value] of Object.entries(update.$set ?? {})) set(doc, path, value);
  if (inserted) for (const [path, value] of Object.entries(update.$setOnInsert ?? {})) set(doc, path, value);
  for (const path of Object.keys(update.$unset ?? {})) set(doc, path, undefined);
  for (const [path, value] of Object.entries(update.$inc ?? {})) set(doc, path, (get(doc, path) ?? 0) + value);
};

/** Replaces the collections of all loaded models; returns { docs(Model), clear() }. */
export function useMemoryStore() {
  const data = new Map();
  const docsOf = (name) => data.get(name) ?? data.set(name, []).get(name);

  for (const model of Object.values(mongoose.models)) {
    const { collection } = model;
    const name = collection.collectionName;
    const found = (filter) => docsOf(name).filter((doc) => matches(doc, filter));
    const sorted = (filter, { sort, limit, skip = 0 } = {}) => {
      const keys = sort instanceof Map ? [...sort] : Object.entries(sort ?? {});
      const rows = found(filter).sort((a, b) => {
        for (const [path, direction] of keys) {
          const [x, y] = [plain(get(a, path)), plain(get(b, path))];
          if (x !== y) return (x > y ? 1 : -1) * direction;
        }
        return 0;
      });
      return rows.slice(skip, limit ? skip + limit : undefined).map(clone);
    };
    const update = async (filter, change, options = {}, many = false) => {
      const rows = found(filter);
      const targets = many ? rows : rows.slice(0, 1);
      for (const doc of targets) apply(doc, change, false);
      if (targets.length || !options.upsert) return { acknowledged: true, matchedCount: targets.length, modifiedCount: targets.length, upsertedCount: 0, upsertedId: null };
      const doc = { _id: new ObjectId() };
      for (const [path, value] of Object.entries(filter)) set(doc, path, value);
      apply(doc, change, true);
      docsOf(name).push(doc);
      return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: doc._id };
    };
    const remove = async (filter, limit = Infinity) => {
      const gone = new Set(found(filter).slice(0, limit));
      data.set(name, docsOf(name).filter((doc) => !gone.has(doc)));
      return { acknowledged: true, deletedCount: gone.size };
    };
    Object.assign(collection, {
      find: (filter, options) => ({ toArray: async () => sorted(filter, options) }),
      findOne: async (filter, options) => sorted(filter, { ...options, limit: 1 })[0] ?? null,
      countDocuments: async (filter) => found(filter).length,
      distinct: async (path, filter) => [...new Map(found(filter).map((doc) => [plain(get(doc, path)), get(doc, path)])).values()],
      insertOne: async (doc) => {
        docsOf(name).push(clone(doc));
        return { acknowledged: true, insertedId: doc._id };
      },
      insertMany: async (docs) => {
        docsOf(name).push(...docs.map(clone));
        return { acknowledged: true, insertedCount: docs.length, insertedIds: Object.fromEntries(docs.map((doc, i) => [i, doc._id])) };
      },
      updateOne: (filter, change, options) => update(filter, change, options),
      updateMany: (filter, change, options) => update(filter, change, options, true),
      findOneAndUpdate: async (filter, change) => {
        const [doc] = found(filter);
        if (doc) apply(doc, change, false);
        return doc ? clone(doc) : null;
      },
      findOneAndDelete: async (filter) => {
        const [doc] = sorted(filter, { limit: 1 });
        if (doc) await remove(filter, 1);
        return doc ?? null;
      },
      deleteOne: (filter) => remove(filter, 1),
      deleteMany: (filter) => remove(filter),
    });
  }
  return { docs: (model) => docsOf(model.collection.collectionName), clear: () => data.clear() };
}
