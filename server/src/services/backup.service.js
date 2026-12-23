/**
 * Automatic backups of all data (materials' texts, notes, cards, plans, accounts …) in a folder outside the
 * app, so they survive a broken update or a lost database: one compressed file a day, the last 14 are kept.
 * The pictures of slides are copied next to them. Restoring replaces the data by that of one backup.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ACTIVE_ENHANCEMENT_STATUSES, DeletedAccount } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { clearAccessRevocations, syncAdminRoles } from './access.service.js';
import { deleteAccount } from './account.service.js';
import { hasPendingOcr } from './ocr.service.js';

const { EJSON } = mongoose.mongo.BSON;
const NAME_RE = /^prepmate-\d{4}-\d{2}-\d{2}_\d{6}\.json\.gz$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 30 * 60 * 1000;
const KEEP = 14;
const FORMAT = 1;
/** Emails hold one-time links, browsers for notifications come and go; the audit log has to stay as it is when older data comes back. */
const LEFT_OUT = new Set(['mailoutboxes', 'adminauditlogs', 'pushsubscriptions']);
const ACTIVE_JOBS = ['queued', 'running'];

let working = null; // one backup or restore at a time
let checking = null;
let stopped = false;
let timer = null;

const exclusive = async (task) => {
  while (working) await working.catch(() => {});
  working = task();
  try {
    return await working;
  } finally {
    working = null;
  }
};

const pad = (value) => String(value).padStart(2, '0');
const fileName = (now) =>
  `prepmate-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.json.gz`;

const collections = () => Object.values(mongoose.models).map((model) => model.collection).filter((collection) => !LEFT_OUT.has(collection.collectionName));

/** Newest first: [{ name, size, createdAt }]. */
export async function listBackups() {
  const names = (await fs.readdir(env.BACKUP_DIR).catch(() => [])).filter((name) => NAME_RE.test(name)).sort().reverse();
  return Promise.all(
    names.map(async (name) => {
      const { size, mtime } = await fs.stat(path.join(env.BACKUP_DIR, name));
      return { name, size, createdAt: mtime };
    }),
  );
}

/** Copies the pictures that are not in the backup yet; those of materials deleted long ago go. */
async function copyPages(materialIds) {
  const target = path.join(env.BACKUP_DIR, 'pages');
  await fs.mkdir(target, { recursive: true });
  for (const id of await fs.readdir(env.PAGES_DIR).catch(() => [])) {
    if (!materialIds.has(id)) continue;
    await fs.cp(path.join(env.PAGES_DIR, id), path.join(target, id), { recursive: true, force: false });
  }
  for (const id of await fs.readdir(target)) {
    if (materialIds.has(id) || !/^[a-f\d]{24}$/.test(id)) continue;
    const { mtimeMs } = await fs.stat(path.join(target, id));
    if (Date.now() - mtimeMs > 2 * KEEP * DAY_MS) await fs.rm(path.join(target, id), { recursive: true, force: true });
  }
}

const MAX_BACKUP_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;
const OBJECT_ID_RE = /^[a-f\d]{24}$/;
const readBackup = async (name) => {
  if (!NAME_RE.test(name)) throw ApiError.notFound('Backup not found');
  const packed = await fs.readFile(path.join(env.BACKUP_DIR, name)).catch(() => {
    throw ApiError.notFound('Backup not found');
  });
  // Strict: whole numbers, fractions and dates come back as the same database types.
  const data = EJSON.parse((await promisify(gunzip)(packed, { maxOutputLength: MAX_BACKUP_UNCOMPRESSED_BYTES })).toString('utf8'), { relaxed: false });
  if (Number(data?.format) !== FORMAT || typeof data.collections !== 'object') throw new ApiError(422, 'This backup cannot be read.', 'UNPROCESSABLE');
  return data;
};

async function writeBackup(now = new Date()) {
  const data = { format: FORMAT, createdAt: now, collections: {} };
  for (const collection of collections()) data.collections[collection.collectionName] = await collection.find({}).toArray();
  await fs.mkdir(env.BACKUP_DIR, { recursive: true });
  let candidate = new Date(now);
  let name = fileName(candidate);
  for (let i = 0; i < 60; i += 1) {
    const exists = await fs.access(path.join(env.BACKUP_DIR, name)).then(() => true, () => false);
    if (!exists) break;
    candidate = new Date(candidate.getTime() + 1000);
    name = fileName(candidate);
  }
  const file = path.join(env.BACKUP_DIR, name);
  const part = `${file}.part`;
  const packed = await promisify(gzip)(EJSON.stringify(data, { relaxed: false }));
  // A backup that cannot be read is worse than none: verify before moving into place and pruning older ones.
  try {
    await fs.writeFile(part, packed, { mode: 0o600 });
    const check = EJSON.parse((await promisify(gunzip)(await fs.readFile(part), { maxOutputLength: MAX_BACKUP_UNCOMPRESSED_BYTES })).toString('utf8'), { relaxed: false });
    if (Number(check?.format) !== FORMAT || typeof check.collections !== 'object') throw new Error('The backup format is invalid');
    for (const [key, docs] of Object.entries(data.collections)) {
      if (check.collections[key]?.length !== docs.length) throw new Error(`The backup is not complete (${key})`);
    }
    await fs.rename(part, file);
  } catch (err) {
    await fs.rm(part, { force: true }).catch(() => {});
    throw err;
  }
  await copyPages(new Set((data.collections.materials ?? []).map((material) => String(material._id))));
  for (const old of (await listBackups()).slice(KEEP)) await fs.rm(path.join(env.BACKUP_DIR, old.name), { force: true });
  logger.info('Backup written', { name, documents: Object.values(data.collections).reduce((sum, docs) => sum + docs.length, 0) });
  return (await listBackups()).find((backup) => backup.name === name);
}

