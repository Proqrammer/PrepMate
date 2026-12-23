import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadLanguage } from '../i18n/core.js';
import { formatDuration } from './duration.js';
import { validatePassword } from './validators.js';

describe('Phase 12 UI utility regressions', () => {
  it('formatDuration localizes seconds across languages (PM-045)', async () => {
    await loadLanguage('en');
    assert.equal(formatDuration(12), '12 s');
    assert.equal(formatDuration(0), '0 s');
    assert.equal(formatDuration(65), '1 min 5 s');

    await loadLanguage('tr');
    assert.equal(formatDuration(12), '12 sn');

    await loadLanguage('az');
    assert.equal(formatDuration(12), '12 san');

    await loadLanguage('en');
  });

  it('validatePassword takes the capital letters of every alphabet, like the server (PM-046)', async () => {
    await loadLanguage('en');
    assert.equal(validatePassword('Əəəə1234'), '');
    assert.equal(validatePassword('Ğüşıöç12'), '');
    assert.equal(validatePassword('Ąčęėįšųū9'), '');
    assert.notEqual(validatePassword('ğüşıöç12'), '');
    assert.notEqual(validatePassword('12345678'), '');
    assert.notEqual(validatePassword('abcdefgh'), '');
    assert.notEqual(validatePassword('abc12'), '');
  });
});
