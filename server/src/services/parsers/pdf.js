/**
 * PDF → text that keeps the author's structure. pdf.js gives every piece of text with its position and
 * font size; from that come lines, wrapped bullets and paragraphs, slide titles and headings.
 *
 * Slides (landscape pages): "--- Slide N ---", the title, then one line per bullet or paragraph (the same
 * format as pptx.js). Documents: "--- Page N ---", "## Heading", paragraphs separated by blank lines.
 */
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
// \uf000-\uf0ff: bullets of the Symbol and Wingdings fonts.
const BULLET_RE = /^\s*(?:[•▪●◦‣∙·○■□➢➤►▶✓✔→*–—\uf000-\uf0ff-]|o(?=\s+\p{Lu}))\s*(?=\S)/u;
const NUMBER_RE = /^\s*(?:\d{1,2}[.)]|\(?[a-zA-Z][).](?!\w))\s*(?=\S)/u;
const TERMINAL_RE = /[.!?…:;]["'”’)\]]?$/u;
const PAGE_NUMBER_RE = /^(?:(?:page|slide|puslapis|sayfa|səhifə)\s*)?[-–—(]?\s*\d{1,4}\s*(?:(?:\/|of|iš|из)\s*\d{1,4})?\s*[-–—)]?$/iu;
const MAX_PAGES = 1500;

const assets = () => {
  const dir = path.dirname(require.resolve('pdfjs-dist/package.json')).split(path.sep).join('/');
  return { standardFontDataUrl: `${dir}/standard_fonts/`, cMapUrl: `${dir}/cmaps/`, cMapPacked: true, wasmUrl: `${dir}/wasm/` };
};

export const openPdf = async (buffer, options = {}) => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return getDocument({ data: new Uint8Array(buffer), ...assets(), useSystemFonts: false, isEvalSupported: false, fontExtraProperties: true, verbosity: 0, ...options }).promise;
};

const letters = (s) => s.match(/\p{L}/gu)?.length ?? 0;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Text items in drawing order → visual lines { text, x, right, y (from the top), size, bold }. */
export const itemsToLines = (items, { height, styles = {} }) => {
  const lines = [];
  let line = null;
  const close = () => {
    if (line) {
      line.text = line.text.replace(/\s+/g, ' ').trim();
      if (line.text) lines.push(line);
    }
    line = null;
  };
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    const [a, b, c, d, x, y] = item.transform;
    if (item.str.trim() && Math.abs(b) > Math.abs(a) * 0.5) continue; // rotated text: axis labels, stamps
    const size = Math.hypot(c, d) || item.height || Math.abs(a);
    const top = height - y;
    if (item.str.trim()) {
      const sameLine = line && Math.abs(line.y - top) < Math.max(line.size, size) * 0.45 && x >= line.right - size * 1.2 && x - line.right < size * 4;
      if (!sameLine) {
        close();
        line = { text: '', x, right: x, y: top, size, chars: 0, bold: 0, sizes: new Map() };
      }
      const gap = x - line.right;
      if (line.text && gap > size * 0.16 && !/\s$/.test(line.text) && !/^\s/.test(item.str)) line.text += ' ';
      line.text += item.str;
      line.right = Math.max(line.right, x + item.width);
      const n = item.str.trim().length;
      line.chars += n;
      // The size most of the characters have: a big bullet or a superscript does not decide.
      const key = Math.round(size * 10) / 10;
      line.sizes.set(key, (line.sizes.get(key) ?? 0) + n);
      line.size = [...line.sizes].sort((p, q) => q[1] - p[1])[0][0];
      if (/bold|black|heavy|semibold/i.test(`${styles[item.fontName]?.name ?? ''}`)) line.bold += n;
    } else if (line && item.str) line.text += ' ';
    if (item.hasEOL && line && Math.abs(line.y - top) < line.size * 0.6) close();
  }
  close();
  return lines;
};

