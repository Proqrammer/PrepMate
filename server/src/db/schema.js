/**
 * The Postgres side of the Mongoose models: one table per collection with the whole document as JSON, and the indexes of
 * the models as indexes on fields of that JSON. The tables stand in a schema of their own, which the public
 * API of Supabase does not offer; row level security without any policy closes them a second time.
 */
import { createHash } from 'node:crypto';

const KINDS = { ObjectId: 'id', ObjectID: 'id', String: 'text', Number: 'number', Boolean: 'bool', Date: 'date' };

export const quoted = (name) => `"${name.replaceAll('"', '""')}"`;
const literal = (text) => `'${text.replaceAll("'", "''")}'`;

/** What a path always holds, or null when SQL cannot say it (lists, free content, unknown fields). */
export const kindOf = (schema, path) => {
  const parts = path.split('.');
  for (let i = 1; i < parts.length; i += 1) {
    const parent = schema.path(parts.slice(0, i).join('.'));
    if (parent && parent.instance !== 'Embedded') return null;
  }
  return KINDS[schema.path(path)?.instance] ?? null;
};

const jsonPath = (path, tag) => `{${[...path.split('.'), ...(tag ? [tag] : [])].map((part) => `"${part.replaceAll(/["\\]/g, '')}"`).join(',')}}`;

/** The value of a field as SQL; indexes and queries must use the same words. */
export const expression = (kind, path) => {
  if (path === '_id') return 'id';
  const at = (tag) => `(doc #>> ${literal(jsonPath(path, tag))})`;
  if (kind === 'id') return at('$oid');
  if (kind === 'date') return `(${at('$date')} collate "C")`;
  if (kind === 'text') return `(${at()} collate "C")`;
  if (kind === 'number') return `(${at()}::float8)`;
  return at();
};

const indexName = (table, keys) => {
  const name = `${table}_${keys.join('_').replaceAll(/\W/g, '_')}`.toLowerCase();
  return name.length <= 60 ? name : `${name.slice(0, 51)}_${createHash('sha1').update(name).digest('hex').slice(0, 8)}`;
};

/** @returns {{ statements: string[], unique: Map<string, string[]>, expiring: { table, path, seconds }[] }} */
export function describeTables(models, schemaName) {
  const statements = [];
  const unique = new Map();
  const expiring = [];
  for (const model of [...models].sort((a, b) => a.collection.collectionName.localeCompare(b.collection.collectionName))) {
    const { schema, collection } = model;
    const name = collection.collectionName;
    const table = `${quoted(schemaName)}.${quoted(name)}`;
    statements.push(
      `create table if not exists ${table} (id text collate "C" primary key, seq bigint generated always as identity, doc json not null)`,
      `alter table ${table} enable row level security`,
    );
    unique.set(`${name}_pkey`, ['_id']);
    for (const [fields, options] of schema.indexes()) {
      const keys = Object.keys(fields);
      const kinds = keys.map((key) => kindOf(schema, key));
      if (options.expireAfterSeconds !== undefined) expiring.push({ table, path: keys[0], seconds: options.expireAfterSeconds });
      if (kinds.includes(null)) {
        if (options.unique) throw new Error(`${name}: no unique index on ${keys} in Postgres`);
        continue; // a field inside a list: found by reading the table
      }
      const columns = keys.map((key, i) => `${expression(kinds[i], key)}${fields[key] === -1 ? ' desc' : ''}`);
      const only = Object.entries(options.partialFilterExpression ?? {}).map(([key, value]) => {
        if (typeof value !== 'boolean') throw new Error(`${name}: this partial index is not known in Postgres`);
        return `${expression('bool', key)} = '${value}'`;
      });
      if (options.sparse) only.push(`(${keys.map((key, i) => `${expression(kinds[i], key)} is not null`).join(' or ')})`);
      const index = indexName(name, keys);
      if (options.unique) unique.set(index, keys);
      statements.push(
        `create ${options.unique ? 'unique ' : ''}index if not exists ${quoted(index)} on ${table} (${columns.join(', ')})` +
          `${options.unique ? ' nulls not distinct' : ''}${only.length ? ` where ${only.join(' and ')}` : ''}`,
      );
    }
  }
  return { statements, unique, expiring };
}

/** Everything as one script that can run again without harm. The last line remembers which version the tables have. */
export function setupScript(statements, schemaName) {
  const version = createHash('sha256').update(statements.join('\n')).digest('hex').slice(0, 16);
  const meta = `${quoted(schemaName)}."_meta"`;
  const script = [
    `create schema if not exists ${quoted(schemaName)}`,
    `create table if not exists ${meta} (key text primary key, value text not null)`,
    `alter table ${meta} enable row level security`,
    ...statements,
    `insert into ${meta} values ('version', '${version}') on conflict (key) do update set value = excluded.value`,
  ].join(';\n');
  return { version, script: `${script};` };
}
