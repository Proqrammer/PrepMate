import './helpers/setLocalEnv.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyEdits,
  bestTopicForTitle,
  computeEditedFields,
  deriveLists,
  generatedItems,
  matchTopics,
  planTopicMerge,
  titleSimilarity,
} from '../../src/services/notes/merge.js';
import { buildSubjectMarkdown } from '../../src/services/notes/exportMarkdown.js';

const term = (t, d = `${t} definition`) => ({ term: t, definition: d });
let nextId = 1;
const topic = (title, extra = {}) => ({
  _id: `id${nextId++}`,
  title,
  summary: `${title} summary`,
  explanation: `${title} explanation`,
  keyPoints: [`${title} point 1`, `${title} point 2`],
  keyTerms: [term(`${title} term`)],
  examples: [`${title} example`],
  ...extra,
});

describe('notes editing: derived own / hidden lists', () => {
  it('treats removed generated items as hidden and new items as own', () => {
    const t = topic('Motivation');
    const generated = generatedItems(t);
    const derived = deriveLists(generated, {
      keyPoints: ['Motivation point 2', 'My own point'],
      keyTerms: [term('Motivation term', 'My better definition'), term('Valence')],
      examples: [],
    });
    assert.deepEqual(derived.own.keyPoints, ['My own point']);
    assert.deepEqual(derived.hidden.keyPoints, ['Motivation point 1']);
    assert.deepEqual(derived.own.keyTerms, ['Motivation term', 'Valence'], 'a rewritten definition counts as own');
    assert.deepEqual(derived.hidden.keyTerms, [], 'a rewritten term is not also hidden');
    assert.deepEqual(derived.hidden.examples, ['Motivation example']);

    const edited = { ...t, ...derived };
    assert.deepEqual(computeEditedFields(edited), ['keyPoints', 'keyTerms', 'examples']);
    // Generated items survive a round trip: restoring everything removes the edit.
    const again = generatedItems(edited);
    assert.deepEqual(new Set(again.keyPoints), new Set(['Motivation point 1', 'Motivation point 2']));
    const restored = deriveLists(again, { keyPoints: again.keyPoints, keyTerms: again.keyTerms, examples: again.examples });
    assert.equal(computeEditedFields({ ...t, ...restored }).length, 0);
  });

  it('marks text fields edited only while they differ from the generated text', () => {
    assert.deepEqual(computeEditedFields({ title: 'New', original: { title: 'Old' } }), ['title']);
    assert.deepEqual(computeEditedFields({ title: 'Old', original: { title: 'Old' } }), []);
  });
});

describe('notes editing: matching topics by title', () => {
  it('scores similar titles high and unrelated titles low', () => {
    assert.equal(titleSimilarity('Motivation theories', 'motivation theories!'), 1);
    assert.ok(titleSimilarity('Theories of motivation', 'Motivation theories') >= 0.5);
    assert.ok(titleSimilarity('Expectancy theory', 'Organisational change') < 0.3);
  });

  it('matches one-to-one, by generated title when the student renamed a topic', () => {
    const oldTopics = [
      topic('My favourite topic', { original: { title: 'Expectancy theory of Vroom' } }),
      topic('Maslow hierarchy of needs'),
      topic('Completely removed chapter'),
    ];
    const newTopics = [topic('Hierarchy of needs (Maslow)'), topic('Vroom expectancy theory'), topic('Brand new topic')];
    const map = matchTopics(oldTopics, newTopics);
    assert.equal(map.get(0), 1);
    assert.equal(map.get(1), 0);
    assert.equal(map.has(2), false);
    assert.equal(bestTopicForTitle('Expectancy theory', newTopics)?.title, 'Vroom expectancy theory');
    assert.equal(bestTopicForTitle('Nothing alike here', newTopics), null);
  });
});

