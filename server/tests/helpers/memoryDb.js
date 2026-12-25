/**
 * A small MongoDB for tests, kept in memory: the real models, services and routes run without a database server.
 * It knows the driver calls and operators that PrepMate uses (unique and partial unique indexes included) and
 * refuses the others (src/db/documents.js), so a test never passes because something was silently ignored.
 */
import mongoose from 'mongoose';
import { apply, clone, distinctValues, duplicateError, equal, matches, project, runPipeline, sortRows, text, unsupported, upserted, valueAt } from '../../src/db/documents.js';

const { ObjectId } = mongoose.Types;

/** Replaces the collections of all loaded models; returns { docs(Model), clear(), collections() }. */
export function useMemoryStore() {
  const data = new Map();
  const docsOf = (name) => data.get(name) ?? data.set(name, []).get(name);

  for (const model of Object.values(mongoose.models)) {
    const { collection } = model;
    const name = collection.collectionName;
    const unique = model.schema
      .indexes()
      .filter(([, options]) => options.unique)
      .map(([fields, options]) => ({ keys: Object.keys(fields), only: options.partialFilterExpression, sparse: options.sparse }));

    const assertUnique = (doc) => {
      const others = docsOf(name).filter((other) => other !== doc);
      for (const { keys, only, sparse } of [{ keys: ['_id'] }, ...unique]) {
        if (only && !matches(doc, only)) continue;
        if (sparse && keys.every((key) => valueAt(doc, key) === undefined)) continue;
        if (!others.some((other) => (!only || matches(other, only)) && keys.every((key) => equal(valueAt(other, key), valueAt(doc, key))))) continue;
        const keyValue = Object.fromEntries(keys.map((key) => [key, valueAt(doc, key) ?? null]));
        throw duplicateError(name, keys, keyValue);
      }
    };
    const insert = (doc) => {
      const stored = clone(doc);
      if (!stored._id) stored._id = new ObjectId();
      assertUnique(stored);
      docsOf(name).push(stored);
      return stored;
    };
    const change = (doc, update) => {
      const next = clone(doc);
      apply(next, update, false);
      const before = text(doc);
      const present = { ...doc };
      const replace = (values) => {
        for (const key of Object.keys(doc)) delete doc[key];
        Object.assign(doc, values);
      };
      replace(next);
      try {
        assertUnique(doc);
      } catch (error) {
        replace(present);
        throw error;
      }
      return text(doc) !== before;
    };
    const found = (filter) => docsOf(name).filter((doc) => matches(doc, filter));
    const upsert = (filter, update) => insert(upserted(filter, update));
    const update = (filter, changes, options = {}, many = false) => {
      const rows = found(filter);
      const targets = many ? rows : rows.slice(0, 1);
      const modifiedCount = targets.filter((doc) => change(doc, changes)).length;
      const made = !targets.length && options.upsert ? upsert(filter, changes) : null;
      return { acknowledged: true, matchedCount: targets.length, modifiedCount, upsertedCount: made ? 1 : 0, upsertedId: made?._id ?? null };
    };
    const remove = (filter, limit = Infinity) => {
      const gone = new Set(found(filter).slice(0, limit));
      data.set(name, docsOf(name).filter((doc) => !gone.has(doc)));
      return { acknowledged: true, deletedCount: gone.size };
    };
    const query = (filter, { sort, limit, skip = 0, projection } = {}) =>
      sortRows(found(filter), sort).slice(skip, limit ? skip + Math.abs(limit) : undefined).map((doc) => project(doc, projection));
    const answer = (doc, options) => (options?.includeResultMetadata ? { value: doc, ok: 1, lastErrorObject: { updatedExisting: Boolean(doc), n: doc ? 1 : 0 } } : doc);

    Object.assign(collection, {
      find: (filter, options) => ({ toArray: async () => query(filter, options) }),
      findOne: async (filter, options) => query(filter, { ...options, limit: 1 })[0] ?? null,
      countDocuments: async (filter, { limit, skip = 0 } = {}) => found(filter).slice(skip, limit ? skip + limit : undefined).length,
      estimatedDocumentCount: async () => docsOf(name).length,
      distinct: async (path, filter) => distinctValues(found(filter), path),
      aggregate: (pipeline) => ({ toArray: async () => runPipeline(docsOf(name).map(clone), pipeline) }),
      insertOne: async (doc) => ({ acknowledged: true, insertedId: insert(doc)._id }),
      insertMany: async (docs, { ordered: stop = true } = {}) => {
        const insertedIds = {};
        let failure = null;
        for (const [i, doc] of docs.entries()) {
          try {
            insertedIds[i] = insert(doc)._id;
          } catch (error) {
            failure ??= error;
            if (stop) break;
          }
        }
        if (failure) throw failure;
        return { acknowledged: true, insertedCount: docs.length, insertedIds };
      },
      updateOne: async (filter, changes, options) => update(filter, changes, options),
      updateMany: async (filter, changes, options) => update(filter, changes, options, true),
      replaceOne: async () => {
        throw unsupported('replaceOne');
      },
      bulkWrite: async (operations) => {
        const total = { ok: 1, insertedCount: 0, matchedCount: 0, modifiedCount: 0, deletedCount: 0, upsertedCount: 0, insertedIds: {}, upsertedIds: {} };
        for (const [i, operation] of operations.entries()) {
          const [[kind, value]] = Object.entries(operation);
          if (kind === 'insertOne') {
            total.insertedIds[i] = insert(value.document)._id;
            total.insertedCount += 1;
          } else if (kind === 'updateOne' || kind === 'updateMany') {
            const result = update(value.filter, value.update, value, kind === 'updateMany');
            for (const key of ['matchedCount', 'modifiedCount', 'upsertedCount']) total[key] += result[key];
            if (result.upsertedId) total.upsertedIds[i] = result.upsertedId;
          } else if (kind === 'deleteOne' || kind === 'deleteMany') {
            total.deletedCount += remove(value.filter, kind === 'deleteOne' ? 1 : Infinity).deletedCount;
          } else throw unsupported(kind);
        }
        return total;
      },
      findOneAndUpdate: async (filter, changes, options = {}) => {
        const [doc] = sortRows(found(filter), options.sort);
        const after = options.returnDocument === 'after' || options.returnOriginal === false;
        if (!doc) return answer(options.upsert ? ((made) => (after ? project(made, options.projection) : null))(upsert(filter, changes)) : null, options);
        const before = project(doc, options.projection);
        change(doc, changes);
        return answer(after ? project(doc, options.projection) : before, options);
      },
      findOneAndDelete: async (filter, options = {}) => {
        const [doc] = sortRows(found(filter), options.sort);
        if (doc) remove({ _id: doc._id });
        return answer(doc ? project(doc, options.projection) : null, options);
      },
      deleteOne: async (filter) => remove(filter, 1),
      deleteMany: async (filter) => remove(filter),
      indexes: async () => [{ name: '_id_', key: { _id: 1 } }, ...model.schema.indexes().map(([key, options]) => ({ name: options.name ?? Object.entries(key).flat().join('_'), key, unique: options.unique }))],
      createIndex: async () => 'memory',
      createIndexes: async () => [],
    });
  }
  return { docs: (model) => docsOf(model.collection.collectionName), clear: () => data.clear(), collections: data };
}

/** Lets `mongoose.connect()` open a database in memory. Import all models first. */
export function useMemoryDatabase() {
  const store = useMemoryStore();
  const { connection } = mongoose;
  let open = false;
  Object.defineProperty(connection, 'readyState', { configurable: true, get: () => (open ? 1 : 0) });
  mongoose.connect = async () => {
    open = true;
    return mongoose;
  };
  mongoose.disconnect = async () => {
    open = false;
  };
  connection.dropDatabase = async () => store.clear();
  connection.db = {
    listCollections: () => ({ toArray: async () => [...store.collections.keys()].map((name) => ({ name })) }),
    collection: (name) => ({ find: () => ({ toArray: async () => (store.collections.get(name) ?? []).map(clone) }) }),
  };
  return store;
}
