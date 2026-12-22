import './helpers/setEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as mock from '../../src/services/ai/providers/mock.js';
import { parseJSONResponse, validateTaskOutput } from '../../src/services/ai/json.js';
import { buildCorpus, chunkText } from '../../src/services/ai/chunker.js';
import {
  buildExtractOutlinePrompt,
  buildGradeAnswerPrompt,
  buildMergeTopicsPrompt,
  buildTopicNotesPrompt,
  buildTopicQuestionsPrompt,
} from '../../src/services/ai/prompts.js';

const MATERIAL = `Resource-Based View
The Resource-Based View (RBV) explains how firms gain Competitive Advantage from internal resources. This is important for the exam.
Resources must be valuable, rare, inimitable and non-substitutable (VRIN). For example, a strong brand can be a VRIN resource.

Contingency Theory
Lawrence and Lorsch showed that differentiation and integration must fit the environment of the organisation.
There is no one best way to organise; the right structure depends on the situation.

Porter Five Forces
The Five Forces model analyses industry attractiveness through supplier power, buyer power and rivalry.
New entrants and substitutes also shape the profitability of an industry over time.`;

const run = async (req) => {
  const raw = await mock.complete({ ...req, model: mock.modelFor(req.tier) });
  return validateTaskOutput(req.task, parseJSONResponse(raw));
};

test('mock provider produces schema-valid output for the whole flow', async () => {
  const chunks = chunkText(buildCorpus([{ id: 'm1', originalName: 'Lecture.pdf', text: MATERIAL }]), 600);
  assert.ok(chunks.length >= 2);

  const outlines = [];
  for (const chunk of chunks) {
    const out = await run(buildExtractOutlinePrompt({ subjectName: 'Strategy', chunk, totalChunks: chunks.length }));
    assert.ok(out.topics.length >= 1);
    outlines.push({ chunkIndex: chunk.index, topics: out.topics });
  }
  const titles = outlines.flatMap((o) => o.topics.map((t) => t.title));
  assert.ok(titles.includes('Resource-Based View'));

  const merged = await run(buildMergeTopicsPrompt({ subjectName: 'Strategy', outlines, maxTopics: 2 }));
  assert.equal(merged.topics.length, 2);
  for (const t of merged.topics) assert.ok(t.chunkIndexes.length >= 1);

  const topic = merged.topics[0];
  const excerpts = [{ chunkIndex: 0, source: 'Lecture.pdf', text: chunks[0].text }];
  const notes = await run(buildTopicNotesPrompt({ subjectName: 'Strategy', topic, excerpts, language: 'az' }));
  assert.match(notes.explanation, /^## /);
  assert.match(notes.explanation, /Əlavə izah/);
  assert.ok(notes.keyPoints.length >= 1);
  assert.ok(notes.keyTerms.every((k) => k.term && k.definition));

  const qs = await run(buildTopicQuestionsPrompt({ subjectName: 'Strategy', topic, notes, excerpts, language: 'az' }));
  assert.equal(qs.questions.filter((q) => q.type === 'mcq').length, 3);
  assert.equal(qs.questions.filter((q) => q.type === 'open').length, 2);
  for (const q of qs.questions.filter((x) => x.type === 'mcq')) {
    assert.equal(q.options.length, 4);
    assert.ok(q.correctOptionIndex >= 0 && q.correctOptionIndex < 4);
  }

  const open = qs.questions.find((q) => q.type === 'open');
  const good = await run(buildGradeAnswerPrompt({ question: open, answer: open.modelAnswer, language: 'az' }));
  const weak = await run(buildGradeAnswerPrompt({ question: open, answer: 'I do not know this topic at all.', language: 'az' }));
  const empty = await run(buildGradeAnswerPrompt({ question: open, answer: '...', language: 'az' }));
  assert.equal(good.score, 10);
  assert.ok(weak.score < good.score);
  assert.equal(empty.score, 0);
  assert.ok(good.feedback.length > 0);
});

test('mock provider is deterministic', async () => {
  const chunk = chunkText(buildCorpus([{ id: 'm1', originalName: 'L.pdf', text: MATERIAL }]), 5000)[0];
  const req = buildExtractOutlinePrompt({ subjectName: 'S', chunk, totalChunks: 1 });
  assert.equal(await mock.complete(req), await mock.complete(req));
});

test('mock provider rejects unknown tasks with a non-retryable status', async () => {
  await assert.rejects(mock.complete({ task: 'nope', prompt: '' }), (err) => err.status === 400);
});

test('mock notes flag thin material as supplementary', async () => {
  const notes = await run(
    buildTopicNotesPrompt({ subjectName: 'S', topic: { title: 'Agency Theory' }, excerpts: [{ chunkIndex: 0, source: 'x', text: 'Agency theory.' }], language: 'en' }),
  );
  assert.equal(notes.isSupplementary, true);
  assert.ok(notes.missingInfo.length > 0);
});
