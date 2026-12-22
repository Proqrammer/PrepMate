import './helpers/setLocalEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generateLocalPack } from '../../src/services/local/index.js';

const read = (name) => fs.readFileSync(new URL(`../fixtures/local/${name}`, import.meta.url), 'utf8');
const FIXTURES = ['rbv-lecture.txt', 'motivation-theories-pdf.txt', 'design-thinking-slides.txt', 'organisational-change-essay.txt'];

test('runs in a worker thread and reports progress', async () => {
  const phases = new Set();
  const out = await generateLocalPack({
    materials: [{ id: 'a', originalName: 'rbv.txt', text: read('rbv-lecture.txt') }],
    language: 'en',
    onProgress: (phase) => phases.add(phase),
  });
  assert.equal(out.topics.length, 7);
  assert.ok(out.questionsByTopicIndex.flat().length > 20);
  assert.deepEqual(out.topics[0].sourceMaterials, ['a']);
  for (const p of ['structure', 'topics', 'notes', 'questions']) assert.ok(phases.has(p), p);
});

test('a worker that runs too long is stopped with MATERIALS_TOO_COMPLEX', async () => {
  const started = Date.now();
  await assert.rejects(
    generateLocalPack({ materials: [{ id: 'a', originalName: 'x', text: 'x' }], timeoutMs: 300, __testHang: true }),
    (err) => err.code === 'MATERIALS_TOO_COMPLEX' && err.statusCode === 422,
  );
  assert.ok(Date.now() - started < 5000);
});

test('cancellation stops the worker', async () => {
  await assert.rejects(
    generateLocalPack({ materials: [{ id: 'a', originalName: 'x', text: 'x' }], __testHang: true, timeoutMs: 20_000, shouldStop: async () => true }),
    (err) => err.code === 'NOT_FOUND',
  );
});

test('performance: a 300,000-character subject finishes in under 15 s', async () => {
  let text = '';
  for (let round = 0; text.length < 300_000; round += 1) {
    for (const f of FIXTURES) text += `\n\n${read(f).replace(/\b(\p{L}{6,})\b/gu, (w, _m, off) => (off % (round + 3) ? w : `${w}${round}`))}`;
  }
  const materials = [0, 1, 2].map((i) => ({ id: `m${i}`, originalName: `part${i}.txt`, text: text.slice(i * 100_000, (i + 1) * 100_000) }));
  const started = Date.now();
  const out = await generateLocalPack({ materials, language: 'en' });
  const ms = Date.now() - started;
  assert.ok(ms < 15_000, `${ms} ms`);
  assert.ok(out.topics.length > 0 && out.topics.length <= 15);
});
