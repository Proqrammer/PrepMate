/**
 * Text-quote anchors for highlights (feature #5): a highlight is stored as the selected text
 * (`exact`) plus up to 32 characters before (`prefix`) and after (`suffix`). It is found again by
 * searching the rendered text, so it survives edits elsewhere in the explanation.
 */
export const CONTEXT_CHARS = 32;

/** Text offsets of a DOM Range inside `root` (concatenated text nodes = root.textContent). */
export function rangeToOffsets(root, range) {
  const offsetOf = (container, offset) => {
    if (container.nodeType !== Node.TEXT_NODE) {
      // Element boundary: count the text before the child at `offset`.
      const probe = document.createRange();
      probe.selectNodeContents(root);
      probe.setEnd(container, offset);
      return probe.toString().length;
    }
    let total = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node === container) return total + offset;
      total += node.nodeValue.length;
    }
    return -1;
  };
  const start = offsetOf(range.startContainer, range.startOffset);
  const end = offsetOf(range.endContainer, range.endOffset);
  return start >= 0 && end > start ? { start, end } : null;
}

/** Builds { exact, prefix, suffix } for a text range, trimming whitespace at the edges. */
export function createAnchor(text, start, end) {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(text[s])) s += 1;
  while (e > s && /\s/.test(text[e - 1])) e -= 1;
  if (e <= s) return null;
  return {
    exact: text.slice(s, e).slice(0, 2000),
    prefix: text.slice(Math.max(0, s - CONTEXT_CHARS), s),
    suffix: text.slice(e, e + CONTEXT_CHARS),
  };
}

const commonSuffixLength = (a, b) => {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1;
  return n;
};
const commonPrefixLength = (a, b) => {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  return n;
};

/** Collapses whitespace and remembers where each collapsed character came from. */
function squashWithMap(text) {
  let out = '';
  const map = [];
  let space = false;
  for (let i = 0; i < text.length; i += 1) {
    if (/\s/.test(text[i])) {
      if (!space && out.length) {
        out += ' ';
        map.push(i);
      }
      space = true;
    } else {
      out += text[i];
      map.push(i);
      space = false;
    }
  }
  return { out, map };
}

/**
 * Finds an anchor in `text`: every occurrence of `exact` is scored by how much of the prefix and
 * suffix still matches. Falls back to a whitespace-insensitive search.
 * @returns {{ start: number, end: number } | null}
 */
export function findAnchor(text, { exact, prefix = '', suffix = '' }) {
  if (!exact) return null;
  const best = (haystack, needle, pre, post) => {
    let found = null;
    let bestScore = -1;
    for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
      const score =
        commonSuffixLength(haystack.slice(Math.max(0, at - pre.length), at), pre) +
        commonPrefixLength(haystack.slice(at + needle.length, at + needle.length + post.length), post);
      if (score > bestScore) {
        bestScore = score;
        found = at;
      }
    }
    return found;
  };
  const direct = best(text, exact, prefix, suffix);
  if (direct !== null) return { start: direct, end: direct + exact.length };

  const { out, map } = squashWithMap(text);
  const needle = squashWithMap(exact).out.trim();
  if (!needle) return null;
  const at = best(out, needle, squashWithMap(prefix).out, squashWithMap(suffix).out);
  if (at === null) return null;
  return { start: map[at], end: map[at + needle.length - 1] + 1 };
}

/**
 * rehype plugin: wraps each highlight's text in <mark data-highlight-id data-color> elements by
 * splitting text nodes (a highlight crossing bold text or links becomes several marks).
 * `onResolve(foundIds)` reports which highlights were found.
 */
export function rehypeHighlights({ highlights = [], onResolve } = {}) {
  return (tree) => {
    const textNodes = [];
    let total = 0;
    const collect = (node, parent) => {
      if (node.type === 'text') {
        textNodes.push({ node, parent, start: total, end: total + node.value.length });
        total += node.value.length;
        return;
      }
      for (const child of node.children ?? []) collect(child, node);
    };
    collect(tree, null);
    const text = textNodes.map((t) => t.node.value).join('');

    const ranges = [];
    const found = [];
    for (const h of highlights) {
      const range = findAnchor(text, h);
      if (range) {
        ranges.push({ ...range, id: h.id, color: h.color });
        found.push(h.id);
      }
    }
    onResolve?.(found);
    if (!ranges.length) return;

    for (const entry of textNodes) {
      const cuts = new Set([0, entry.node.value.length]);
      const covering = ranges.filter((r) => r.start < entry.end && r.end > entry.start);
      if (!covering.length || !entry.parent) continue;
      for (const r of covering) {
        cuts.add(Math.max(0, r.start - entry.start));
        cuts.add(Math.min(entry.node.value.length, r.end - entry.start));
      }
      const points = [...cuts].sort((a, b) => a - b);
      const pieces = [];
      for (let i = 0; i < points.length - 1; i += 1) {
        const value = entry.node.value.slice(points[i], points[i + 1]);
        if (!value) continue;
        const absStart = entry.start + points[i];
        // Innermost (latest) highlight wins when highlights overlap.
        const owner = [...covering].reverse().find((r) => r.start <= absStart && r.end > absStart);
        pieces.push(
          owner
            ? {
                type: 'element',
                tagName: 'mark',
                properties: { dataHighlightId: owner.id, dataColor: owner.color },
                children: [{ type: 'text', value }],
              }
            : { type: 'text', value },
        );
      }
      const index = entry.parent.children.indexOf(entry.node);
      if (index >= 0) entry.parent.children.splice(index, 1, ...pieces);
    }
  };
}
