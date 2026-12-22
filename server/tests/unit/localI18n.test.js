import './helpers/setLocalEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MESSAGES, t } from '../../src/services/local/i18n.js';
import { LANGUAGES } from '../../src/services/ai/languages.js';

test('every message exists in all 13 languages with the same placeholders', () => {
  const keys = Object.keys(MESSAGES.en);
  assert.deepEqual(Object.keys(MESSAGES).sort(), Object.keys(LANGUAGES).sort());
  const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [lang, messages] of Object.entries(MESSAGES)) {
    assert.deepEqual(Object.keys(messages).sort(), [...keys].sort(), lang);
    for (const key of keys) {
      assert.ok(messages[key].trim().length > 0, `${lang}.${key}`);
      assert.deepEqual(placeholders(messages[key]), placeholders(MESSAGES.en[key]), `${lang}.${key}`);
    }
  }
});

test('t() fills placeholders and falls back to English', () => {
  assert.equal(t('en', 'qExample', { term: 'VRIO' }), 'Give an example of “VRIO” and explain it.');
  assert.equal(t('xx', 'overview'), 'Overview');
  assert.equal(t('az-AZ', 'overview'), 'Ümumi baxış');
});
