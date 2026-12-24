import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matches, searchText } from './searchText.js';

test('capitals and accents of the four languages do not matter', () => {
  assert.equal(searchText('İSTATİSTİK'), 'istatistik');
  assert.ok(matches('İstatistik', 'istatistik'));
  assert.ok(matches('İstatistik', 'ISTATISTIK'));
  assert.ok(matches('Işık ve ısı', 'isik'));
  assert.ok(matches('Mənim fənnim', 'menim fennim'));
  assert.ok(matches('Mənim fənnim', 'MƏNİM'));
  assert.ok(matches('Ląstelės sandara', 'lasteles'));
  assert.ok(matches('Öğrenme Psikolojisi', 'ogrenme'));
});

test('the words can stand in any order, but all must be there', () => {
  assert.ok(matches('Cognitive Psychology', 'psy cog'));
  assert.ok(!matches('Cognitive Psychology', 'cognitive science'));
  assert.ok(matches('Anything', ''));
});
