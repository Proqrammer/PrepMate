import fs from 'node:fs/promises';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { assertZipWithinLimits, createReadBudget, isXmlPart, readZipEntryText } from './zipGuard.js';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const decodeEntities = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });

const clean = (s) => decodeEntities(s).replace(/\s+/g, ' ').trim();

/**
 * Converts mammoth's (simple, generated) HTML to plain text that keeps the document's structure:
 * one paragraph per block, list items as "- item" / "1. item", and every table row on one line
 * with its cells separated by " | " (instead of one cell per line, which reads like a run of
 * one-word headings). Exported for tests.
 */
export const htmlToText = (html) => {
  const blocks = [];
  const lists = []; // stack of { ordered, n, id }
  let listCount = 0;
  let text = '';
  let row = null; // cells of the current table row
  let cell = null;
  const flushText = () => {
    const t = clean(text);
    text = '';
    if (!t) return;
    if (cell !== null) {
      cell.push(t);
      return;
    }
    const list = lists.at(-1);
    if (list) {
      list.n += 1;
      blocks.push({ text: `${'  '.repeat(lists.length - 1)}${list.ordered ? `${list.n}.` : '-'} ${t}`, item: list.id });
    } else {
      blocks.push({ text: t, item: false });
    }
  };
  for (const m of String(html).matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>|([^<]+)/gi)) {
    if (m[4] !== undefined) {
      text += m[4];
      continue;
    }
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    if (tag === 'br') {
      text += ' ';
      continue;
    }
    if (tag === 'ul' || tag === 'ol') {
      flushText();
      if (closing) lists.pop();
      else lists.push({ ordered: tag === 'ol', n: 0, id: lists.length ? lists[0].id : (listCount += 1) });
      continue;
    }
    if (tag === 'table') {
      flushText();
      continue;
    }
    if (tag === 'tr') {
      flushText();
      if (!closing) row = [];
      else if (row) {
        const cells = row.filter(Boolean);
        if (cells.length) blocks.push({ text: cells.length === 1 ? cells[0] : cells.join(' | '), item: false, table: true });
        row = null;
      }
      continue;
    }
    if (tag === 'td' || tag === 'th') {
      if (!closing) {
        flushText();
        cell = [];
      } else if (cell !== null) {
        flushText();
        if (row) row.push(cell.join(' '));
        cell = null;
      }
      continue;
    }
    if (/^(?:p|h[1-6]|li|div|blockquote)$/.test(tag)) flushText();
  }
  flushText();
  // Paragraphs are separated by a blank line; consecutive list items and table rows stay
  // together so they are read as one list / one table.
  let out = '';
  blocks.forEach((b, i) => {
    const prev = blocks[i - 1];
    if (i > 0) out += (b.item && b.item === prev.item) || (b.table && prev.table) ? '\n' : '\n\n';
    out += b.text;
  });
  return out;
};

export const parseDocx = async (filePath) => {
  const buffer = await fs.readFile(filePath);
  const zip = await JSZip.loadAsync(buffer);
  assertZipWithinLimits(zip);
  const budget = createReadBudget();
  // Verify actual inflated size of XML parts (central-directory headers can lie).
  for (const file of Object.values(zip.files)) {
    if (!file.dir && isXmlPart(file.name)) await readZipEntryText(file, budget);
  }
  const result = await mammoth.convertToHtml(
    { buffer },
    { convertImage: mammoth.images.imgElement(() => ({ src: '' })), ignoreEmptyParagraphs: true },
  );
  return { text: htmlToText(result.value), pageCount: null };
};