/** Lines at the same place of many pages (deck name, author, page number) are furniture. */
const findFurniture = (pages) => {
  const seen = new Map();
  const keyOf = (line) => `${line.text.toLowerCase().replace(/\d+/g, '#')}|${Math.round(line.y / 12)}`;
  for (const page of pages) for (const key of new Set(page.lines.map(keyOf))) seen.set(key, (seen.get(key) ?? 0) + 1);
  const enough = Math.max(3, pages.length * 0.2);
  return (line, page) =>
    PAGE_NUMBER_RE.test(line.text) ||
    (seen.get(keyOf(line)) >= enough && line.text.length <= 90 && (line.y > page.height * 0.82 || line.y < page.height * 0.12));
};

const join = (base, next) => {
  if (/\p{L}-$/u.test(base) && /^\p{Ll}/u.test(next)) return /-\p{L}+-$|(?:self|well|non|high|low|long|short|co|multi|cross|decision|work|life|based|day|post|pre|anti|semi|stakeholder)-$/iu.test(base) ? base + next : base.slice(0, -1) + next;
  if (/\p{L}[-‐–]$/u.test(base) && !/\s[-‐–]$/.test(base)) return base + next;
  return `${base} ${next}`;
};

const isBold = (line) => line.bold > line.chars * 0.6;

