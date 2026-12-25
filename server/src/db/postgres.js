/**
 * Postgres (Supabase) below the Mongoose models. Models, services and queries stay as they are: this replaces the driver
 * calls of each collection. SQL narrows a query down with the indexes and does all of it where it can; whatever SQL
 * cannot say (lists, patterns) is decided by documents.js on the rows that are left. A change locks its rows first, so two
 * requests cannot overwrite each other.
 */
import fs from 'node:fs';
import tls from 'node:tls';
import mongoose from 'mongoose';
import pg from 'pg';
import { logger } from '../utils/logger.js';
import { apply, clone, distinctValues, duplicateError, isId, isObject, matches, operatorsOf, project, runPipeline, sortRows, text, unsupported, upserted } from './documents.js';
import { describeTables, expression, kindOf, quoted, setupScript } from './schema.js';

const { ObjectId } = mongoose.Types;
const { Binary } = mongoose.mongo;
const EXPIRE_EVERY_MS = 60 * 60 * 1000;
const RETRIES = 3;

// ---------------------------------------------------------------- documents as JSON

/** Postgres text cannot hold the character 0 or half of a surrogate pair. */
const cleaned = (value) => value.replaceAll('\u0000', '').toWellFormed();

const encode = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return cleaned(value);
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  if (isId(value)) return { $oid: String(value) };
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : { $date: value.toISOString() };
  if (Array.isArray(value)) return value.map(encode);
  if (Buffer.isBuffer(value)) return { $binary: value.toString('base64') };
  if (value._bsontype === 'Binary') return { $binary: Buffer.from(value.value()).toString('base64') };
  if (['Int32', 'Double', 'Long'].includes(value._bsontype)) return Number(value);
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [cleaned(key), encode(item)]));
  throw unsupported(`a value of the type ${value._bsontype ?? value.constructor?.name ?? typeof value}`);
};

const decode = (value) => {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(decode);
  const keys = Object.keys(value);
  if (keys.length === 1) {
    if (keys[0] === '$oid') return new ObjectId(value.$oid);
    if (keys[0] === '$date') return new Date(value.$date);
    if (keys[0] === '$binary') return new Binary(Buffer.from(value.$binary, 'base64'));
  }
  return Object.fromEntries(keys.map((key) => [key, decode(value[key])]));
};

const toJson = (doc) => JSON.stringify(encode(doc));

// ---------------------------------------------------------------- filters as SQL

/** A value as a parameter for a field of this kind, or undefined when the two do not fit. */
const parameter = (kind, value) => {
  if (kind === 'id') return isId(value) ? String(value) : undefined;
  if (kind === 'date') return value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : undefined;
  if (kind === 'text') return typeof value === 'string' ? cleaned(value) : undefined;
  if (kind === 'number') return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  if (kind === 'bool') return typeof value === 'boolean' ? String(value) : undefined;
  return undefined;
};
const LIST_TYPE = { number: 'float8[]' };
const ORDER = { $gt: '>', $gte: '>=', $lt: '<', $lte: '<=' };
const ANY = { sql: 'true', exact: false };

