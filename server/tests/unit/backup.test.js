import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import mongoose from 'mongoose';

// The settings are read once, when env.js is loaded.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'prepmate-backup-'));
process.env.BACKUP_DIR = path.join(root, 'backups');
process.env.PAGES_DIR = path.join(root, 'pages');
const { env } = await import('../../src/config/env.js');
const { Job, Material, User } = await import('../../src/models/index.js');
const { createBackup, listBackups, restoreBackup } = await import('../../src/services/backup.service.js');

/** No database here: every collection reads and writes a list in memory. */
const store = new Map();

const id = () => new mongoose.Types.ObjectId();

before(async () => {
  for (const model of Object.values(mongoose.models)) {
    const name = model.collection.collectionName;
    Object.assign(model.collection, {
      find: () => ({ toArray: async () => [...(store.get(name) ?? [])] }),
      deleteMany: async () => store.set(name, []),
      insertMany: async (docs) => store.set(name, [...(store.get(name) ?? []), ...docs]),
    });
  }
  Job.exists = async () => (store.get('jobs') ?? []).some((job) => job.status === 'running') || null;
});
beforeEach(async () => {
  store.clear();
  for (const dir of [env.BACKUP_DIR, env.PAGES_DIR]) {
    assert.ok(dir.startsWith(root));
    await fs.rm(dir, { recursive: true, force: true });
    await fs.mkdir(dir, { recursive: true });
  }
});
after(() => fs.rm(root, { recursive: true, force: true }));

describe('backups', () => {
  test('data comes back with its types, and the present data is saved first', async () => {
    const material = { _id: id(), owner: id(), text: 'Ölçü ə ş', createdAt: new Date('2026-12-01T10:00:00Z'), size: 3, pages: { images: [1], figures: [] } };
    store.set('materials', [material]);
    store.set('users', [{ _id: material.owner, name: 'A' }]);
    store.set('mailoutboxes', [{ _id: id(), link: 'secret' }]);
    const picture = path.join(env.PAGES_DIR, String(material._id));
    await fs.mkdir(picture);
    await fs.writeFile(path.join(picture, '1.webp'), 'x');

    const backup = await createBackup();
    store.set('materials', []);
    store.set('users', [{ _id: id(), name: 'B' }]);
    await fs.rm(picture, { recursive: true });
    // Two backups in one second would have the same name.
    await fs.rename(path.join(env.BACKUP_DIR, backup.name), path.join(env.BACKUP_DIR, 'prepmate-2026-01-01_000000.json.gz'));
    const { savedAs } = await restoreBackup('prepmate-2026-01-01_000000.json.gz');

    const [restored] = store.get(Material.collection.collectionName);
    assert.ok(restored._id.equals(material._id));
    assert.ok(restored.createdAt instanceof Date && restored.createdAt.getTime() === material.createdAt.getTime());
    assert.equal(restored.text, material.text);
    assert.equal(store.get(User.collection.collectionName)[0].name, 'A');
    assert.equal(store.get('mailoutboxes').length, 1, 'emails are neither saved nor deleted');
    assert.equal(await fs.readFile(path.join(picture, '1.webp'), 'utf8'), 'x');

    await restoreBackup(savedAs);
    assert.equal(store.get('users')[0].name, 'B', 'the restore can be undone');
  });

  test('keeps the last 14 files and leaves other files alone', async () => {
    for (let day = 10; day < 26; day += 1) await fs.writeFile(path.join(env.BACKUP_DIR, `prepmate-2026-01-${day}_120000.json.gz`), 'old');
    await fs.writeFile(path.join(env.BACKUP_DIR, 'my notes.txt'), 'mine');
    await createBackup();
    const names = (await listBackups()).map((backup) => backup.name);
    assert.equal(names.length, 14);
    assert.ok(!names.includes('prepmate-2026-01-12_120000.json.gz') && names.includes('prepmate-2026-01-13_120000.json.gz'));
    assert.equal(await fs.readFile(path.join(env.BACKUP_DIR, 'my notes.txt'), 'utf8'), 'mine');
  });

  test('refuses other file names, damaged files and a running generation, and changes nothing', async () => {
    store.set('users', [{ _id: id(), name: 'A' }]);
    await assert.rejects(restoreBackup('../../server/.env'), { statusCode: 404 });
    await fs.writeFile(path.join(env.BACKUP_DIR, 'prepmate-2026-01-01_000000.json.gz'), 'damaged');
    await assert.rejects(restoreBackup('prepmate-2026-01-01_000000.json.gz'));
    const { name } = await createBackup();
    store.set('jobs', [{ _id: id(), status: 'running' }]);
    await assert.rejects(restoreBackup(name), { statusCode: 409 });
    assert.equal(store.get('users')[0].name, 'A');
  });
});
