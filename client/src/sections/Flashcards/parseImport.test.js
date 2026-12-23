import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseFlashcardImport } from './parseImport.js';

describe('parseFlashcardImport', () => {
  it('parses Anki tab-separated text with comment headers and <br>', () => {
    const raw = '#separator:tab\n#html:true\nMitosis\tCell division<br>for growth\nMeiosis\tProduces gametes';
    const { cards, truncated } = parseFlashcardImport(raw);
    assert.equal(truncated, false);
    assert.deepEqual(cards, [
      { front: 'Mitosis', back: 'Cell division\nfor growth' },
      { front: 'Meiosis', back: 'Produces gametes' },
    ]);
  });

  it('parses CSV with quoted commas and skips header row', () => {
    const raw = 'Front,Back\n"Supply, demand","Market equilibrium"\nInflation,"Sustained rise in prices"';
    const { cards } = parseFlashcardImport(raw);
    assert.deepEqual(cards, [
      { front: 'Supply, demand', back: 'Market equilibrium' },
      { front: 'Inflation', back: 'Sustained rise in prices' },
    ]);
  });

  it('parses semicolon and :: separated pairs', () => {
    assert.deepEqual(parseFlashcardImport('ATP :: Energy currency\nDNA :: Genetic code').cards, [
      { front: 'ATP', back: 'Energy currency' },
      { front: 'DNA', back: 'Genetic code' },
    ]);
    assert.deepEqual(parseFlashcardImport('Osmosis ; Water diffusion').cards, [
      { front: 'Osmosis', back: 'Water diffusion' },
    ]);
  });

  it('caps at 200 cards and marks truncated', () => {
    const raw = Array.from({ length: 205 }, (_, i) => `Q${i}\tA${i}`).join('\n');
    const { cards, truncated } = parseFlashcardImport(raw);
    assert.equal(cards.length, 200);
    assert.equal(truncated, true);
  });
});
