/**
 * A small MongoDB for tests, kept in memory: the real models, services and routes run without a database server.
 * It knows the driver calls and operators that PrepMate uses (unique and partial unique indexes included) and
 * refuses the others, so a test never passes because something was silently ignored.
 */
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Types;
const isId = (value) => value instanceof ObjectId || value?._bsontype === 'ObjectId';
const isObject = (value) => Boolean(value) && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const unsupported = (what) => new Error(`memoryDb: ${what} is not supported`);

/** A copy as the driver would store it: no undefined, plain objects instead of maps and mongoose arrays. */
const clone = (value) => {
  if (Array.isArray(value)) return Array.from(value, (item) => (item === undefined ? null : clone(item)));
  if (value instanceof Date) return new Date(value);
  if (value instanceof Map) return clone(Object.fromEntries(value));
  if (isId(value) || !value || typeof value !== 'object') return value;
  if (isObject(value)) return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, clone(item)]));
  if (typeof value.toObject === 'function') return clone(value.toObject());
  if (typeof value.toBSON === 'function') return clone(value.toBSON());
  return value; // Buffer, Binary, RegExp
};

/** Comparable form of a value; two values are the same when these are. */
const plain = (value) => {
  if (value === undefined || value === null) return null;
  if (isId(value)) return String(value);
  if (value instanceof Date) return value.getTime();
  return value;
};
const text = (value) => JSON.stringify(value, (_, item) => (isId(item) ? String(item) : item)) ?? 'null';
const equal = (a, b) => {
  const [x, y] = [plain(a), plain(b)];
  return x === y || (typeof x === 'object' && typeof y === 'object' && text(x) === text(y));
};
const RANK = { number: 1, string: 2, object: 3, boolean: 4 };
const rank = (value) => (value === null ? 0 : value instanceof Date ? 5 : RANK[typeof value] ?? 6);
const compare = (a, b) => {
  const [x, y] = [plain(a), plain(b)];
  if (rank(x) !== rank(y)) return rank(x) - rank(y);
  return x < y ? -1 : x > y ? 1 : 0;
};

/** All values a path can mean: `members.user` of a list of members is each of their users. */
const valuesAt = (doc, path) => {
  const walk = (value, keys) => {
    if (!keys.length) return Array.isArray(value) ? [value, ...value] : [value];
    if (value === undefined || value === null) return [undefined];
    if (Array.isArray(value) && !/^\d+$/.test(keys[0])) return value.flatMap((item) => (item && typeof item === 'object' ? walk(item, keys) : []));
    return walk(value[keys[0]], keys.slice(1));
  };
  return walk(doc, path.split('.'));
};
const valueAt = (doc, path) => path.split('.').reduce((value, key) => value?.[key], doc);

const setAt = (doc, path, value) => {
  const keys = path.split('.');
  const last = keys.pop();
  let target = doc;
  for (const key of keys) target = target[key] ??= {};
  target[last] = clone(value);
};
const unsetAt = (doc, path) => {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((value, key) => value?.[key], doc);
  if (Array.isArray(target)) target[last] = null;
  else if (target) delete target[last];
};

const ordered = (check) => (values, wanted) => values.some((value) => rank(plain(value)) === rank(plain(wanted)) && plain(value) !== null && check(compare(value, wanted)));
const hit = (values, wanted) => (wanted instanceof RegExp ? values.some((value) => typeof value === 'string' && new RegExp(wanted.source, wanted.flags.replace('g', '')).test(value)) : values.some((value) => equal(value, wanted)));
const TESTS = {
  $eq: hit,
  $ne: (values, wanted) => !hit(values, wanted),
  $in: (values, list) => list.some((wanted) => hit(values, wanted)),
  $nin: (values, list) => !list.some((wanted) => hit(values, wanted)),
  $gt: ordered((order) => order > 0),
  $gte: ordered((order) => order >= 0),
  $lt: ordered((order) => order < 0),
  $lte: ordered((order) => order <= 0),
  $exists: (values, wanted) => values.some((value) => value !== undefined) === Boolean(wanted),
  $size: (values, size) => values.some((value) => Array.isArray(value) && value.length === size),
  $elemMatch: (values, filter) => values.some((value) => isObject(value) && matches(value, filter)),
};

