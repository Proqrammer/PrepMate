/**
 * R3-B read-aloud: marks the sentence being read (and its current word) in the page with the CSS
 * Custom Highlight API (Chrome/Edge 105+, Safari 17.2+, Firefox 140+). It paints ranges without
 * changing the DOM, so it does not interfere with React or the student's own highlights. Browsers
 * without it still get the "now reading" caption in the player.
 *
 * Matching ignores everything but letters and digits, so Markdown that was stripped for speech
 * ("Rare." from a list item "Rare") still finds the rendered text.
 */
export const SENTENCE_HIGHLIGHT = 'pm-read-sentence';
export const WORD_HIGHLIGHT = 'pm-read-word';

const ALNUM = /[\p{L}\p{N}]/u;
export const highlightSupported = () => typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function';

/** Letters/digits of `text`, lower-cased, with the offset of each in the original string. */
export function alnumIndex(text) {
  let flat = '';
  const offsets = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ALNUM.test(ch)) {
      flat += ch.toLowerCase();
      offsets.push(i);
    }
  }
  return { flat, offsets };
}

/** Text nodes under `root` (skipping [data-read-aloud-skip]) flattened to letters/digits with node positions. */
function indexDom(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node.parentElement?.closest('[data-read-aloud-skip]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  let flat = '';
  const positions = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const data = node.data;
    for (let i = 0; i < data.length; i += 1) {
      if (ALNUM.test(data[i])) {
        flat += data[i].toLowerCase();
        positions.push([node, i]);
      }
    }
  }
  return { flat, positions };
}

const rangeFor = (positions, start, length) => {
  const first = positions[start];
  const last = positions[start + length - 1];
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStart(first[0], first[1]);
  range.setEnd(last[0], last[1] + 1);
  return range;
};

/**
 * Highlights `text` inside `root`; `word` = { charIndex, charLength } within `text` (optional).
 * `cursor` ({ value }) keeps the reading position so repeated sentences are found in order.
 * Returns the sentence range (or null).
 */
export function highlightText(root, text, { word, cursor } = {}) {
  clearHighlights();
  if (!root || !text || !highlightSupported()) return null;
  const needle = alnumIndex(text);
  if (!needle.flat) return null;
  const dom = indexDom(root);
  let at = dom.flat.indexOf(needle.flat, cursor?.value ?? 0);
  if (at === -1) at = dom.flat.indexOf(needle.flat);
  if (at === -1) return null;
  if (cursor) cursor.value = at;
  const sentence = rangeFor(dom.positions, at, needle.flat.length);
  if (!sentence) return null;
  CSS.highlights.set(SENTENCE_HIGHLIGHT, new Highlight(sentence));
  if (word?.charLength) {
    const before = needle.offsets.filter((offset) => offset < word.charIndex).length;
    const inside = needle.offsets.filter((offset) => offset >= word.charIndex && offset < word.charIndex + word.charLength).length;
    const wordRange = inside ? rangeFor(dom.positions, at + before, inside) : null;
    if (wordRange) CSS.highlights.set(WORD_HIGHLIGHT, new Highlight(wordRange));
  }
  return sentence;
}

export function clearHighlights() {
  if (!highlightSupported()) return;
  CSS.highlights.delete(SENTENCE_HIGHLIGHT);
  CSS.highlights.delete(WORD_HIGHLIGHT);
}
