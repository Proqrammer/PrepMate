/**
 * Where a statement of the notes comes from (file and slide or page). The server stores a short hash
 * of the beginning of each statement (server/src/services/local/sourceKey.js), so notes stay plain text.
 */
const KEY_CHARS = 60;

export function sourceHash(text) {
  const key = String(text ?? '')
    .replace(/\*\*/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, KEY_CHARS);
  if (!key) return '';
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (let i = 0; i < key.length; i += 1) {
    a = Math.imul(a ^ key.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ key.charCodeAt(i), 0x5bd1e995);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** topic.sources → { find(text) → { material, name, number } | null, files: [{ material, name, numbers }] } */
export function sourceIndex(sources) {
  const files = (sources?.files ?? []).map((file) => ({ ...file, numbers: new Set() }));
  const byHash = new Map();
  for (const item of sources?.items ?? []) {
    const [hash, fileIndex, number] = item.split('.');
    const file = files[Number(fileIndex)];
    if (!file) continue;
    if (number) file.numbers.add(Number(number));
    byHash.set(hash, { material: file.material, name: file.name, number: number ? Number(number) : null });
  }
  return {
    find: (text) => byHash.get(sourceHash(text)) ?? null,
    files: files.map((file) => ({ ...file, numbers: [...file.numbers].sort((a, b) => a - b) })),
  };
}

/** [1,2,3,7] → "1–3, 7" */
export function numberRanges(numbers) {
  const ranges = [];
  for (const n of numbers) {
    const last = ranges.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else ranges.push([n, n]);
  }
  return ranges.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)).join(', ');
}

const textOf = (node) => (node.type === 'text' ? node.value : (node.children ?? []).map(textOf).join(''));
const sameSource = (a, b) => a && b && a.material === b.material && a.number === b.number;

/**
 * rehype plugin: adds a small mark with the slide or page number after a paragraph or list item. When
 * several in a row come from the same slide, only the last one gets it. The number is a data attribute
 * shown by CSS, so the text of the notes (highlights, read-aloud) does not change.
 * `describe(source)` → { label, clickable }.
 */
export function rehypeSources({ find, describe, className } = {}) {
  return (tree) => {
    const blocks = [];
    const visit = (node) => {
      for (const child of node.children ?? []) {
        if (child.type !== 'element') continue;
        const hasBlocks = (child.children ?? []).some((c) => ['p', 'ul', 'ol'].includes(c.tagName));
        if ((child.tagName === 'p' || child.tagName === 'li') && !hasBlocks) blocks.push({ node: child, source: find(textOf(child).trim()) });
        else visit(child);
      }
    };
    visit(tree);
    blocks.forEach(({ node, source }, i) => {
      if (!source?.number || sameSource(source, blocks[i + 1]?.source)) return;
      const { label, clickable } = describe(source);
      node.children.push({
        type: 'element',
        tagName: clickable ? 'button' : 'span',
        properties: {
          ...(clickable ? { type: 'button' } : { role: 'img' }),
          className: [className],
          ariaLabel: label,
          title: label,
          dataNumber: String(source.number),
          dataSource: `${source.material}:${source.number}`,
        },
        children: [],
      });
    });
  };
}
