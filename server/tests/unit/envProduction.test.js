/** What the server refuses to start with. Every value here is made up; the real .env is never read. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { describe, test } from 'node:test';

const envUrl = new URL('../../src/config/env.js', import.meta.url).href;
const PROBE = `const { assertEnv } = await import(process.argv[1]); try { assertEnv(); console.log('STARTS'); } catch (err) { console.log(err.message); }`;
const start = (variables) => {
  const { SystemRoot, PATH, TEMP, TMP } = process.env;
  return execFileSync(process.execPath, ['--input-type=module', '-e', PROBE, envUrl], {
    cwd: os.tmpdir(),
    encoding: 'utf8',
    env: { SystemRoot, PATH, TEMP, TMP, ...variables },
  }).trim();
};
const GOOD = {
  NODE_ENV: 'production', JWT_ACCESS_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40), CLIENT_URL: 'https://study.test',
  OPERATOR_NAME: 'Some Operator', OPERATOR_EMAIL: 'help@study.test', DATA_LOCATION: 'Somewhere in the EU',
};

describe('settings of a public server', () => {
  test('complete settings start', () => assert.equal(start(GOOD), 'STARTS'));

  for (const [name, change, expected] of [
    ['no secrets', { JWT_ACCESS_SECRET: '', JWT_REFRESH_SECRET: '' }, /JWT_ACCESS_SECRET must be set[^]*JWT_REFRESH_SECRET must be set/],
    ['the same secret twice', { JWT_REFRESH_SECRET: GOOD.JWT_ACCESS_SECRET }, /two different values/],
    ['an address without https', { CLIENT_URL: 'http://study.test' }, /https:\/\//],
    ['an email address without https', { APP_URL: 'http://study.test' }, /https:\/\//],
    ['no operator', { OPERATOR_NAME: '', OPERATOR_EMAIL: ' ' }, /OPERATOR_NAME must be set[^]*OPERATOR_EMAIL must be set/],
    ['the example address', { OPERATOR_EMAIL: 'operator@example.com' }, /real address/],
    ['no place of the data', { DATA_LOCATION: '' }, /DATA_LOCATION must be set/],
    ['an online AI without a word about its plan', { ANSWER_AI: 'gemini', GEMINI_API_KEY: 'x' }, /ANSWER_AI_PLAN must be set/],
    ['a forgotten NODE_ENV', { NODE_ENV: '' }, /NODE_ENV=production must be set/],
  ]) {
    test(`${name} stops the start`, () => assert.match(start({ ...GOOD, ...change }), expected));
  }

  test('an online AI starts with a free plan that was chosen, and without its key it is only off', () => {
    assert.equal(start({ ...GOOD, ANSWER_AI: 'gemini', GEMINI_API_KEY: 'x', ANSWER_AI_PLAN: 'free' }), 'STARTS');
    assert.equal(start({ ...GOOD, ANSWER_AI: 'gemini' }), 'STARTS');
  });

  test('an image tried on this computer needs no https', () => assert.equal(start({ ...GOOD, CLIENT_URL: 'http://localhost:5000' }), 'STARTS'));
  test('at home nothing has to be set, also with the address of the home network', () => {
    assert.equal(start({}), 'STARTS');
    assert.equal(start({ CLIENT_URL: 'http://localhost:5173,http://192.168.1.20:5173,http://[::1]:5173' }), 'STARTS');
  });
});