/** `sql` is true for every document that matches; with `exact` it is true for no other. */
function condition(schema, filter, params) {
  const add = (value) => `$${params.push(value)}`;
  const all = (parts) => ({ sql: parts.map((part) => part.sql).filter((sql) => sql !== 'true').join(' and ') || 'true', exact: parts.every((part) => part.exact) });

  const single = (kind, path, operator, wanted) => {
    const equality = operator === '$eq';
    if (!kind) {
      // A token or id somewhere in a list: rows whose text does not have it cannot match.
      const plain = isId(wanted) ? String(wanted) : wanted;
      return equality && typeof plain === 'string' && /^[\w.@:/+=-]+$/.test(plain) ? { sql: `strpos(doc::text, ${add(plain)}) > 0`, exact: false } : ANY;
    }
    const field = expression(kind, path);
    if (equality || operator === '$ne') {
      if (wanted === null || wanted === undefined) return { sql: `${field} is ${equality ? '' : 'not '}null`, exact: true };
      const value = parameter(kind, wanted);
      if (value === undefined) return ANY;
      return { sql: equality ? `${field} = ${add(value)}` : `${field} is distinct from ${add(value)}`, exact: true };
    }
    if (operator === '$in' || operator === '$nin') {
      const values = wanted.filter((item) => item !== null && item !== undefined).map((item) => parameter(kind, item));
      if (values.includes(undefined)) return ANY;
      const none = values.length !== wanted.length;
      const list = `${add(values)}::${LIST_TYPE[kind] ?? 'text[]'}`;
      return {
        sql: operator === '$in' ? `(${field} = any(${list})${none ? ` or ${field} is null` : ''})` : `(${field} <> all(${list})${none ? '' : ` or ${field} is null`})`,
        exact: true,
      };
    }
    if (ORDER[operator]) {
      const value = parameter(kind, wanted);
      return value === undefined || kind === 'bool' ? ANY : { sql: `${field} ${ORDER[operator]} ${add(value)}`, exact: true };
    }
    return ANY;
  };

  return all(
    Object.entries(filter ?? {}).map(([path, wanted]) => {
      if (path === '$and') return all(wanted.map((part) => condition(schema, part, params)));
      if (path === '$or') {
        const parts = wanted.map((part) => condition(schema, part, params));
        return { sql: `(${parts.map((part) => `(${part.sql})`).join(' or ') || 'false'})`, exact: parts.every((part) => part.exact) };
      }
      if (path.startsWith('$')) return ANY; // documents.js decides or refuses it
      const kind = path === '_id' ? (KIND_OF_ID.get(schema) ?? KIND_OF_ID.set(schema, kindOf(schema, '_id')).get(schema)) : kindOf(schema, path);
      const operators = operatorsOf(wanted);
      if (!operators.length) return wanted instanceof RegExp ? ANY : single(kind, path, '$eq', wanted);
      return all(operators.map((operator) => single(kind, path, operator, wanted[operator])));
    }),
  );
}
const KIND_OF_ID = new WeakMap();

/** The top-level fields that a filter or a sort looks at. */
const fieldsOf = (filter) => Object.entries(filter ?? {}).flatMap(([path, wanted]) => (['$and', '$or', '$nor'].includes(path) ? wanted.flatMap(fieldsOf) : [path.split('.')[0]]));
const sortKeys = (sort) => (sort instanceof Map ? [...sort] : Object.entries(sort ?? {}));
const isDown = (direction) => direction === 'desc' || direction < 0;

const orderBy = (schema, keys) => {
  const parts = keys.map(([path, direction]) => {
    const kind = kindOf(schema, path);
    return kind && `${expression(kind, path)} ${isDown(direction) ? 'desc nulls last' : 'asc nulls first'}`;
  });
  return parts.every(Boolean) ? [...parts, 'seq'].join(', ') : null;
};

/** The document with only the top-level fields that are needed, so that a list does not carry the texts of whole files. */
const partOfDoc = (projection, needed, params) => {
  const fields = Object.entries(projection ?? {}).filter(([path]) => path !== '_id');
  if (!fields.length) return 'doc';
  const chosen = fields.filter(([, on]) => on);
  const names = chosen.length ? [...new Set(['_id', ...needed, ...chosen.map(([path]) => path.split('.')[0])])] : fields.map(([path]) => path).filter((path) => !path.includes('.') && !needed.includes(path));
  if (!names.length) return 'doc';
  return `(select coalesce(json_object_agg(field.key, field.value), '{}') from json_each(doc) field where field.key ${chosen.length ? '= any' : '<> all'}($${params.push(names)}::text[]))`;
};

// ---------------------------------------------------------------- collections

const answer = (doc, options) => (options.includeResultMetadata ? { value: doc, ok: 1, lastErrorObject: { updatedExisting: Boolean(doc), n: doc ? 1 : 0 } } : doc);

