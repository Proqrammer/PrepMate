import './helpers/setEnv.js';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { __setProviderForTests, generateJSON, isRetryableError, LANGUAGES, MAX_RETRIES } from '../../src/services/ai/index.js';
import { ApiError } from '../../src/utils/ApiError.js';

const httpError = (status, message = `HTTP ${status}`) => Object.assign(new Error(message), { status });

const fakeProvider = (responses) => {
  const calls = [];
  return {
    calls,
    name: 'fake',
    modelFor: (tier) => `fake-${tier}`,
    async complete(args) {
      calls.push(args);
      const next = responses[Math.min(calls.length - 1, responses.length - 1)];
      if (typeof next === 'function') return next(args);
      if (next instanceof Error) throw next;
      return next;
    },
  };
};

const request = { task: 'grade_answer', system: 's', prompt: 'p', tier: 'fast', maxTokens: 100 };
const VALID = '{"score": 8, "feedback": "Good"}';

afterEach(() => __setProviderForTests(null));

test('exposes the contract languages', () => {
  assert.equal(LANGUAGES.az, 'Azerbaijani');
  assert.equal(Object.keys(LANGUAGES).length, 13);
});

test('returns validated output and passes task/model/maxTokens/signal to the provider', async () => {
  const provider = fakeProvider([VALID]);
  __setProviderForTests(provider, { retryBaseDelayMs: 1 });
  assert.deepEqual(await generateJSON(request), { score: 8, feedback: 'Good' });
  assert.equal(provider.calls.length, 1);
  const call = provider.calls[0];
  assert.equal(call.task, 'grade_answer');
  assert.equal(call.model, 'fake-fast');
  assert.equal(call.maxTokens, 100);
  assert.ok(call.signal instanceof AbortSignal);
});

test('retries invalid JSON, 429, 5xx and network errors, then succeeds', async () => {
  const network = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
  for (const failure of ['not json', httpError(429), httpError(503), httpError(529), network, '{"score": "x"}']) {
    const provider = fakeProvider([failure, failure, VALID]);
    __setProviderForTests(provider, { retryBaseDelayMs: 1 });
    assert.equal((await generateJSON(request)).score, 8);
    assert.equal(provider.calls.length, 3);
  }
});

test('gives up after MAX_RETRIES retries with a friendly 502', async () => {
  const provider = fakeProvider([httpError(500, 'secret sk-abcdefghijklmnop leaked?')]);
  __setProviderForTests(provider, { retryBaseDelayMs: 1 });
  await assert.rejects(generateJSON(request), (err) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.statusCode, 502);
    assert.equal(err.code, 'AI_PROVIDER_ERROR');
    assert.doesNotMatch(err.message, /sk-|secret/);
    return true;
  });
  assert.equal(provider.calls.length, MAX_RETRIES + 1);
});

test('never retries 400/401/403', async () => {
  for (const status of [400, 401, 403]) {
    const provider = fakeProvider([httpError(status), VALID]);
    __setProviderForTests(provider, { retryBaseDelayMs: 1 });
    await assert.rejects(generateJSON(request), (err) => err.statusCode === 502);
    assert.equal(provider.calls.length, 1, `status ${status} must not be retried`);
  }
});

test('times out a hanging provider call and retries it', async () => {
  let n = 0;
  const provider = fakeProvider([
    ({ signal }) => {
      n += 1;
      if (n < 2) return new Promise(() => {}); // ignores the signal and never resolves
      assert.equal(signal.aborted, false);
      return VALID;
    },
  ]);
  __setProviderForTests(provider, { retryBaseDelayMs: 1 });
  const started = Date.now();
  assert.equal((await generateJSON(request)).score, 8);
  assert.equal(provider.calls.length, 2);
  assert.ok(Date.now() - started >= 250);
  assert.equal(provider.calls[0].signal.aborted, true);
});

test('isRetryableError classification', () => {
  assert.equal(isRetryableError(httpError(429)), true);
  assert.equal(isRetryableError(httpError(502)), true);
  assert.equal(isRetryableError(httpError(408)), true);
  assert.equal(isRetryableError(httpError(404)), false);
  assert.equal(isRetryableError(Object.assign(new Error('x'), { name: 'APIConnectionTimeoutError' })), true);
  assert.equal(isRetryableError(Object.assign(new Error('x'), { code: 'ETIMEDOUT' })), true);
  assert.equal(isRetryableError(new RangeError('bug')), false);
  assert.equal(isRetryableError(null), false);
});

test('connection errors identified only by class name are retryable', () => {
  class APIConnectionError extends Error {}
  assert.equal(isRetryableError(new APIConnectionError('Connection error.')), true);
});

test('honours per-call maxRetries and timeoutMs overrides', async () => {
  const failing = fakeProvider([httpError(503)]);
  __setProviderForTests(failing, { retryBaseDelayMs: 1 });
  await assert.rejects(generateJSON(request, { maxRetries: 0 }), (err) => err.statusCode === 502);
  assert.equal(failing.calls.length, 1);

  const hanging = fakeProvider([() => new Promise(() => {})]);
  __setProviderForTests(hanging, { retryBaseDelayMs: 1 });
  const started = Date.now();
  await assert.rejects(generateJSON(request, { timeoutMs: 20, maxRetries: 1 }), (err) => err.statusCode === 502);
  assert.equal(hanging.calls.length, 2);
  assert.ok(Date.now() - started < 250, 'override is shorter than env.AI_REQUEST_TIMEOUT_MS (300 ms)');
});
