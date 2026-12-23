import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { assertZipWithinLimits, createReadBudget, readZipEntryText } from './zipGuard.js';

const SLIDE_PATH = /^ppt\/slides\/slide(\d+)\.xml$/;
const NOTES_REL_TYPE = /\/notesSlide$/;

const decodeEntities = (value) =>
  value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, entity) => {
    const lower = entity.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    const codePoint = lower.startsWith('#x') ? Number.parseInt(lower.slice(2), 16) : Number.parseInt(lower.slice(1), 10);
    return Number.isFinite(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
  });

/**
 * Calls onTag for every complete tag in `xml`, in order, in a single linear pass (indexOf only,
 * no backtracking regexes, so malformed or hostile XML cannot cause quadratic work).
 * onTag(name, { closing, selfClosing, raw, start, end }) where start/end delimit the tag.
 */
export const forEachTag = (xml, onTag) => {
  let position = 0;
  for (;;) {
    const lt = xml.indexOf('<', position);
    if (lt === -1) return;
    const gt = xml.indexOf('>', lt + 1);
    if (gt === -1) return; // no further complete tag
    const raw = xml.slice(lt + 1, gt);
    const closing = raw.startsWith('/');
    const selfClosing = !closing && raw.endsWith('/');
    const body = closing ? raw.slice(1) : raw;
    let nameEnd = 0;
    while (nameEnd < body.length && !/[\s/]/.test(body[nameEnd])) nameEnd += 1;
    onTag(body.slice(0, nameEnd), { closing, selfClosing, raw, start: lt, end: gt + 1 });
    position = gt + 1;
  }
};

/**
 * Extracts visible text from DrawingML XML: one line per <a:p> paragraph, text runs joined,
 * <a:br/> as line breaks. Field elements (<a:fld>, e.g. slide numbers) are skipped.
 * Linear time: a single pass over the tags (an unclosed paragraph at the end is ignored).
 */
export const extractDrawingText = (xml) => {
  const lines = [];
  let parts = null; // non-null while inside <a:p>
  let fieldDepth = 0;
  let textStart = -1; // index after an open <a:t>, or -1

  forEachTag(xml, (name, { closing, selfClosing, start, end }) => {
    if (name === 'a:fld') {
      if (closing) fieldDepth = Math.max(0, fieldDepth - 1);
      else if (!selfClosing) fieldDepth += 1;
      textStart = -1;
      return;
    }
    if (name === 'a:p') {
      if (closing) {
        if (parts && fieldDepth === 0) {
          const line = parts.join('').trim();
          if (line) lines.push(line);
        }
        parts = null;
      } else {
        parts = selfClosing ? null : [];
      }
      textStart = -1;
      return;
    }
    if (name === 'a:t') {
      if (closing) {
        if (textStart !== -1 && parts && fieldDepth === 0) parts.push(decodeEntities(xml.slice(textStart, start)));
        textStart = -1;
      } else {
        textStart = selfClosing ? -1 : end;
      }
      return;
    }
    if (name === 'a:br' && !closing && parts && fieldDepth === 0) parts.push('\n');
  });
  return lines.join('\n');
};

/** Value of attribute `name` in a raw tag, without regex backtracking. */
export const attributeOf = (rawTag, name) => {
  const needle = `${name}="`;
  let from = 0;
  for (;;) {
    const at = rawTag.indexOf(needle, from);
    if (at === -1) return null;
    if (at === 0 || /\s/.test(rawTag[at - 1])) {
      const valueStart = at + needle.length;
      const valueEnd = rawTag.indexOf('"', valueStart);
      return valueEnd === -1 ? null : rawTag.slice(valueStart, valueEnd);
    }
    from = at + needle.length;
  }
};

const resolveSlideTarget = (target) => {
  const clean = target.startsWith('/') ? target.slice(1) : path.posix.join('ppt/slides', target);
  const normalized = path.posix.normalize(clean);
  return normalized.startsWith('..') ? null : normalized;
};

/** Finds the notes slide referenced by a slide's relationships file, if any. */
const findNotesPath = async (zip, slideNumber, budget) => {
  const relsFile = zip.file(`ppt/slides/_rels/slide${slideNumber}.xml.rels`);
  if (!relsFile) return null;
  const rels = await readZipEntryText(relsFile, budget);
  let notesPath = null;
  forEachTag(rels, (name, { closing, raw }) => {
    if (notesPath || closing || name !== 'Relationship') return;
    const type = attributeOf(raw, 'Type') || '';
    const target = attributeOf(raw, 'Target');
    if (target && NOTES_REL_TYPE.test(type)) {
      notesPath = resolveSlideTarget(target);
    }
  });
  return notesPath;
};

export const parsePptx = async (filePath) => {
  const buffer = await fs.readFile(filePath);
  const zip = await JSZip.loadAsync(buffer);
  assertZipWithinLimits(zip);
  const budget = createReadBudget();

  const slideNumbers = Object.keys(zip.files)
    .map((name) => SLIDE_PATH.exec(name)?.[1])
    .filter(Boolean)
    .sort((a, b) => Number(a) - Number(b));

  const sections = [];
  for (const [index, slideNumber] of slideNumbers.entries()) {
    const slideXml = await readZipEntryText(zip.file(`ppt/slides/slide${slideNumber}.xml`), budget);
    const parts = [`--- Slide ${index + 1} ---`];
    const slideText = extractDrawingText(slideXml);
    if (slideText) parts.push(slideText);

    const notesPath = await findNotesPath(zip, slideNumber, budget);
    const notesFile = notesPath ? zip.file(notesPath) : null;
    if (notesFile) {
      const notesText = extractDrawingText(await readZipEntryText(notesFile, budget));
      if (notesText) parts.push(`Notes:\n${notesText}`);
    }
    sections.push(parts.join('\n'));
  }

  const hasContent = sections.some((section) => section.includes('\n'));
  return { text: hasContent ? sections.join('\n\n') : '', pageCount: slideNumbers.length };
};
