import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findPauses, readWav, wordTimes } from './timing.js';

const RATE = 8000;
/** [seconds, loud?] parts → samples */
const sound = (...parts) =>
  Float32Array.from(parts.flatMap(([seconds, loud]) => Array.from({ length: Math.round(seconds * RATE) }, (_, i) => (loud ? 0.3 * Math.sin(i / 3) : 0))));

describe('word times', () => {
  it('finds the pauses, but not the short gaps inside words', () => {
    const pauses = findPauses(sound([0.5, true], [0.04, false], [0.5, true], [0.3, false], [0.5, true]), RATE);
    assert.equal(pauses.length, 1);
    assert.ok(Math.abs(pauses[0].from - 1.04) < 0.02 && Math.abs(pauses[0].to - 1.34) < 0.02);
  });

  it('puts a pause at the comma and shares the rest by length', () => {
    const text = 'Plans fail, because people change';
    const words = wordTimes({ samples: sound([0.05, false], [0.8, true], [0.4, false], [1.6, true], [0.28, false]), rate: RATE }, text);
    assert.deepEqual(words.map((word) => text.slice(word.charIndex, word.charIndex + word.charLength)), ['Plans', 'fail', 'because', 'people', 'change']);
    assert.ok(Math.abs(words[2].start - 1.25) < 0.03, `"because" starts after the pause: ${words[2].start}`);
    assert.ok(words[1].start > 0.3 && words[1].start < 0.7);
    assert.ok(words.every((word, i) => i === 0 || word.start > words[i - 1].start));
    assert.ok(words.at(-1).start < 2.85);
  });

  it('more pauses than gaps, or no words, is fine', () => {
    assert.equal(wordTimes({ samples: sound([0.4, true], [0.2, false], [0.4, true], [0.2, false], [0.4, true]), rate: RATE }, 'Organisation').length, 1);
    assert.deepEqual(wordTimes({ samples: sound([0.4, true]), rate: RATE }, '…'), []);
  });

  it('only reads mono 16-bit PCM', () => {
    assert.equal(readWav(new ArrayBuffer(100)), null);
  });
});
