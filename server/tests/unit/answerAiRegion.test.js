/** The free plan of the online AI on a public address: not for visitors from the EEA, Switzerland and the UK. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(process.env, {
  ANSWER_AI: 'gemini', ANSWER_AI_PLAN: 'free', GEMINI_API_KEY: 'fake-key', CLIENT_URL: 'https://study.test', AI_PROVIDER: 'local', AI_MODE: 'local',
});
const { answerAiOn } = await import('../../src/services/answerAi/index.js');
const { rememberCountry } = await import('../../src/services/answerAi/region.js');
const { getSiteInfo } = await import('../../src/services/siteInfo.service.js');

const from = (code, read) => rememberCountry({ headers: code ? { 'x-vercel-ip-country': code } : {} }, {}, read);

test('works where the free plan is allowed, also after waiting', async () => {
  assert.equal(from('AZ', answerAiOn), true);
  assert.equal(await from('TR', async () => (await new Promise(setImmediate), answerAiOn())), true);
  assert.equal(from('AZ', () => getSiteInfo().ai.answers.freePlan), true);
});

test('is off for the EEA, Switzerland, the UK and an unknown country', () => {
  for (const code of ['LT', 'DE', 'NO', 'CH', 'GB', 'gb', '', 'x']) assert.equal(from(code, answerAiOn), false, code);
  assert.equal(answerAiOn(), false);
  assert.equal(from('LT', () => getSiteInfo().ai.answers), null);
});
