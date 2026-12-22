import './helpers/setLocalEnv.js';
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generatePackSync } from '../../src/services/local/engine.js';
import { topicQuestionsSchema } from '../../src/services/ai/json.js';
import { dedupeKey, isCleanBullet, isCompleteSentence, splitSentences } from '../../src/services/local/text.js';
import { shuffleOptions } from '../../src/services/local/questions.js';

const FIXTURES = ['rbv-lecture.txt', 'motivation-theories-pdf.txt', 'design-thinking-slides.txt', 'organisational-change-essay.txt'];
const read = (name) => fs.readFileSync(new URL(`../fixtures/local/${name}`, import.meta.url), 'utf8');
const pack = (names, language = 'en') =>
  generatePackSync({ materials: names.map((n, i) => ({ id: `m${i}`, originalName: n, text: read(n) })), language, maxTopics: 15 });

describe('local engine on realistic materials', () => {
  const packs = {};
  before(() => {
    for (const name of FIXTURES) packs[name] = pack([name]);
    packs.all = pack(FIXTURES);
  });

  test('notes use only complete sentences or clean bullets, without duplicates', () => {
    for (const [name, p] of Object.entries(packs)) {
      assert.ok(p.topics.length >= 3, name);
      for (const t of p.topics) {
        const seen = new Set();
        const check = (s, bulletOk) => {
          assert.ok(isCompleteSentence(s) || (bulletOk && isCleanBullet(s)), `${name}/${t.title}: "${s}"`);
          const k = dedupeKey(s);
          assert.ok(!seen.has(k), `${name}/${t.title}: duplicate "${s}"`);
          seen.add(k);
        };
        splitSentences(t.summary).forEach((s) => check(s, true));
        t.keyPoints.forEach((s) => check(s, true));
        t.examples.forEach((s) => check(s, false));
        assert.ok(t.explanation.startsWith('## '));
        assert.equal(t.isSupplementary, false);
        assert.ok(t.keyTerms.length <= 10);
        for (const k of t.keyTerms) assert.match(k.definition, /[.!?…]$/, `${k.term}: ${k.definition}`);
      }
    }
  });

  test('key terms are real terms with their definitions', () => {
    const terms = (p) => new Map(p.topics.flatMap((t) => t.keyTerms).map((k) => [k.term.toLowerCase(), k.definition]));
    const rbv = terms(packs['rbv-lecture.txt']);
    assert.match(rbv.get('vrio framework'), /tool for analysing whether a resource/);
    assert.match(rbv.get('dynamic capabilities'), /integrate, build and reconfigure/);
    assert.match(rbv.get('causal ambiguity'), /competitors cannot understand/i);
    const mot = terms(packs['motivation-theories-pdf.txt']);
    assert.match(mot.get('hygiene factors'), /prevent dissatisfaction/);
    assert.match(mot.get('expectancy'), /belief that effort will lead/);
    assert.match(mot.get('valence'), /value that an individual places/);
    for (const junk of ['advantage', 'resources and capabilities', 'exam tip', 'maslow and herzberg', 'barney']) {
      assert.ok(![...rbv.keys(), ...mot.keys()].includes(junk), junk);
    }
  });

  test('questions are valid, varied and shuffled', () => {
    for (const [name, p] of Object.entries(packs)) {
      const all = p.questionsByTopicIndex.flat();
      assert.ok(all.length >= p.topics.length * 2, name);
      assert.ok(all.some((q) => q.type === 'mcq') && all.some((q) => q.type === 'open'), name);
      assert.ok(topicQuestionsSchema.safeParse({ questions: all.slice(0, 20) }).success);
      for (const q of all) {
        if (q.type === 'mcq') {
          assert.ok(q.options.length === 4, q.prompt);
          assert.ok(Number.isInteger(q.correctOptionIndex) && q.correctOptionIndex >= 0 && q.correctOptionIndex < q.options.length);
          assert.equal(new Set(q.options.map(dedupeKey)).size, q.options.length, q.prompt);
          assert.equal(q.options.filter((o) => o === q.options[q.correctOptionIndex]).length, 1);
        } else {
          assert.ok(q.modelAnswer.split(/\s+/).length >= 6, q.prompt);
          assert.equal(q.correctOptionIndex, null);
        }
        assert.ok(['easy', 'medium', 'hard'].includes(q.difficulty));
        assert.ok(['high', 'medium', 'low'].includes(q.likelihood));
        assert.ok(q.explanation);
      }
      const indexes = new Set(all.filter((q) => q.type === 'mcq').map((q) => q.correctOptionIndex));
      assert.ok(indexes.size >= 3, `${name}: correct answers are spread over positions`);
    }
  });

  test('cloze and term questions: blank hits a meaningful phrase, distractors are other terms', () => {
    const qs = packs['rbv-lecture.txt'].questionsByTopicIndex.flat();
    const termQ = qs.find((q) => q.prompt.includes('_____ are the firm\'s ability to integrate'));
    assert.ok(termQ, 'dynamic capabilities term question');
    assert.equal(termQ.options[termQ.correctOptionIndex], 'Dynamic capabilities');
    for (const q of qs.filter((x) => x.prompt.startsWith('Complete the statement'))) {
      const answer = q.options[q.correctOptionIndex];
      assert.ok(!/-_____|_____-/.test(q.prompt), 'no blank inside a hyphenated word');
      assert.ok(answer.length >= 3);
      const sentence = q.prompt.split('\n\n')[1];
      for (const o of q.options) if (o !== answer) assert.ok(!sentence.toLowerCase().includes(o.toLowerCase()), `${o} already in sentence`);
    }
  });

  test('"which statement is correct" distractors are not sentences of the materials', () => {
    const text = FIXTURES.map(read).join('\n').replace(/\s+/g, ' ').toLowerCase();
    const qs = packs.all.questionsByTopicIndex.flat().filter((q) => /^Which statement about/.test(q.prompt));
    assert.ok(qs.length >= 2);
    for (const q of qs) {
      q.options.forEach((o, i) => {
        if (i === q.correctOptionIndex) assert.ok(text.includes(o.toLowerCase().replace(/\s+/g, ' ')), o);
        else assert.ok(!text.includes(o.toLowerCase().replace(/\s+/g, ' ')), o);
      });
    }
  });

  test('deterministic: the same materials give the same pack', () => {
    assert.deepEqual(pack(['rbv-lecture.txt']), packs['rbv-lecture.txt']);
  });

  test('explanation language: feedback localised, notes stay in the language of the materials', () => {
    const az = pack(['motivation-theories-pdf.txt'], 'az');
    const en = packs['motivation-theories-pdf.txt'];
    assert.equal(az.topics[1].explanation, en.topics[1].explanation);
    assert.doesNotMatch(az.topics.map((topic) => topic.explanation).join(), /[əƏ]/);
    assert.equal(az.topics[1].summary, en.topics[1].summary);
    const open = az.questionsByTopicIndex.flat().find((q) => q.type === 'open');
    assert.match(open.explanation, /materiallarınız/);
  });

  test('thin topics are flagged with missingInfo', () => {
    const p = generatePackSync({ materials: [{ id: 'm', originalName: 'tiny.txt', text: 'Agency Theory\n\nAgency theory studies conflicts between owners and managers of a firm.' }], language: 'lt' });
    assert.equal(p.topics.length, 1);
    assert.match(p.topics[0].missingInfo, /medžiagoje/);
  });

  test('empty input gives an empty pack', () => {
    assert.deepEqual(generatePackSync({ materials: [{ id: 'x', originalName: 'x', text: '   ' }] }).topics, []);
  });
});

test('option shuffling is seeded by the prompt', () => {
  const a = shuffleOptions(['A', 'B', 'C', 'D'], 0, 'prompt one');
  assert.deepEqual(a, shuffleOptions(['A', 'B', 'C', 'D'], 0, 'prompt one'));
  assert.equal(a.options[a.correctOptionIndex], 'A');
  const positions = new Set(Array.from({ length: 40 }, (_, i) => shuffleOptions(['A', 'B', 'C', 'D'], 0, `p${i}`).correctOptionIndex));
  assert.equal(positions.size, 4);
});