/** Is `line` the wrapped rest of `block`? */
const continues = (block, line, page) => {
  const last = block.last;
  const step = line.y - last.y;
  const size = Math.max(last.size, line.size);
  if (step <= size * 0.3 || step > size * 1.95) return false;
  if (Math.abs(last.size - line.size) > size * 0.13) return false;
  if (block.step && step > block.step * 1.3 + 1) return false;
  if (BULLET_RE.test(line.text) || (NUMBER_RE.test(line.text) && !/^\p{Ll}/u.test(line.text))) return false;
  const centred = Math.abs((line.x + line.right) / 2 - (block.x + block.right) / 2) < size * 0.8;
  if (step > size * 1.75 && TERMINAL_RE.test(last.text)) return false;
  const aligned = Math.abs(line.x - block.x) < size * 0.6 || Math.abs(line.x - block.textX) < size * 1.6;
  if (!aligned && !centred) return false;
  if (/^[\p{Ll}(]/u.test(line.text) || /(?:^|\s)\p{Lu}\.$/u.test(last.text)) return true; // "… by M. P." / "Follett"
  if (TERMINAL_RE.test(last.text) && /^\p{Lu}[^:.!?]{1,40}:\s/u.test(line.text)) return false; // "Reward: control over …"
  // Lines of one paragraph stand closer together than paragraphs do.
  const tight = page.steps?.get(Math.round(line.size));
  if (tight && step > tight * 1.22 && !/[,–-]$/.test(last.text)) return false;
  const caps = (s) => letters(s) >= 3 && !/\p{Ll}/u.test(s);
  if (caps(last.text) && caps(line.text) && !TERMINAL_RE.test(last.text)) return true;
  // "2. Decision" / "Intelligence": a numbered label in a narrow column.
  if (block.kind === 'number' && block.lineCount <= 2 && block.text.split(' ').length <= 4 && line.text.split(' ').length <= 4 && isBold(last) === isBold(line) && !TERMINAL_RE.test(last.text)) return true;
  if (isBold(last) !== isBold(line)) return false;
  if (/[,–-]$/.test(last.text) || /\b(?:of|the|and|or|to|in|for|with|a|an|on|by|from|that|as|at|is|are|ir|ve|və|и)$/i.test(last.text)) return true;
  if (TERMINAL_RE.test(last.text)) {
    // A new paragraph starts after a short last line; a full line goes on.
    return last.right - block.x > Math.max(block.right - block.x, page.width * 0.35) * 0.82 && !/:$/.test(last.text);
  }
  // Without a full stop: a line that ends well before the edge was not wrapped.
  const first = line.text.split(' ')[0].length * size * 0.5;
  return last.right + first > Math.max(block.right, block.x + page.width * 0.2) - size * 0.5 || (centred && (!aligned || last.text.split(' ').length >= 3));
};

/** The smallest line distance that occurs at least twice, for every font size. */
const lineSteps = (lines) => {
  const counts = new Map();
  for (let i = 1; i < lines.length; i += 1) {
    const [a, b] = [lines[i - 1], lines[i]];
    const step = b.y - a.y;
    if (Math.abs(a.size - b.size) > 0.6 || step < b.size * 0.8 || step > b.size * 2 || Math.abs(a.x - b.x) > b.size * 2) continue;
    const list = counts.get(Math.round(b.size)) ?? [];
    list.push(step);
    counts.set(Math.round(b.size), list);
  }
  const out = new Map();
  for (const [size, steps] of counts) {
    steps.sort((x, y) => x - y);
    const tight = steps.find((s, i) => steps[i + 1] !== undefined && steps[i + 1] - s < 1);
    if (tight) out.set(size, tight);
  }
  return out;
};

/** Lines → blocks: { text, kind: 'bullet'|'number'|'text', size, x, y }. */
export const linesToBlocks = (lines, page) => {
  const blocks = [];
  page = { ...page, steps: lineSteps(lines) };
  for (let line of lines) {
    const bare = line.text.replace(BULLET_RE, '');
    const glyphOnly = /^[•▪●◦‣∙·○■□➢➤►▶✓✔→\uf000-\uf0ff]$/u.test(line.text);
    const prev = blocks.at(-1);
    if (prev?.glyphOnly && Math.abs(prev.y - line.y) < line.size) {
      Object.assign(prev, { text: line.text, glyphOnly: false, textX: line.x, right: line.right, size: line.size, last: line });
      continue;
    }
    if (prev && !prev.glyphOnly && !glyphOnly && continues(prev, line, page)) {
      prev.step ??= line.y - prev.last.y;
      prev.text = join(prev.text, line.text);
      prev.right = Math.max(prev.right, line.right);
      prev.last = line;
      prev.lineCount += 1;
      continue;
    }
    const bullet = bare !== line.text && !/^[-–—]\s*\d/.test(line.text);
    const kind = bullet || glyphOnly ? 'bullet' : NUMBER_RE.test(line.text) ? 'number' : 'text';
    if (bullet) line = { ...line, text: bare };
    blocks.push({ text: line.text, kind, size: line.size, bold: isBold(line), x: line.x, textX: line.x + (bullet ? line.size * 0.9 : 0), right: line.right, y: line.y, last: line, lineCount: 1, glyphOnly });
  }
  return blocks.filter((block) => !block.glyphOnly && block.text.trim());
};

/** The biggest text in the upper half names the slide. */
const takeSlideTitle = (blocks, page) => {
  const body = median(blocks.flatMap((block) => Array(Math.min(20, Math.ceil(block.text.length / 10))).fill(block.size)));
  const candidates = blocks.filter((block) => block.kind !== 'bullet' && block.y < page.height * 0.5 && letters(block.text) >= 3 && block.text.length <= 160);
  const best = candidates.sort((a, b) => b.size - a.size || a.y - b.y)[0];
  if (!best || (best.size < body * 1.08 && blocks.length > 1 && best.y > page.height * 0.25)) return null;
  const parts = [best];
  // A title set as several boxes or lines of the same size, one under the other.
  for (const block of blocks.slice(blocks.indexOf(best) + 1)) {
    const last = parts.at(-1);
    if (block.kind === 'bullet' || Math.abs(block.size - best.size) > best.size * 0.06 || block.y - last.last.y > best.size * 1.7 || block.y <= last.y) break;
    if (parts.map((part) => part.text).join(' ').length + block.text.length > 140 || TERMINAL_RE.test(last.text)) break;
    if (best.size < body * 1.15) break;
    parts.push(block);
  }
  return parts;
};

/** Rows of a two-column table ("Ergonomics" | "Gilbreth – application of …") → "Ergonomics: Gilbreth …". */
const joinTableRows = (blocks) => {
  const isRow = (a, b) =>
    a && b && a.kind === 'text' && b.kind === 'text' && b.x > a.right && a.text.length <= 60 &&
    a.y - a.size <= b.last.y && b.y - b.size <= a.last.y;
  const out = [];
  for (let i = 0; i < blocks.length; ) {
    let end = i;
    while (isRow(blocks[end], blocks[end + 1]) && Math.abs(blocks[end].x - blocks[i].x) < 6 && Math.abs(blocks[end + 1].x - blocks[i + 1].x) < 6) end += 2;
    const third = blocks[i + 2];
    const threeColumns = third && third.x > blocks[i + 1].right && Math.abs(third.y - blocks[i].y) < third.size;
    const chars = (offset) => blocks.slice(i, end).reduce((n, block, k) => n + (k % 2 === offset ? block.text.length : 0), 0);
    if (end - i >= 6 && !threeColumns && chars(1) > chars(0) * 1.8) {
      for (let row = i; row < end; row += 2) {
        const [left, right] = [blocks[row], blocks[row + 1]];
        if (row === i && right.text.split(' ').length <= 2) continue; // the header row
        out.push({ ...left, kind: 'bullet', text: `${left.text.replace(/:$/, '')}: ${right.text}` });
      }
      i = end;
    } else {
      out.push(blocks[i]);
      i += 1;
    }
  }
  return out;
};

const slideText = (page, number) => {
  const blocks = linesToBlocks(page.lines, page);
  const title = takeSlideTitle(blocks, page);
  const rest = joinTableRows(title ? blocks.filter((block) => !title.includes(block)) : blocks);
  const lines = [`--- Slide ${number} ---`];
  if (title) lines.push(title.map((block) => block.text).reduce(join).replace(/[:.]$/, ''));
  else if (rest.length) lines.push(''); // no title: the first line must not become one
  rest.forEach((block, i) => {
    // "2. Decision Intelligence" above bullets introduces them.
    const introduces = block.kind !== 'bullet' && rest[i + 1]?.kind === 'bullet' && letters(block.text) >= 3 && block.text.split(' ').length <= 9 && !TERMINAL_RE.test(block.text);
    lines.push(block.kind === 'bullet' ? `• ${block.text}` : introduces ? `${block.text}:` : block.text);
  });
  return lines.join('\n');
};

const documentText = (pages) => {
  const sizes = new Map();
  for (const page of pages) for (const line of page.lines) sizes.set(Math.round(line.size * 2) / 2, (sizes.get(Math.round(line.size * 2) / 2) ?? 0) + line.text.length);
  const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const out = [];
  let list = false;
  pages.forEach((page, index) => {
    out.push('', `--- Page ${index + 1} ---`, '');
    list = false;
    for (const block of linesToBlocks(page.lines, page)) {
      const words = block.text.split(' ').length;
      const heading = block.kind !== 'bullet' && words <= 14 && block.text.length <= 110 && letters(block.text) >= 3 && !/[.,;:]$/.test(block.text) && (block.size >= body * 1.12 || (block.bold && block.lineCount === 1));
      if (heading) out.push('', `${block.size >= body * 1.35 ? '#' : '##'} ${block.text}`, '');
      else if (block.kind === 'text') out.push('', block.text, '');
      else {
        if (!list) out.push('');
        out.push(block.kind === 'bullet' ? `• ${block.text}` : block.text);
      }
      list = !heading && block.kind !== 'text';
    }
  });
  return out.join('\n');
};

/** Pages with their lines, furniture removed. */
export const readPages = async (doc) => {
  const pages = [];
  for (let number = 1; number <= Math.min(doc.numPages, MAX_PAGES); number += 1) {
    const page = await doc.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    // Loads the fonts: their names say which text is bold (a heading of a document). Slides show their
    // titles by size, and reading all their pictures would take seconds.
    if (height > width) await page.getOperatorList();
    const styles = {};
    for (const name of Object.keys(content.styles ?? {})) {
      try {
        styles[name] = { name: page.commonObjs.has(name) ? page.commonObjs.get(name)?.name : '' };
      } catch {
        // font not loaded: no weight information
      }
    }
    pages.push({ width, height, lines: itemsToLines(content.items, { height, styles }) });
    page.cleanup();
  }
  const isFurniture = findFurniture(pages);
  for (const page of pages) page.lines = page.lines.filter((line) => !isFurniture(line, page));
  return pages;
};

export const pagesToText = (pages) => {
  if (!pages.some((page) => page.lines.length)) return '';
  const landscape = pages.filter((page) => page.width > page.height * 1.15).length;
  if (landscape >= pages.length / 2) return pages.map((page, index) => slideText(page, index + 1)).join('\n\n');
  return documentText(pages);
};

export const parsePdf = async (filePath) => {
  const doc = await openPdf(await fs.readFile(filePath));
  try {
    return { text: pagesToText(await readPages(doc)), pageCount: doc.numPages };
  } finally {
    await doc.loadingTask.destroy();
  }
};