describe('notes editing: regeneration keeps the student work', () => {
  it('re-applies edited text fields, hidden and own items on fresh content', () => {
    const old = topic('Motivation', {
      title: 'Motivation (my title)',
      original: { title: 'Motivation' },
      keyPoints: ['Motivation point 2', 'My own point'],
      keyTerms: [term('Motivation term'), term('Valence', 'value of a reward')],
      own: { keyPoints: ['My own point'], keyTerms: ['Valence'] },
      hidden: { keyPoints: ['Motivation point 1'], keyTerms: [], examples: [] },
      editedFields: ['title', 'keyPoints', 'keyTerms'],
      editedByUser: true,
    });
    const fresh = {
      title: 'Motivation',
      summary: 'New summary',
      explanation: 'New explanation',
      keyPoints: ['Motivation point 1', 'A new generated point'],
      keyTerms: [term('Motivation term', 'new def'), term('Valence', 'generated def')],
      examples: ['New example'],
    };
    const merged = applyEdits(old, fresh);
    assert.equal(merged.title, 'Motivation (my title)');
    assert.equal(merged.original.title, 'Motivation');
    assert.equal(merged.summary, 'New summary', 'unedited fields take the new content');
    assert.deepEqual(merged.keyPoints, ['A new generated point', 'My own point']);
    assert.deepEqual(merged.hidden.keyPoints, ['Motivation point 1']);
    assert.deepEqual(
      merged.keyTerms.map((t) => `${t.term}: ${t.definition}`),
      ['Motivation term: new def', 'Valence: value of a reward'],
    );
    assert.deepEqual(merged.editedFields, ['title', 'keyPoints', 'keyTerms']);
  });

  it('re-uses ids of matched edited/annotated topics, keeps unmatched ones, respects a custom order', () => {
    const a = topic('Alpha topic');
    const b = topic('Beta topic', { editedByUser: true, editedFields: ['summary'], summary: 'mine', original: { summary: 'Beta topic summary' } });
    const c = topic('Gamma topic');
    const d = topic('Delta notes only');
    const oldTopics = [c, a, b, d].map((t) => ({ ...t, orderedByUser: true }));
    const newTopics = [topic('Alpha topic'), topic('Epsilon new'), topic('Gamma topic')];
    const plan = planTopicMerge({ existingTopics: oldTopics, newTopics, topicsWithNotes: new Set([String(d._id), String(a._id)]) });

    assert.equal(plan.idMap.get(String(newTopics[0]._id)), a._id, 'annotated topic keeps its id');
    assert.equal(plan.idMap.get(String(newTopics[2]._id)), newTopics[2]._id, 'untouched topic gets a new id (as before)');
    assert.equal(plan.inserts.length, 2);
    assert.deepEqual(plan.keptIds.sort(), [b._id, d._id].sort(), 'edited and annotated topics are kept');
    // Custom order: c, a (old order), new topic after its generated predecessor (alpha), then b, d.
    assert.deepEqual(
      plan.finalTopics.map((t) => t.title),
      ['Gamma topic', 'Alpha topic', 'Epsilon new', 'Beta topic', 'Delta notes only'],
    );
    assert.deepEqual(plan.finalTopics.map((t) => t.order), [0, 1, 2, 3, 4]);
    assert.equal(plan.finalTopics.find((t) => t.title === 'Beta topic').keptFromPrevious, true);
  });

  it('without a custom order follows the generated order and drops untouched unmatched topics', () => {
    const oldTopics = [topic('One topic'), topic('Removed topic'), topic('Two topic')];
    const newTopics = [topic('Two topic'), topic('One topic')];
    const plan = planTopicMerge({ existingTopics: oldTopics, newTopics });
    assert.deepEqual(plan.finalTopics.map((t) => t.title), ['Two topic', 'One topic']);
    assert.equal(plan.inserts.length, 2, 'untouched topics are replaced by new documents');
    assert.equal(plan.updates.length, 0);
  });
});

describe('Markdown export', () => {
  it('writes topics, notes, practice questions with answers, glossary and exam outlines', () => {
    const t = topic('Motivation', { _id: 't1', missingInfo: '' });
    const md = buildSubjectMarkdown({
      subject: { name: 'Organisational Behaviour', examDate: new Date('2027-01-20') },
      topics: [t, topic('Leadership', { _id: 't2' })],
      notesByTopic: new Map([['t1', { body: 'Remember **Maslow**', highlights: [{ exact: 'explanation' }] }]]),
      questionsByTopic: new Map([
        ['t1', [{ type: 'mcq', prompt: 'Pick one', options: ['x', 'y'], correctOptionIndex: 1 }, { type: 'open', prompt: 'Explain', modelAnswer: 'Because' }]],
      ]),
      examQuestions: [{ text: 'Explain motivation', parts: [], outline: { keyTerms: [], points: [{ text: 'Point', source: 'slides 3' }] } }],
      options: { glossary: true, questions: true, answers: true, examQuestions: true, personal: true },
      generatedAt: new Date('2026-12-21'),
    });
    assert.match(md, /^# Organisational Behaviour\n/);
    assert.match(md, /exam date 2027-01-20/);
    assert.match(md, /## 1\. Motivation/);
    assert.match(md, /### My notes\n\nRemember \*\*Maslow\*\*/);
    assert.match(md, /\*\*Answer:\*\* B\) y/);
    assert.match(md, /\*\*Model answer:\*\* Because/);
    assert.match(md, /## Glossary/);
    assert.match(md, /## Exam questions — answer outlines/);
    assert.match(md, /- Point _\(slides 3\)_/);
    const noAnswers = buildSubjectMarkdown({
      subject: { name: 'S' },
      topics: [t],
      questionsByTopic: new Map([['t1', [{ type: 'mcq', prompt: 'Pick one', options: ['x', 'y'], correctOptionIndex: 1 }]]]),
      options: { glossary: false, questions: true, answers: false, examQuestions: false, personal: false },
    });
    assert.doesNotMatch(noAnswers, /Answer:/);
    assert.doesNotMatch(noAnswers, /Glossary/);
  });
});
