import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { escapeRegex, makeSnippet, queryTerms } from '../../src/services/search.service.js';
import { splitGluedTitle } from '../../src/services/examQuestions/engine.js';

describe('search helpers', () => {
  it('escapes every regex metacharacter so user input is matched literally', () => {
    for (const raw of ['(.*', '[a-z]+', 'a|b', '\\d', '^$', '{2,}', 'x?y*']) {
      const re = new RegExp(escapeRegex(raw), 'iu');
      assert.ok(re.test(`before ${raw} after`), raw);
      assert.ok(!re.test('something else entirely'), raw);
    }
  });

  it('turns a query into unique content terms with stem prefixes', () => {
    const terms = queryTerms('What is the motivation of the employees? Motivation!');
    assert.deepEqual(
      terms.map((t) => t.word),
      ['motivation', 'employees'],
    );
    assert.equal(terms[0].pattern, 'motiv');
    assert.deepEqual(queryTerms('is the').map((t) => t.word), ['is', 'the']);
    assert.equal(queryTerms('a b').length, 0);
    assert.ok(queryTerms('one two three four five six seven eight nine ten').length <= 8);
  });

  it('cuts a snippet around the matches and shifts the highlight ranges', () => {
    const text = `${'Intro words here. '.repeat(20)}The hygiene factors prevent dissatisfaction. ${'More text follows. '.repeat(20)}`;
    const start = text.indexOf('hygiene');
    const { text: snippet, highlights } = makeSnippet(text, [[start, start + 7]]);
    assert.ok(snippet.startsWith('…') && snippet.endsWith('…'));
    assert.ok(snippet.length <= 200);
    assert.equal(snippet.slice(highlights[0][0], highlights[0][1]), 'hygiene');
    assert.deepEqual(makeSnippet('short text', [[0, 5]]), { text: 'short text', highlights: [[0, 5]] });
  });

  it('separates slide titles glued to the first sentence (PDF)', () => {
    assert.equal(
      splitGluedTitle('Katz & Kahn Open Systems Model Organizations are perceived as open systems.'),
      'Katz & Kahn Open Systems Model: Organizations are perceived as open systems.',
    );
    assert.equal(splitGluedTitle('Systems theory Systems theory is a framework.'), 'Systems theory is a framework.');
    assert.equal(splitGluedTitle('Frederick Herzberg distinguished hygiene factors.'), 'Frederick Herzberg distinguished hygiene factors.');
    assert.equal(splitGluedTitle('John Maeda, Head of Design at Automattic said so.'), 'John Maeda, Head of Design at Automattic said so.');
  });
});
