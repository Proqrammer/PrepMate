import './helpers/setEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCorpus, chunkText, hardSplit } from '../../src/services/ai/chunker.js';

const para = (n, word = 'lorem') => Array.from({ length: n }, (_, i) => `${word}${i}`).join(' ') + '.';

test('buildCorpus adds material headers and skips empty materials', () => {
  const corpus = buildCorpus([
    { id: 'a', originalName: 'Lecture 1.pdf', text: 'Hello\r\n\r\n\r\n\r\nWorld' },
    { id: 'b', originalName: 'Empty.docx', text: '   ' },
  ]);
  assert.equal(corpus.sections.length, 1);
  assert.match(corpus.text, /^=== Material: Lecture 1\.pdf ===\n\nHello\n\nWorld$/);
});

test('chunks respect the size limit and track material ids', () => {
  const corpus = buildCorpus([
    { id: 'm1', originalName: 'A.pdf', text: [para(60), para(60, 'alpha'), para(60, 'beta')].join('\n\n') },
    { id: 'm2', originalName: 'B.pptx', text: [para(40, 'gamma'), para(40, 'delta')].join('\n\n') },
  ]);
  const chunks = chunkText(corpus, 1000);
  assert.ok(chunks.length >= 3);
  for (const c of chunks) {
    assert.ok(c.text.length <= 1000, `chunk ${c.index} is ${c.text.length} chars`);
    assert.ok(c.materialIds.length >= 1);
    assert.match(c.text, /^=== Material: /);
  }
  assert.deepEqual(chunks[0].materialIds, ['m1']);
  assert.ok(chunks.at(-1).materialIds.includes('m2'));
  assert.ok(chunks.some((c) => /\(continued\)/.test(c.text)));
  assert.deepEqual(chunks.map((c) => c.index), chunks.map((_, i) => i));
});

test('small materials share one chunk', () => {
  const corpus = buildCorpus([
    { id: 'm1', originalName: 'A', text: 'Short text one.' },
    { id: 'm2', originalName: 'B', text: 'Short text two.' },
  ]);
  const chunks = chunkText(corpus, 12000);
  assert.equal(chunks.length, 1);
  assert.deepEqual(chunks[0].materialIds, ['m1', 'm2']);
});

test('never splits inside a word when hard-splitting long paragraphs', () => {
  const long = para(2000, 'word');
  const pieces = hardSplit(long, 700);
  assert.ok(pieces.length > 1);
  for (const p of pieces) {
    assert.ok(p.length <= 700);
    assert.match(p, /^word\d+/);
    assert.match(p, /word\d+\.?$/);
  }
  assert.equal(pieces.join(' '), long);
});

test('prefers sentence boundaries', () => {
  const text = `${'a'.repeat(300)} end. ${'b'.repeat(300)} end. ${'c'.repeat(300)}`;
  const pieces = hardSplit(text, 650);
  assert.ok(pieces[0].endsWith('end.'));
});

test('accepts a plain string corpus', () => {
  const chunks = chunkText(`${para(300)}\n\n${para(300)}`, 1500);
  assert.ok(chunks.length >= 2);
  assert.deepEqual(chunks[0].materialIds, []);
});
