import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { figurePages } from '../../src/services/parsers/pages.js';
import { itemsToLines } from '../../src/services/parsers/pdf.js';
import { sourceHash } from '../../src/services/local/sourceKey.js';
import { isNoiseLine } from '../../src/services/local/structure.js';

describe('source of a statement', () => {
  test('the hash is the one the client computes', () => {
    // The same value is checked in client/src/utils/sources.test.js.
    assert.equal(sourceHash('A system is a set of parts.'), '55bfdj1lygtlz');
    assert.equal(sourceHash('**System:** a set of parts'), sourceHash('system a set of parts'));
    assert.equal(sourceHash(' … '), '');
  });
});

describe('slides with a figure', () => {
  const page = (number, images = [], shapes = 1) => ({ number, images, shapes });
  const background = { key: 'template', share: 0.4 };

  test('a picture repeated on several slides belongs to the template', () => {
    const pages = [1, 2, 3, 4].map((n) => page(n, [background]));
    pages[2].images.push({ key: 'diagram', share: 0.3 });
    assert.deepEqual(figurePages(pages), [3]);
  });

  test('small icons are not figures, drawn diagrams are', () => {
    const pages = [page(1, [{ key: 'icon', share: 0.02 }]), page(2), page(3, [], 40), page(4)];
    assert.deepEqual(figurePages(pages), [3]);
    assert.deepEqual(figurePages([]), []);
  });
});

describe('lines of a PDF page', () => {
  const item = (str, x, y, width) => ({ str, width, height: 12, transform: [12, 0, 0, 12, x, y], fontName: 'f', hasEOL: false });

  test('pieces of one line are joined with a space only where there is a gap', () => {
    const lines = itemsToLines([item('Organi', 50, 700, 36), item('sation', 86, 700, 36), item('culture', 128, 700, 42), item('Second line', 50, 680, 66)], {
      height: 800,
    });
    assert.deepEqual(lines.map((line) => line.text), ['Organisation culture', 'Second line']);
  });
});

describe('lines that are not course content', () => {
  test('contacts, links, template fields and references are noise', () => {
    for (const line of [
      'someone@example.org',
      'https://example.org/page',
      'Thank you for your attention',
      'Click to add title',
      'Yeager, D. S. (2020). Learning. https://doi.org/10.1000/1',
    ]) {
      assert.equal(isNoiseLine(line), true, line);
    }
  });

  test('ordinary statements are kept', () => {
    for (const line of ['A system is a set of connected parts.', 'Theory X assumes that people avoid work.', '- Feedback changes behaviour']) {
      assert.equal(isNoiseLine(line), false, line);
    }
  });
});