export const createBackup = () => exclusive(() => writeBackup());

/**
 * Replaces all data by that of a backup. The present data is saved first, so this can be undone.
 * @returns {Promise<{ restored: string, savedAs: string }>}
 */
export const restoreBackup = (name) =>
  exclusive(async () => {
    const data = await readBackup(name);
    const { Job, AiEnhancement } = mongoose.models;
    if (hasPendingOcr()) throw ApiError.conflict('Files are still being read (OCR). Try again when finished.', 'OCR_IN_PROGRESS');
    if (await Job.exists({ status: mongoose.trusted({ $in: ACTIVE_JOBS }) })) throw ApiError.conflict('A study pack is being generated. Try again when it is finished.', 'JOB_IN_PROGRESS');
    const enhancements = AiEnhancement?.collection ? await AiEnhancement.collection.find({ status: mongoose.trusted({ $in: ACTIVE_ENHANCEMENT_STATUSES }) }).toArray() : [];
    if (enhancements.some((run) => ACTIVE_ENHANCEMENT_STATUSES.includes(run.status))) {
      throw ApiError.conflict('Local AI enhancement is running. Try again when it is finished.', 'ENHANCEMENT_IN_PROGRESS');
    }
    const saved = await writeBackup();
    for (const collection of collections()) {
      let docs = data.collections[collection.collectionName];
      if (!docs) continue; // a newer kind of data, unknown to this backup: keep it
      if (collection.collectionName === DeletedAccount.collection.collectionName) {
        // The present list stays; what only the backup knows is added (the database may be a new, empty one).
        const known = new Set((await collection.find({}).toArray()).map(({ _id }) => String(_id)));
        const missing = docs.filter(({ _id }) => !known.has(String(_id)));
        if (missing.length) await collection.insertMany(missing, { ordered: false });
        continue;
      }
      if (collection.collectionName === 'jobs') docs = docs.filter((job) => !ACTIVE_JOBS.includes(job.status));
      if (collection.collectionName === 'aienhancements') {
        docs = docs.map((run) =>
          ACTIVE_ENHANCEMENT_STATUSES.includes(run.status)
            ? { ...run, status: 'interrupted', step: '', finishedAt: new Date(), note: 'Restored from backup; press "Translate now" to continue.' }
            : run,
        );
      }
      if (collection.collectionName === 'materials') {
        docs = docs.map((m) => (m.status === 'processing' ? { ...m, status: 'failed', error: 'Text recognition was interrupted when restoring a backup.' } : m));
      }
      await collection.deleteMany({});
      if (docs.length) await collection.insertMany(docs, { ordered: false });
    }
    const pages = path.join(env.BACKUP_DIR, 'pages');
    await fs.mkdir(env.PAGES_DIR, { recursive: true });
    for (const { _id, pages: known } of data.collections.materials ?? []) {
      const id = String(_id);
      if (known && OBJECT_ID_RE.test(id)) {
        await fs.cp(path.join(pages, id), path.join(env.PAGES_DIR, id), { recursive: true, force: false }).catch(() => {});
      }
    }
    if (mongoose.connection.readyState === 1) await syncAdminRoles();
    clearAccessRevocations();
    // Who deleted the account after this backup was made stays deleted.
    const restored = new Set((data.collections.users ?? []).map((user) => String(user._id)));
    for (const { _id } of await DeletedAccount.collection.find({}).toArray()) {
      if (restored.has(String(_id))) await deleteAccount(_id);
    }
    logger.warn('Data restored from a backup', { name, savedAs: saved.name });
    return { restored: name, savedAs: saved.name };
  });

/** A backup now if the last one is older than a day; checked again while the server runs. */
export function startBackups() {
  if (!env.BACKUP_ENABLED) return;
  stopped = false;
  const check = async () => {
    if (stopped || checking) return checking;
    checking = (async () => {
      try {
        const [last] = await listBackups();
        if (!stopped && (!last || Date.now() - last.createdAt.getTime() > DAY_MS)) await createBackup();
      } catch (error) {
        logger.error('The backup could not be written', error);
      } finally {
        checking = null;
      }
    })();
    return checking;
  };
  check();
  timer = setInterval(check, CHECK_EVERY_MS);
  timer.unref();
}

/** Shutdown: lets a running backup finish. */
export const stopBackups = async () => {
  stopped = true;
  clearInterval(timer);
  timer = null;
  await checking?.catch(() => {});
  await working?.catch(() => {});
};