function collectionCalls(model, { pool, schemaName, unique }) {
  const { schema, collection } = model;
  const name = collection.collectionName;
  const table = `${quoted(schemaName)}.${quoted(name)}`;

  const run = async (client, sql, params) => {
    try {
      return await client.query(sql, params);
    } catch (err) {
      if (err.code === '23505' && unique.has(err.constraint)) throw duplicateError(name, unique.get(err.constraint));
      throw err;
    }
  };
  const inTransaction = async (work) => {
    for (let attempt = 1; ; attempt += 1) {
      const client = await pool.connect();
      let broken;
      try {
        await client.query('begin');
        const result = await work(client);
        await client.query('commit');
        return result;
      } catch (err) {
        await client.query('rollback').catch((failure) => {
          broken = failure;
        });
        if (broken || attempt >= RETRIES || !['40P01', '40001'].includes(err.code)) throw err; // two changes waited for each other: again
      } finally {
        client.release(broken);
      }
    }
  };

  const select = async (filter, { sort, limit, skip = 0, projection, lock = false } = {}, client = pool) => {
    const params = [];
    const where = condition(schema, filter, params);
    const keys = sortKeys(sort);
    const order = orderBy(schema, keys);
    const inSql = where.exact && Boolean(order);
    const needed = inSql ? [] : [...fieldsOf(filter), ...keys.map(([path]) => path.split('.')[0])];
    const doc = partOfDoc(projection, needed, params);
    const count = limit ? Math.abs(limit) : 0;
    const page = inSql ? `${count ? ` limit ${Number(count)}` : ''}${skip ? ` offset ${Number(skip)}` : ''}` : '';
    const { rows } = await run(client, `select id, ${doc} as doc from ${table} where ${where.sql} order by ${order ?? 'seq'}${page}${lock ? ' for update' : ''}`, params);
    const docs = rows.map((row) => decode(row.doc));
    if (inSql) return docs;
    const found = sortRows(where.exact ? docs : docs.filter((item) => matches(item, filter)), sort);
    return found.slice(skip, count ? skip + count : undefined);
  };
  const query = async (filter, options = {}) => (await select(filter, options)).map((doc) => project(doc, options.projection));

  const prepare = (doc) => {
    const stored = clone(doc);
    stored._id ??= new ObjectId();
    return stored;
  };
  const insert = async (docs, client = pool) => {
    await run(client, `insert into ${table} (id, doc) select * from unnest($1::text[], $2::json[])`, [docs.map((doc) => String(doc._id)), docs.map(toJson)]);
    return docs;
  };
  const change = async (client, doc, changes) => {
    const next = clone(doc);
    apply(next, changes, false);
    const changed = text(next) !== text(doc);
    if (changed) await run(client, `update ${table} set doc = $2 where id = $1`, [String(doc._id), toJson(next)]);
    return { next, changed };
  };

  /** Two upserts at the same moment: the second finds the document of the first. */
  const upserting = async (options, work) => {
    try {
      return await work();
    } catch (err) {
      if (!options.upsert || err.code !== 11000) throw err;
      return work();
    }
  };
  const update = async (client, filter, changes, options, many) => {
    const docs = await select(filter, { limit: many ? undefined : 1, lock: true }, client);
    let modifiedCount = 0;
    for (const doc of docs) if ((await change(client, doc, changes)).changed) modifiedCount += 1;
    const made = !docs.length && options.upsert ? prepare(upserted(filter, changes)) : null;
    if (made) await insert([made], client);
    return { acknowledged: true, matchedCount: docs.length, modifiedCount, upsertedCount: made ? 1 : 0, upsertedId: made?._id ?? null };
  };
  const remove = async (client, filter, one) => {
    const params = [];
    const where = condition(schema, filter, params);
    if (where.exact && !one) return { acknowledged: true, deletedCount: (await run(client, `delete from ${table} where ${where.sql}`, params)).rowCount };
    const docs = await select(filter, { limit: one ? 1 : undefined, projection: { _id: 1 } }, client);
    const { rowCount } = await run(client, `delete from ${table} where id = any($1::text[])`, [docs.map((doc) => String(doc._id))]);
    return { acknowledged: true, deletedCount: rowCount };
  };
  const only = (filter, options = {}) => {
    for (const key of ['arrayFilters', 'session', 'collation', 'hint']) if (options[key]) throw unsupported(key);
    return options;
  };

  return {
    find: (filter, options) => ({ toArray: () => query(filter, only(filter, options)) }),
    findOne: async (filter, options) => (await query(filter, { ...only(filter, options), limit: 1 }))[0] ?? null,
    countDocuments: async (filter, { limit, skip = 0 } = {}) => {
      const params = [];
      const where = condition(schema, filter, params);
      const total = where.exact
        ? Number((await run(pool, `select count(*) as total from ${table} where ${where.sql}`, params)).rows[0].total)
        : (await select(filter, { projection: { _id: 1 } })).length;
      const left = Math.max(0, total - skip);
      return limit ? Math.min(limit, left) : left;
    },
    estimatedDocumentCount: async () => Number((await run(pool, `select count(*) as total from ${table}`)).rows[0].total),
    distinct: async (path, filter) => distinctValues(await select(filter, { projection: { [path]: 1 } }), path),
    aggregate: (pipeline) => ({
      toArray: async () => {
        const [first, ...rest] = pipeline;
        const stages = first?.$match ? rest : pipeline;
        const paths = [...JSON.stringify(stages).matchAll(/"\$([a-zA-Z_][\w.]*)"(?!:)/g)].map((found) => found[1]);
        const small = stages[0]?.$group && paths.length ? Object.fromEntries(paths.map((path) => [path, 1])) : undefined;
        return runPipeline(await select(first?.$match ?? {}, { projection: small }), stages);
      },
    }),
    insertOne: async (doc) => ({ acknowledged: true, insertedId: (await insert([prepare(doc)]))[0]._id }),
    insertMany: async (docs, { ordered = true } = {}) => {
      const stored = docs.map(prepare);
      const result = { acknowledged: true, insertedCount: stored.length, insertedIds: Object.fromEntries(stored.map((doc, i) => [i, doc._id])) };
      if (!stored.length) return result;
      try {
        await insert(stored);
        return result;
      } catch (err) {
        if (err.code !== 11000) throw err;
      }
      // One of them is there already: one by one, so that the others are stored (all of them, or those before it).
      let failure = null;
      for (const doc of stored) {
        try {
          await insert([doc]);
        } catch (err) {
          failure ??= err;
          if (ordered || err.code !== 11000) break;
        }
      }
      if (failure) throw failure;
      return result;
    },
    updateOne: (filter, changes, options = {}) => upserting(only(filter, options), () => inTransaction((client) => update(client, filter, changes, options, false))),
    updateMany: (filter, changes, options = {}) => upserting(only(filter, options), () => inTransaction((client) => update(client, filter, changes, options, true))),
    replaceOne: async () => {
      throw unsupported('replaceOne');
    },
    // All or nothing: more careful than MongoDB, which keeps what was written before a failure.
    bulkWrite: (operations) =>
      inTransaction(async (client) => {
        const total = { ok: 1, insertedCount: 0, matchedCount: 0, modifiedCount: 0, deletedCount: 0, upsertedCount: 0, insertedIds: {}, upsertedIds: {} };
        for (const [i, operation] of operations.entries()) {
          const [[kind, value]] = Object.entries(operation);
          if (kind === 'insertOne') {
            total.insertedIds[i] = (await insert([prepare(value.document)], client))[0]._id;
            total.insertedCount += 1;
          } else if (kind === 'updateOne' || kind === 'updateMany') {
            const result = await update(client, value.filter, value.update, only(value.filter, value), kind === 'updateMany');
            for (const key of ['matchedCount', 'modifiedCount', 'upsertedCount']) total[key] += result[key];
            if (result.upsertedId) total.upsertedIds[i] = result.upsertedId;
          } else if (kind === 'deleteOne' || kind === 'deleteMany') {
            total.deletedCount += (await remove(client, value.filter, kind === 'deleteOne')).deletedCount;
          } else throw unsupported(kind);
        }
        return total;
      }),
    findOneAndUpdate: (filter, changes, options = {}) =>
      upserting(only(filter, options), () =>
        inTransaction(async (client) => {
          const after = options.returnDocument === 'after' || options.returnOriginal === false;
          const [doc] = await select(filter, { sort: options.sort, limit: 1, lock: true }, client);
          if (doc) return answer(project(after ? (await change(client, doc, changes)).next : (await change(client, doc, changes), doc), options.projection), options);
          if (!options.upsert) return answer(null, options);
          const [made] = await insert([prepare(upserted(filter, changes))], client);
          return answer(after ? project(made, options.projection) : null, options);
        }),
      ),
    findOneAndDelete: (filter, options = {}) =>
      inTransaction(async (client) => {
        const [doc] = await select(filter, { sort: only(filter, options).sort, limit: 1, lock: true }, client);
        if (doc) await run(client, `delete from ${table} where id = $1`, [String(doc._id)]);
        return answer(doc ? project(doc, options.projection) : null, options);
      }),
    deleteOne: (filter) => inTransaction((client) => remove(client, filter, true)),
    deleteMany: (filter) => inTransaction((client) => remove(client, filter, false)),
    indexes: async () => [{ name: '_id_', key: { _id: 1 } }, ...schema.indexes().map(([key, options]) => ({ name: options.name ?? Object.entries(key).flat().join('_'), key, unique: options.unique }))],
    createIndex: async () => 'postgres',
    createIndexes: async () => [],
  };
}

