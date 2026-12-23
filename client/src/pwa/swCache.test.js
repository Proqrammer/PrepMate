import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The service worker is a classic script (built by pwa/vite-plugin-sw.js), so its CACHEABLE_API list is
// read from the source text and evaluated on its own.
const source = readFileSync(new URL('../../pwa/sw.js', import.meta.url), 'utf8');
const block = source.match(/const CACHEABLE_API = (\[[\s\S]*?\n\]);/);
assert.ok(block, 'CACHEABLE_API not found in pwa/sw.js');
const CACHEABLE_API = new Function(`return ${block[1]};`)();
const cacheable = (path) => CACHEABLE_API.some((pattern) => pattern.test(path));
const id = 'a'.repeat(24);

test('read-only pages that the offline banner promises are cached', () => {
  for (const path of [
    'subjects',
    `subjects/${id}`,
    `subjects/${id}/cover`,
    `subjects/${id}/topics`,
    `subjects/${id}/topic-notes`,
    `subjects/${id}/questions`,
    `subjects/${id}/plan`,
    `subjects/${id}/exam-questions`,
    // The flashcards tab needs both the list and the stats to render (it showed an error offline).
    `subjects/${id}/flashcards`,
    `subjects/${id}/flashcards/stats`,
    'groups',
    `groups/${id}`,
    `shared-sets/${id}`,
  ]) {
    assert.ok(cacheable(path), `${path} should be cacheable`);
  }
});

test('auth, live and personal-answer endpoints are never cached', () => {
  for (const path of [
    'auth/refresh',
    'auth/me',
    `rooms/${id}`,
    'invites/ABCD-EFGH-JKMN',
    `groups/${id}/leaderboard`,
    `groups/${id}/rooms`,
    `set-attempts/${id}`,
    `subjects/${id}/flashcards/queue`,
    `subjects/${id}/flashcards/export`,
    'admin/users',
    'search',
    `mock-exams/${id}`,
  ]) {
    assert.ok(!cacheable(path), `${path} must not be cacheable`);
  }
});
