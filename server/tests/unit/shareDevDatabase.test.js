import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, test } from 'node:test';

const server = fileURLToPath(new URL('../../', import.meta.url));
const { scripts } = JSON.parse(fs.readFileSync(path.join(server, 'package.json'), 'utf8'));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prepmate-dev-env-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));

// Prints the options of the database connection instead of connecting.
const PROBE = `
  const { default: mongoose } = await import('mongoose');
  mongoose.connect = async (uri, options) => { console.log('PROBE ' + JSON.stringify({ uri, dbName: options.dbName })); };
  const { env } = await import(process.argv[1] + 'src/config/env.js');
  const { connectDB } = await import(process.argv[1] + 'src/config/db.js');
  await connectDB();
  console.log('PROBE ' + JSON.stringify({ backups: env.BACKUP_ENABLED, backupDir: env.BACKUP_DIR }));
`;

/** Runs the probe with the env files of a script, but with a made-up .env (never the real one). */
const probe = (script, variables = {}) => {
  const files = script.match(/--env-file\S+/g).map((flag) => flag.replace(/=(.*)$/, (_all, name) => `=${path.join(name === '.env' ? root : server, name)}`));
  fs.writeFileSync(path.join(root, '.env'), 'MONGODB_URI=mongodb://127.0.0.1:1/real\n');
  const { SystemRoot, PATH, TEMP, TMP } = process.env;
  const output = execFileSync(process.execPath, [...files, '--input-type=module', '-e', PROBE, new URL('../../', import.meta.url).href], {
    cwd: server,
    encoding: 'utf8',
    env: { SystemRoot, PATH, TEMP, TMP, ...variables },
  });
  return Object.assign({}, ...output.split('\n').filter((line) => line.startsWith('PROBE ')).map((line) => JSON.parse(line.slice(6))));
};

describe('development database', () => {
  test('npm run dev uses prepmate_dev and leaves the real backups alone', () => {
    const result = probe(scripts.dev);
    assert.equal(result.uri, 'mongodb://127.0.0.1:1/real');
    assert.equal(result.dbName, 'prepmate_dev');
    assert.equal(result.backups, false);
    assert.match(result.backupDir, /uploads.dev.backups$/);
  });

  test('npm start (also behind npm run local) keeps the database of MONGODB_URI', () => {
    const result = probe(scripts.start);
    assert.equal(result.uri, 'mongodb://127.0.0.1:1/real');
    assert.equal(result.dbName, undefined);
    assert.equal(result.backups, true);
    const { scripts: main } = JSON.parse(fs.readFileSync(path.join(server, '../package.json'), 'utf8'));
    assert.match(main.local, /npm start --prefix server/);
  });

  test('tests never follow MONGODB_DB_NAME: they drop their database', () => {
    assert.equal(probe(scripts.start, { NODE_ENV: 'test', MONGODB_DB_NAME: 'prepmate' }).dbName, undefined);
  });
});
