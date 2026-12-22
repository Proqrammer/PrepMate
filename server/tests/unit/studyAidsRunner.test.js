import './helpers/setLocalEnv.js';
import assert from 'node:assert/strict';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { describe, it } from 'node:test';

const { buildAid } = await import('../../src/services/studyAids/build.js');
const { INLINE_MAX_CHARS, runStudyAid } = await import('../../src/services/studyAids/runner.js');
const { stripMarkdown } = await import('../../src/services/studyAids/text.js');

const WORDS = 'motivation employee organisation theory manager reward culture strategy resource market process team structure change leader goal value need factor power'.split(' ');
let seed = 7;
const pick = () => WORDS[(seed = (seed * 16807) % 2147483647) % WORDS.length] + (seed % 60);
const sentence = (n = 14) => `The ${Array.from({ length: n }, pick).join(' ')}.`;

/** 15 topics, ~300,000 characters, 300 key terms, 300 questions, 100 exam questions. */
const largeSubject = () => ({
  topics: Array.from({ length: 15 }, (_, t) => ({
    _id: `t${t}`,
    order: t,
    title: `Topic ${t}`,
    summary: sentence(20),
    explanation: Array.from({ length: 160 }, () => sentence()).join(' '),
    keyPoints: Array.from({ length: 8 }, () => sentence()),
    keyTerms: Array.from({ length: 20 }, () => ({ term: `${pick()} ${pick()}`, definition: sentence(18) })),
  })),
  questions: Array.from({ length: 300 }, (_, i) => ({ topic: `t${i % 15}`, prompt: sentence(), modelAnswer: sentence(40), likelihood: 'high' })),
  examQuestions: Array.from({ length: 100 }, (_, i) => ({ text: sentence(), parts: [], matchStrength: 'good', matchedTopics: [{ topic: `t${i % 15}` }] })),
  notes: [],
  lang: 'en',
  mastery: new Map([['t0', { level: 'weak', mastery: 0.2 }]]),
});

describe('study aids runner', () => {
  it('builds large subjects off the main thread, with the same result', async () => {
    const input = largeSubject();
    assert.ok(JSON.stringify(input.topics).length > 10 * INLINE_MAX_CHARS);
    for (const kind of ['cheatsheet', 'conceptMap']) {
      const delay = monitorEventLoopDelay({ resolution: 5 });
      delay.enable();
      const started = performance.now();
      const result = await runStudyAid(kind, input);
      const total = performance.now() - started;
      delay.disable();
      assert.deepEqual(result, buildAid(kind, JSON.parse(JSON.stringify({ ...input, mastery: [...input.mastery] }))));
      assert.ok(delay.max / 1e6 < Math.max(100, total * 0.75), `event loop blocked ${Math.round(delay.max / 1e6)} of ${Math.round(total)} ms`);
    }
  });

  it('stops after the time limit with a clear error', async () => {
    await assert.rejects(runStudyAid('cheatsheet', largeSubject(), { timeoutMs: 1 }), (err) => err.code === 'NOTES_TOO_COMPLEX' && err.statusCode === 422);
  });

  it('strips Markdown in roughly linear time on hostile text', () => {
    for (const piece of ['![', '[', '[a](', '*a ', '(*a', '**a', '`a', ' ', '\n ']) {
      const started = performance.now();
      stripMarkdown(piece.repeat(Math.ceil(60_000 / piece.length)));
      assert.ok(performance.now() - started < 1000, JSON.stringify(piece));
    }
    assert.equal(stripMarkdown('## A **bold** and *soft* [link](https://x.example) ![i](y)\n> `code`'), 'A bold and soft link code');
  });
});
