import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyTranslation, isRunActive, runPercent, termLabel } from './localAi.js';
import { loadLanguage } from '../i18n/core.js';

await loadLanguage('en'); // the texts checked below

const topic = {
  id: 't1',
  title: 'Motivation',
  summary: 'Why people work.',
  explanation: '## Overview\n\nNeeds drive behaviour.',
  keyPoints: ['Needs drive behaviour.', 'Rewards matter.'],
  keyTerms: [{ term: 'Motivation', definition: 'The drive to act.' }],
};

describe('local-AI helpers', () => {
  it('shows translated text and keeps the English term in parentheses', () => {
    const shown = applyTranslation(topic, {
      has: { text: true, terms: true },
      stale: { text: false, terms: false },
      title: 'Motivasiya',
      summary: 'İnsanlar niyə işləyir.',
      explanation: '## Ümumi baxış\n\nEhtiyaclar davranışı idarə edir.',
      keyPoints: ['Ehtiyaclar davranışı idarə edir.', 'Mükafatlar vacibdir.'],
      keyTerms: [{ term: 'Motivation', translatedTerm: 'motivasiya', definition: 'Hərəkət etmək istəyi.' }],
    });
    assert.equal(shown.title, 'Motivasiya');
    assert.equal(shown.translated, true);
    assert.deepEqual(shown.keyTerms, [{ term: 'motivasiya (Motivation)', definition: 'Hərəkət etmək istəyi.' }]);
    assert.equal(topic.title, 'Motivation', 'the original topic object is not changed');
  });

  it('falls back to the original when lists no longer match or nothing is translated', () => {
    const shown = applyTranslation(topic, { has: { text: true }, stale: { text: true }, title: 'X', keyPoints: ['only one'] });
    assert.deepEqual(shown.keyPoints, topic.keyPoints);
    assert.equal(shown.translationStale, true);
    assert.equal(applyTranslation(topic, null), topic);
    assert.equal(applyTranslation(topic, { has: { simple: true } }), topic);
  });

  it('run helpers', () => {
    assert.equal(isRunActive({ status: 'running' }), true);
    assert.equal(isRunActive({ status: 'skipped' }), false);
    assert.equal(runPercent({ done: 3, total: 12 }), 25);
    assert.equal(runPercent({ done: 0, total: 0 }), null);
    assert.equal(termLabel({ term: 'SWOT', translatedTerm: '' }), 'SWOT');
  });
});
