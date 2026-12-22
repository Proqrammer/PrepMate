import './helpers/setEnv.js';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { __setProviderForTests } from '../../src/services/ai/index.js';
import * as mock from '../../src/services/ai/providers/mock.js';
import { gradeOpenAnswer } from '../../src/services/generation/grading.js';

const question = {
  prompt: 'Explain the Resource-Based View.',
  modelAnswer: 'The Resource-Based View explains competitive advantage through valuable, rare, inimitable and non-substitutable resources such as brands and know-how.',
  explanation: 'RBV focuses on internal resources.',
};

afterEach(() => __setProviderForTests(null));

test('empty or whitespace answers score 0 without calling the AI', async () => {
  let calls = 0;
  __setProviderForTests({ name: 'spy', complete: async () => { calls += 1; return '{}'; } });
  for (const answer of ['', '   \n\t ', undefined, null]) {
    const res = await gradeOpenAnswer({ question, answer, language: 'az' });
    assert.equal(res.score, 0);
    assert.equal(res.modelAnswer, question.modelAnswer);
    assert.match(res.feedback, /0/);
  }
  assert.equal(calls, 0);
});

test('grades a real answer through the provider and returns the contract shape', async () => {
  __setProviderForTests(mock, { retryBaseDelayMs: 1 });
  const res = await gradeOpenAnswer({
    question,
    answer: 'The Resource-Based View says competitive advantage comes from valuable, rare, inimitable and non-substitutable resources, for example brands and know-how inside the firm.',
    language: 'en',
  });
  assert.ok(Number.isInteger(res.score) && res.score >= 7 && res.score <= 10);
  assert.ok(res.feedback.length > 0);
  assert.equal(res.modelAnswer, question.modelAnswer);
  assert.deepEqual(Object.keys(res).sort(), ['feedback', 'modelAnswer', 'score']);
});

test('clamps out-of-range scores from the provider', async () => {
  __setProviderForTests({ name: 'fake', complete: async () => '{"score": 14, "feedback": "Great"}' });
  const res = await gradeOpenAnswer({ question, answer: 'Something', language: 'en' });
  assert.equal(res.score, 10);
});

test('grading retries at most once (interactive budget)', async () => {
  let calls = 0;
  __setProviderForTests(
    { name: 'down', complete: async () => { calls += 1; throw Object.assign(new Error('down'), { status: 503 }); } },
    { retryBaseDelayMs: 1 },
  );
  await assert.rejects(gradeOpenAnswer({ question, answer: 'Something', language: 'en' }), (err) => err.statusCode === 502);
  assert.equal(calls, 2);
});