const operatorsOf = (wanted) => (isObject(wanted) ? Object.keys(wanted).filter((key) => key.startsWith('$')) : []);

function matches(doc, filter) {
  return Object.entries(filter ?? {}).every(([path, wanted]) => {
    if (path === '$and') return wanted.every((part) => matches(doc, part));
    if (path === '$or') return wanted.some((part) => matches(doc, part));
    if (path === '$nor') return !wanted.some((part) => matches(doc, part));
    if (path.startsWith('$')) throw unsupported(path);
    const values = valuesAt(doc, path);
    const operators = operatorsOf(wanted);
    if (!operators.length) return hit(values, wanted);
    return operators.every((key) => {
      if (key === '$options') return true;
      if (key === '$regex') return hit(values, new RegExp(wanted.$regex, wanted.$options ?? wanted.$regex.flags ?? ''));
      if (key === '$not') return !(wanted.$not instanceof RegExp ? hit(values, wanted.$not) : matches(doc, { [path]: wanted.$not }));
      if (!TESTS[key]) throw unsupported(key);
      return TESTS[key](values, wanted[key]);
    });
  });
}

const listAt = (doc, path) => {
  if (!Array.isArray(valueAt(doc, path))) setAt(doc, path, []);
  return valueAt(doc, path);
};
const UPDATES = {
  $set: (doc, path, value) => setAt(doc, path, value),
  $unset: (doc, path) => unsetAt(doc, path),
  $inc: (doc, path, by) => setAt(doc, path, (valueAt(doc, path) ?? 0) + by),
  $max: (doc, path, value) => (valueAt(doc, path) === undefined || compare(value, valueAt(doc, path)) > 0) && setAt(doc, path, value),
  $min: (doc, path, value) => (valueAt(doc, path) === undefined || compare(value, valueAt(doc, path)) < 0) && setAt(doc, path, value),
  $push: (doc, path, value) => {
    const { $each = [value], $slice, ...rest } = operatorsOf(value).length ? value : {};
    if (Object.keys(rest).length) throw unsupported(Object.keys(rest).join());
    const list = listAt(doc, path);
    list.push(...$each.map(clone));
    if ($slice !== undefined) setAt(doc, path, $slice < 0 ? list.slice($slice) : list.slice(0, $slice));
  },
  $addToSet: (doc, path, value) => {
    const list = listAt(doc, path);
    for (const item of value?.$each ?? [value]) if (!list.some((present) => equal(present, item))) list.push(clone(item));
  },
  $pull: (doc, path, wanted) => {
    const list = valueAt(doc, path);
    if (!Array.isArray(list)) return;
    const gone = (item) => (operatorsOf(wanted).length ? matches({ item }, { item: wanted }) : isObject(wanted) ? matches(item, wanted) : equal(item, wanted));
    setAt(doc, path, list.filter((item) => !gone(item)));
  },
};
const apply = (doc, change, inserted) => {
  if (Array.isArray(change)) throw unsupported('an update pipeline');
  for (const [operator, fields] of Object.entries(change)) {
    if (operator === '$setOnInsert') {
      if (inserted) for (const [path, value] of Object.entries(fields)) setAt(doc, path, value);
      continue;
    }
    if (!UPDATES[operator]) throw unsupported(operator);
    for (const [path, value] of Object.entries(fields)) UPDATES[operator](doc, path, value);
  }
};