// ---------------------------------------------------------------- connection

const LOCAL_HOST = /^(localhost|127(\.\d+){3}|\[?::1\]?)$/;

/** Settings of the connection. Everything outside this computer is encrypted and the certificate is checked. */
export const poolSettings = ({ url, password }) => {
  const { hostname, port, username, password: inUrl, pathname } = new URL(url);
  const secret = password || decodeURIComponent(inUrl);
  return {
    host: hostname.replace(/^\[|\]$/g, ''),
    port: Number(port) || 5432,
    user: decodeURIComponent(username),
    ...(secret ? { password: secret } : {}),
    database: decodeURIComponent(pathname.slice(1)) || 'postgres',
    ssl: LOCAL_HOST.test(hostname) ? false : { ca: [...tls.rootCertificates, fs.readFileSync(new URL('./supabase-ca.crt', import.meta.url), 'utf8')] },
    max: 5,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
  };
};

const prepareTables = async (pool, schemaName, statements) => {
  const { version, script } = setupScript(statements, schemaName);
  const present = await pool.query(`select value from ${quoted(schemaName)}."_meta" where key = 'version'`).catch((err) => {
    if (['42P01', '3F000'].includes(err.code)) return { rows: [] };
    throw err;
  });
  if (present.rows[0]?.value === version) return;
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('select pg_advisory_xact_lock(hashtext($1))', [`prepmate:${schemaName}`]); // two servers starting together
    await client.query(script);
    await client.query('commit');
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  logger.info(`Postgres: tables ready in the schema "${schemaName}"`);
};

