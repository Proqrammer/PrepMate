import './helpers/setEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIOutputError, parseJSONResponse, validateTaskOutput } from '../../src/services/ai/json.js';

test('parses plain JSON', () => {
  assert.deepEqual(parseJSONResponse('{"a":1}'), { a: 1 });
  assert.deepEqual(parseJSONResponse('  [1, 2]  '), [1, 2]);
});

test('strips code fences and leading prose', () => {
  const text = 'Sure! Here is the result:\n```json\n{"topics": [{"title": "X"}]}\n```\nHope it helps.';
  assert.deepEqual(parseJSONResponse(text), { topics: [{ title: 'X' }] });
});

test('finds the outermost object after prose containing braces and citations', () => {
  const text = 'As noted in [1] and {not json}, the answer is {"score": 7, "feedback": "Good {really}"} done';
  assert.deepEqual(parseJSONResponse(text), { score: 7, feedback: 'Good {really}' });
});

test('prefers the largest JSON value', () => {
  const text = 'See [1]. {"questions": [{"prompt": "a"}, {"prompt": "b"}]}';
  assert.equal(parseJSONResponse(text).questions.length, 2);
});

test('repairs trailing commas but not commas inside strings', () => {
  assert.deepEqual(parseJSONResponse('{"a": [1, 2,], "b": "x,}",}'), { a: [1, 2], b: 'x,}' });
});

test('handles a BOM and an unterminated fence', () => {
  assert.deepEqual(parseJSONResponse('\uFEFF```json\n{"ok": true}'), { ok: true });
});

test('throws a retryable AIOutputError for empty, truncated or non-JSON output', () => {
  for (const bad of ['', '   ', 'no json here', '{"a": [1, 2', null, 'null', '42']) {
    assert.throws(() => parseJSONResponse(bad), (err) => err instanceof AIOutputError && err.retryable === true);
  }
});

test('topic_questions validator drops invalid MCQs, normalises and dedupes', () => {
  const out = validateTaskOutput('topic_questions', {
    questions: [
      { type: 'MCQ', prompt: ' Q1 ', options: ['a', 'b', 'c', 'd'], correctOptionIndex: 'B', difficulty: 'HARD', likelihood: 'very high' },
      { type: 'mcq', prompt: 'Q2', options: ['a', 'b', 'c', 'd'], correctOptionIndex: 7 },
      { type: 'mcq', prompt: 'Q3', options: ['a', 'a', 'c', 'd'], correctOptionIndex: 0 },
      { type: 'mcq', prompt: 'Q4', options: ['a', 'b'], correctOptionIndex: 0 },
      { type: 'open', prompt: 'Q5', modelAnswer: 'Answer', explanation: 'Why', options: ['x'] },
      { type: 'open', prompt: 'q5 ', modelAnswer: 'Duplicate' },
      { type: 'open', prompt: 'Q6', modelAnswer: '' },
      'garbage',
    ],
  });
  assert.equal(out.questions.length, 2);
  const [mcq, open] = out.questions;
  assert.equal(mcq.prompt, 'Q1');
  assert.equal(mcq.correctOptionIndex, 1);
  assert.equal(mcq.difficulty, 'hard');
  assert.equal(mcq.likelihood, 'medium');
  assert.equal(mcq.modelAnswer, 'b');
  assert.deepEqual(open.options, []);
  assert.equal(open.correctOptionIndex, null);
});

test('topic_questions with no usable question is an AIOutputError', () => {
  assert.throws(() => validateTaskOutput('topic_questions', { questions: [{ type: 'mcq', prompt: 'x', options: [] }] }), AIOutputError);
});

test('topic_notes validator requires an explanation and cleans lists', () => {
  const out = validateTaskOutput('topic_notes', {
    summary: '  S ',
    explanation: '## Notes',
    keyPoints: ['A', 'a', '', 'B'],
    keyTerms: [{ term: 'RBV', definition: 'Resource-based view' }, { term: 'rbv', definition: 'dup' }, { term: '', definition: 'x' }],
    examples: 'one example',
    isSupplementary: 'false',
  });
  assert.equal(out.summary, 'S');
  assert.deepEqual(out.keyPoints, ['A', 'B']);
  assert.equal(out.keyTerms.length, 1);
  assert.deepEqual(out.examples, ['one example']);
  assert.equal(out.isSupplementary, false);
  assert.equal(out.missingInfo, '');
  assert.throws(() => validateTaskOutput('topic_notes', { summary: 'x' }), AIOutputError);
});

test('grade_answer validator clamps and rounds the score', () => {
  assert.equal(validateTaskOutput('grade_answer', { score: 12, feedback: 'ok' }).score, 10);
  assert.equal(validateTaskOutput('grade_answer', { score: '6.6', feedback: 'ok' }).score, 7);
  assert.equal(validateTaskOutput('grade_answer', { score: -3, feedback: 'ok' }).score, 0);
  assert.throws(() => validateTaskOutput('grade_answer', { score: 'great', feedback: 'ok' }), AIOutputError);
  assert.throws(() => validateTaskOutput('grade_answer', { score: 5 }), AIOutputError);
});

test('merge_topics validator keeps valid chunk indexes and requires topics', () => {
  const out = validateTaskOutput('merge_topics', { topics: [{ title: 'A', chunkIndexes: [0, '2', -1, 'x', 2] }, { title: '' }] });
  assert.deepEqual(out.topics[0].chunkIndexes, [0, 2]);
  assert.equal(out.topics.length, 1);
  assert.throws(() => validateTaskOutput('merge_topics', { topics: [] }), AIOutputError);
  // A bare array is accepted as the topics list.
  assert.equal(validateTaskOutput('extract_outline', [{ title: 'T', points: ['p'] }]).topics.length, 1);
});