const project = (doc, projection) => {
  const fields = Object.entries(projection ?? {});
  if (!fields.length) return clone(doc);
  if (fields.some(([, on]) => isObject(on))) throw unsupported('an expression in a projection');
  const chosen = fields.filter(([path, on]) => on && path !== '_id');
  if (!chosen.length && !fields.some(([path, on]) => path === '_id' && on)) {
    const copy = clone(doc);
    const drop = (value, keys) => {
      if (Array.isArray(value)) value.forEach((item) => drop(item, keys));
      else if (value && typeof value === 'object') {
        if (keys.length === 1) delete value[keys[0]];
        else drop(value[keys[0]], keys.slice(1));
      }
    };
    for (const [path] of fields) drop(copy, path.split('.'));
    return copy;
  }
  const pick = (value, paths) => {
    if (Array.isArray(value)) return value.filter((item) => item && typeof item === 'object').map((item) => pick(item, paths));
    if (!isObject(value)) return undefined;
    const out = {};
    for (const key of Object.keys(value)) {
      const below = paths.filter((path) => path[0] === key);
      if (below.some((path) => path.length === 1)) out[key] = clone(value[key]);
      else if (below.length) {
        const part = pick(value[key], below.map((path) => path.slice(1)));
        if (part !== undefined) out[key] = part;
      }
    }
    return out;
  };
  const paths = chosen.map(([path]) => path.split('.'));
  if (!fields.some(([path, on]) => path === '_id' && !on)) paths.push(['_id']);
  return pick(doc, paths);
};

const sortRows = (rows, sort) => {
  const keys = sort instanceof Map ? [...sort] : Object.entries(sort ?? {});
  if (!keys.length) return rows;
  return [...rows].sort((a, b) => {
    for (const [path, direction] of keys) {
      const order = compare(valueAt(a, path), valueAt(b, path));
      if (order) return order * (direction === 'desc' || direction < 0 ? -1 : 1);
    }
    return 0;
  });
};

const STAGES = {
  $match: (rows, filter) => rows.filter((row) => matches(row, filter)),
  $sort: sortRows,
  $limit: (rows, count) => rows.slice(0, count),
  $group: (rows, { _id, ...sums }) => {
    if (typeof _id !== 'string') throw unsupported('this $group key');
    const groups = Map.groupBy(rows, (row) => plain(valueAt(row, _id.slice(1))));
    return [...groups.values()].map((group) => ({
      _id: valueAt(group[0], _id.slice(1)) ?? null,
      ...Object.fromEntries(
        Object.entries(sums).map(([name, sum]) => {
          if (typeof sum.$sum === 'number') return [name, group.length * sum.$sum];
          if (typeof sum.$sum === 'string') return [name, group.reduce((total, row) => total + (Number(valueAt(row, sum.$sum.slice(1))) || 0), 0)];
          throw unsupported(`$group with ${Object.keys(sum)}`);
        }),
      ),
    }));
  },
};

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
        const message = `E11000 duplicate key error collection: ${name} index: ${keys.join('_')} dup key: ${text(keyValue)}`;
        throw new mongoose.mongo.MongoServerError({ message, errmsg: message, code: 11000, keyPattern: Object.fromEntries(keys.map((key) => [key, 1])), keyValue });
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
    const upsert = (filter, update) => {
      const doc = {};
      for (const [path, value] of Object.entries(filter)) {
        if (path.startsWith('$')) continue;
        const operators = operatorsOf(value);
        if (!operators.length) setAt(doc, path, value);
        else if (operators.includes('$eq')) setAt(doc, path, value.$eq);
      }
      apply(doc, update, true);
      return insert(doc);
    };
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
      distinct: async (path, filter) => {
        const values = found(filter).flatMap((doc) => valuesAt(doc, path)).filter((value) => value !== undefined && !Array.isArray(value));
        return [...new Map(values.map((value) => [plain(value), clone(value)])).values()];
      },
      aggregate: (pipeline) => ({
        toArray: async () =>
          pipeline.reduce((rows, stage) => {
            const [[operator, value]] = Object.entries(stage);
            if (!STAGES[operator]) throw unsupported(operator);
            return STAGES[operator](rows, value);
          }, docsOf(name).map(clone)),
      }),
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
