import assert from 'node:assert/strict';
import fs from 'node:fs';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canonicalSpelling, matchExamQuestions, outlineToModelAnswer } from '../../src/services/examQuestions/engine.js';
import { parseExamQuestions } from '../../src/services/examQuestions/parse.js';
import { runExamMatching } from '../../src/services/examQuestions/runner.js';
import { generatePackSync } from '../../src/services/local/engine.js';

const FIXTURES = fileURLToPath(new URL('../fixtures/', import.meta.url));
const read = (name) => fs.readFileSync(`${FIXTURES}${name}`, 'utf8');

describe('exam question matching and answer outlines (local, no AI)', () => {
  let topics;
  let materials;
  let practiceQuestions;
  let results;
  let questions;

  before(() => {
    materials = [
      { id: 'a'.repeat(24), originalName: 'organizational-behaviour.txt', text: read('organizational-behaviour.txt') },
      { id: 'b'.repeat(24), originalName: 'strategy-notes.md', text: read('strategy-notes.md') },
    ];
    const pack = generatePackSync({ materials, parts: { notes: true, questions: true } });
    topics = pack.topics.map((t, i) => ({ ...t, id: `t${i}` }));
    practiceQuestions = pack.questionsByTopicIndex.flat().map((q, i) => ({ ...q, id: `p${i}` }));
    questions = [
      ...parseExamQuestions(read('exam-questions/topic-groups.txt')).questions,
      { text: 'Explain blockchain consensus algorithms in distributed ledgers.', parts: [] },
    ];
    results = matchExamQuestions({ topics, materials, practiceQuestions, questions });
  });

  const topicTitle = (r) => r.matchedTopics[0]?.title ?? '';

  it('maps questions to the right topic with a strong match', () => {
    assert.equal(results[0].matchStrength, 'strong');
    assert.match(topicTitle(results[0]), /Motivation/);
    assert.equal(results[1].matchStrength, 'strong');
    assert.match(topicTitle(results[1]), /Herzberg/);
    assert.equal(results[3].matchStrength, 'strong');
    assert.match(topicTitle(results[3]), /Vroom|Expectancy/);
    assert.match(topicTitle(results[4]), /Equity/);
    for (const r of results.slice(0, 5)) {
      assert.ok(r.matchedTopics.length >= 1 && r.matchedTopics.length <= 3);
      assert.ok(r.matchedTopics.every((m) => m.score > 0 && m.score <= 1));
    }
  });

  it('marks questions the materials do not cover as "none"', () => {
    assert.equal(results[5].matchStrength, 'none'); // servant leadership: not in the materials
    assert.equal(results[6].matchStrength, 'none'); // blockchain
    assert.ok(results[6].outline.points.length <= 2);
  });

  it('builds an outline from the materials: definitions first, sources with file names', () => {
    const herzberg = results[1].outline;
    assert.ok(herzberg.points.length >= 3);
    assert.ok(herzberg.points.some((p) => /hygiene factors/i.test(p.text)));
    assert.ok(herzberg.points.every((p) => p.source === 'organizational-behaviour.txt'));
    assert.ok(herzberg.keyTerms.some((k) => /hygiene factors/i.test(k.term)));
    assert.ok(herzberg.sources.some((s) => s.material === 'organizational-behaviour.txt' && s.topic));

    const vroom = results[3].outline;
    assert.equal(vroom.points[0].kind, 'definition');
    assert.match(vroom.points[0].text, /Expectancy is the belief/);
    const order = { definition: 0, explanation: 1, example: 2, list: 3 };
    for (const outline of results.map((r) => r.outline)) {
      const ranks = outline.points.map((p) => order[p.kind]);
      assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
    }
    assert.match(outlineToModelAnswer(vroom), /Expectancy/);
  });

  it('links related practice questions', () => {
    assert.ok(results[3].relatedQuestions.length >= 1);
    assert.ok(results[3].relatedQuestions.every((id) => practiceQuestions.some((q) => q.id === id)));
  });

  it('works without topics (before the first generation) and without materials', () => {
    const noTopics = matchExamQuestions({ topics: [], materials, questions: questions.slice(1, 2) });
    assert.equal(noTopics[0].matchedTopics.length, 0);
    assert.ok(noTopics[0].outline.points.some((p) => /Herzberg/.test(p.text)));
    const nothing = matchExamQuestions({ topics: [], materials: [], questions: questions.slice(0, 1) });
    assert.equal(nothing[0].matchStrength, 'none');
    assert.equal(nothing[0].outline.points.length, 0);
  });

  it('treats British and American spellings alike', () => {
    assert.equal(canonicalSpelling('organisational behaviour'), 'organizational behavior');
    assert.equal(canonicalSpelling('promise your exercise'), 'promise your exercise');
  });

  it('gives the same results in the worker thread', async () => {
    const inWorker = await runExamMatching({ topics, materials, practiceQuestions, questions: questions.slice(0, 2) }, { inline: false });
    assert.deepEqual(inWorker, results.slice(0, 2));
  });
});