/** Opens the database and puts it below all models. Import all models first. */
export async function connectPostgres({ url, password, schema: schemaName }) {
  const models = Object.values(mongoose.models);
  const pool = new pg.Pool(poolSettings({ url, password }));
  pool.on('error', (err) => logger.error('Postgres connection error', err));
  const { statements, unique, expiring } = describeTables(models, schemaName);
  try {
    await prepareTables(pool, schemaName, statements);
  } catch (err) {
    await pool.end();
    throw err;
  }
  for (const model of models) Object.assign(model.collection, collectionCalls(model, { pool, schemaName, unique }));

  const expire = async () => {
    for (const { table, path, seconds } of expiring) {
      await pool.query(`delete from ${table} where ${expression('date', path)} < $1`, [new Date(Date.now() - seconds * 1000).toISOString()]);
    }
  };
  const expireQuietly = () => expire().catch((err) => logger.warn('Postgres: old rows were not removed', { error: err.message }));
  await expireQuietly();
  const timer = setInterval(expireQuietly, EXPIRE_EVERY_MS);
  timer.unref();

  const { connection } = mongoose;
  let open = true;
  Object.defineProperty(connection, 'readyState', { configurable: true, get: () => (open ? 1 : 0) });
  connection.dropDatabase = async () => {
    if (!schemaName.startsWith('test_')) throw new Error('Only the database of a test can be emptied');
    await pool.query(`truncate ${models.map((model) => `${quoted(schemaName)}.${quoted(model.collection.collectionName)}`).join(', ')}`);
  };
  connection.db = {
    listCollections: () => ({ toArray: async () => models.map((model) => ({ name: model.collection.collectionName })) }),
    collection: (name) => models.find((model) => model.collection.collectionName === name).collection,
  };
  return {
    close: async () => {
      if (!open) return;
      open = false;
      clearInterval(timer);
      await pool.end();
    },
  };
}
