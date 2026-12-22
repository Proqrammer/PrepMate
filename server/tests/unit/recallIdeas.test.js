import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { coverage, ideasOf, resolveSource } from '../../src/services/recall/ideas.js';
import { buildSuggestions, isRealTerm, MAX_SUGGESTIONS } from '../../src/services/recall/suggest.js';

const materials = [
  { _id: 'm1', originalName: 'Week 1, part 2.pdf', pages: { images: [1, 2] } },
  { _id: 'm2', originalName: 'notes.txt' },
  { _id: 'm3', originalName: 'Week 1, part 2.pdf', pages: { images: [1, 2, 3, 4] } },
];

describe('ideas to compare with', () => {
  it('finds the file and slide of a label', () => {
    assert.deepEqual(resolveSource('Week 1, part 2.pdf, slide 2', materials), { material: 'm1', page: 2 });
    assert.deepEqual(resolveSource('Week 1, part 2.pdf, slide 4', materials), { material: 'm3', page: 4 });
    assert.deepEqual(resolveSource('Week 1, part 2.pdf, page 9', materials), { material: 'm1', page: 9 });
    assert.deepEqual(resolveSource('notes.txt', materials), { material: 'm2', page: null });
    assert.deepEqual(resolveSource('deleted.pdf, slide 3', materials), { material: null, page: 3 });
    assert.deepEqual(resolveSource(undefined), { material: null, page: null });
  });

  it('no match or no outline is a gap without invented ideas', () => {
    const points = [{ text: ' An idea. ', source: 'notes.txt' }, { text: '' }, null];
    assert.deepEqual(ideasOf({ matchStrength: 'weak', outline: { points } }, materials), [{ text: 'An idea.', source: 'notes.txt', material: 'm2', page: null }]);
    assert.deepEqual(ideasOf({ matchStrength: 'none', outline: { points } }, materials), []);
    assert.equal(coverage({ matchStrength: 'none', outline: { points } }), 'gap');
    for (const outline of [undefined, null, {}, { points: null }, { points: 'x' }]) assert.equal(coverage({ matchStrength: 'strong', outline }), 'gap');
    assert.equal(coverage({}), 'pending');
  });
});

describe('suggested questions', () => {
  it('knows terms from slide artefacts', () => {
    for (const term of ['Systems theory', 'ERP', 'Porter’s five forces', 'IT governance', 'Vitamin A', 'Organizacinė kultūra', 'Təşkilati mədəniyyət', 'The open system model']) {
      assert.equal(isRealTerm(term), true, term);
    }
    const artefacts = ['X', 'of', 'Types of systems:', 'Culture is', 'We can see that', 'It depends', 'This week', 'Agenda', 'Course orientation', 'Thank you for listening', 'Lecture 4', 'What is culture', '1/12', 'Learning objectives', 'Culture (cont.', 'Dersin planı', 'Kurso apžvalga', 'www.example.com'];
    for (const term of artefacts) assert.equal(isRealTerm(term), false, term);
  });

  const definition = 'A set of connected parts that work together for one purpose.';
  const topic = (id, title, terms = []) => ({ _id: id, title, summary: 'The parts of a system work together and they change each other.', keyTerms: terms.map((term) => ({ term, definition })) });
  const open = (id, prompt) => ({ topic: id, type: 'open', prompt });

  it('prefers questions with real terms, at most two per topic, none about the course itself', () => {
    const result = buildSuggestions({
      topics: [topic('a', 'Open systems', ['Equifinality', 'Entropy', 'Feedback loop']), topic('b', 'Course orientation', ['Grading scale']), topic('c', 'Leadership styles')],
      questions: [
        open('a', 'Compare “open system” and “closed system”: what is the difference between them?'),
        open('a', 'Define “Types of:” and explain why this concept is important.'),
        open('a', 'Explain why this statement is true.\n\n“Systems adapt.”'),
        { topic: 'a', type: 'mcq', prompt: 'Which of these is a system?' },
        open('b', 'Explain the main ideas of “Grading”.'),
        open('c', 'Leadership\n\nWhen does a directive leader help a new team?'),
      ],
    });
    assert.deepEqual(result, [
      { text: 'Define “Equifinality” and explain why this concept is important.', group: 'Open systems' },
      { text: 'Compare “open system” and “closed system”: what is the difference between them?', group: 'Open systems' },
      { text: 'Explain the main ideas of “Leadership styles”.', group: 'Leadership styles' },
      { text: 'When does a directive leader help a new team?', group: 'Leadership styles' },
    ]);
  });

  it('leaves out what the list already asks', () => {
    const topics = [topic('a', 'Organisational culture', ['Organisational culture', 'Power distance'])];
    const texts = buildSuggestions({ topics, existing: [{ text: 'Define organisational culture and discuss its levels.', parts: [] }] }).map((s) => s.text);
    assert.deepEqual(texts, ['Define “Power distance” and explain why this concept is important.']);
    assert.deepEqual(buildSuggestions({ topics, existing: topics[0].keyTerms.map(({ term }) => ({ text: `Explain ${term.toLowerCase()}` })) }), []);
  });

  it('at most 20, and nothing from nothing', () => {
    const words = 'amber birch cedar delta ember falcon garnet harbor indigo jasper kernel lagoon marble nectar onyx pebble quartz raven saffron timber umbra velvet willow zephyr'.split(' ');
    const topics = words.map((word, i) => topic(String(i), `${word} model`, [`${word} effect`]));
    const result = buildSuggestions({ topics });
    assert.equal(result.length, MAX_SUGGESTIONS);
    assert.equal(new Set(result.map((s) => s.group)).size, MAX_SUGGESTIONS);
    assert.deepEqual(buildSuggestions({}), []);
    assert.deepEqual(buildSuggestions({ topics: [{ _id: 'x', title: 'Agenda' }], questions: [open('x', null)] }), []);
  });
});
