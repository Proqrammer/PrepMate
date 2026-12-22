/**
 * Recovers the author's structure from extracted text: material boundaries
 * ("=== Material: name ==="), slides ("--- Slide N ---" + speaker "Notes:"), headings
 * (Markdown, numbered "2.1 …", ALL CAPS, Title Case, short isolated lines), bullets and
 * paragraphs. Repairs PDF line breaks (hyphenation, wrapped lines, page breaks inside a
 * sentence) and removes page furniture (page numbers, repeated headers/footers).
 */
import { BULLET_RE, NUMBERED_RE, capitalize, looksLikeNotes, normalizeRaw, repairNoteText, squash, stripBullet, wordCount } from './text.js';

const SLIDE_RE = /^-{2,}\s*Slide\s+(\d+)\s*-{2,}$/i;
const PAGE_RE = /^-{2,}\s*Page\s+(\d+)\s*-{2,}$/i;
const NOTES_RE = /^Notes:$/i;
const MATERIAL_RE = /^={2,}\s*Material:\s*(.*?)\s*(?:\(continued\))?\s*={2,}$/;
const MD_HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/;
const NUM_HEADING_RE = /^((?:\d{1,2}\.)*\d{1,2})\.?\s+(?=[\p{Lu}"“'])(.+)$/u;
const ROMAN_HEADING_RE = /^([IVX]{1,4})[.)]\s+(?=\p{Lu})(.+)$/u;
/** "Task. Diagnose Before You Lead" → "Diagnose Before You Lead" */
const TITLE_LABEL_RE = /^(?:task|activity|exercise|case|case study|discussion)\s*\d*\s*[.:–—-]\s+(?=\p{L})/iu;
const LABEL_HEADING_RE =
  /^(?:chapter|lecture|part|section|topic|unit|week|module|session|theme|paskaita|skyrius|tema|глава|лекция|тема|раздел|bölüm|ders|konu|mövzu|fəsil|kapitel|vorlesung|chapitre|cours|capítulo|lección|rozdział|wykład)\b/iu;
const PAGE_NUMBER_RE =
  /^(?:(?:page|p\.|seite|puslapis|psl\.|стр\.?|страница|sayfa|səhifə|página|strona)\s*)?[-–—(]?\s*\d{1,4}\s*(?:(?:\/|of|из|iš|von|de|z)\s*\d{1,4})?\s*[-–—)]?$/iu;
const TERMINAL_RE = /[.!?。！？]["'”’)\]]?$/u;
const SMALL_END_RE = /\b(?:of|the|and|or|to|in|for|with|a|an|on|by|from|that|which|as|at|is|are)$/i;
const SMALL_WORDS = new Set('a an and as at but by for from in into nor of on or per the to vs via with is are its their'.split(' '));

/** Removes Markdown emphasis, inline code and links, keeping the text. */
export const stripMarkdown = (s) =>
  squash(
    String(s)
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__)(.+?)\1/g, '$2')
      .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
      .replace(/`([^`]+)`/g, '$1'),
  );

const lettersOf = (s) => s.match(/\p{L}/gu)?.length ?? 0;

const pipeCount = (s) => (String(s).match(/\s\|\s|^\||\|$/g) ?? []).length;
/** A table row ("a | b | c", Markdown "| a | b |" or its "|---|---|" separator line). */
const isTableRow = (line, prev = '', next = '') => {
  if (/^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$/.test(line)) return true;
  const pipes = pipeCount(line);
  return pipes >= 2 || (pipes >= 1 && (pipeCount(prev) >= 1 || pipeCount(next) >= 1));
};

/** A line written like a title: no final punctuation, (almost) every content word capitalised. */
const isTitleLikeLine = (line) => {
  const words = squash(line).split(' ');
  if (!words[0] || words.length > 14 || TERMINAL_RE.test(line) || /[;,]$/.test(line)) return false;
  const content = words.filter((w) => !SMALL_WORDS.has(w.toLowerCase()) && /\p{L}/u.test(w));
  const capitalised = content.filter((w) => /^["'“‘(]?[\p{Lu}\p{N}]/u.test(w)).length;
  return content.length >= 1 && capitalised / content.length >= 0.75;
};

/** Short lower-case heading of student notes ("kotter 8 steps", "resistance to change"). */
const notesHeading = (line, ctx) => {
  const words = line.split(/\s+/);
  const core = line.replace(/\s*\([^)]*\)$/, '');
  if (!/^\p{Ll}/u.test(line) || /[.!?:;,]["'”’)]?$/u.test(core) || /[=>|]|\s-\s*$/.test(line)) return null;
  if (BULLET_RE.test(line) || NUMBERED_RE.test(line)) return null;
  if (/^(?:e\.g|i\.e|eg|ie|q|a|ex|note|nb|tip)\b/i.test(line)) return null;
  const ok = (ctx.isolated && words.length <= 10) || (ctx.firstInBlock && !ctx.isolated && words.length <= 7 && ctx.nextPlain);
  return ok ? { style: 'notes', text: capitalize(line), depth: 1 } : null;
};

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/;
const PERSON_LINE_RE = /^(?:lecturer|lect\.|lector|prof\.|professor|assoc\.?|assist\.?|doc\.|dr\.|teacher|presenter|author|dėstytoja[s]?|lekt\.|lektor[ėe]?|öğr\.|müəllim)\s*(?:dr\.\s*)?:?\s*\p{Lu}/iu;
const TEMPLATE_RE = /^(?:presentation name|theory|case(?: (?:analysis|study))?|(?:pair|group|class) (?:discussion|work|activity|task)|discussion|activity|watch\b.{0,80}|.{0,60}\b(?:open video|official trailer)|video|quiz|break|coffee break|thank you\b.{0,60}|thanks for .{0,50}|any questions\??|click to (?:add|edit).*|(?:your )?(?:title|subtitle|text|logo) here|lorem ipsum.*|[A-Z]\d{3}[A-Z]\d{3}\b.{0,60})$/i;
const REFERENCE_RE = /^(?:\[?\d{1,3}[\].]\s*)?\p{Lu}[\p{L}'’`-]+(?:\s+\p{Lu}[\p{L}'’-]+)?,?\s+(?:\p{Lu}\.[\s,-]*){1,4}.*\b(?:19|20)\d{2}[a-z]?\b/u;

/**
 * Lines that are not course content: contact details, the lecturer's name, empty template fields
 * and entries of a reference list ("Yeager, D. S. (2020). … https://doi.org/…").
 */
export const isNoiseLine = (line) => {
  const t = stripBullet(line.replace(/^#+\s+/, ''));
  if (!t) return false;
  if (EMAIL_RE.test(t) && wordCount(t) <= 14) return true;
  if (/^(?:https?:\/\/|www\.)\S+$/i.test(t)) return true;
  if (/\bdoi\b\s*:|doi\.org\//i.test(t)) return true;
  if (TEMPLATE_RE.test(t)) return true;
  if (PERSON_LINE_RE.test(t) && wordCount(t) <= 8 && !/[.!?]$/.test(t)) return true;
  return REFERENCE_RE.test(t) && (/\((?:19|20)\d{2}[a-z]?\)/.test(t) || /https?:/.test(t));
};

/** Links are not readable text: "… (see https://x.y/z)" → "…". */
const dropLinks = (line) => line.replace(/\s*\(?(?:see\s+|source:\s*|available at:?\s*)?(?:https?:\/\/|www\.)[^\s)]+\)?/gi, '').trimEnd();

/** Lines that only carry page furniture or repeat on many pages (headers/footers). */
const removeFurniture = (lines, isSlides) => {
  const counts = new Map();
  if (!isSlides) {
    for (const line of lines) {
      const t = line.trim();
      if (t && t.length <= 80 && !SLIDE_RE.test(t) && !PAGE_RE.test(t) && !NOTES_RE.test(t)) counts.set(t, (counts.get(t) || 0) + 1);
    }
  }
  return lines.map((line) => {
    const t = line.trim();
    if (!t) return '';
    if (PAGE_NUMBER_RE.test(t)) return '';
    if (isNoiseLine(t)) return '';
    if (!isSlides && (counts.get(t) || 0) >= 3 && wordCount(t) <= 12 && !TERMINAL_RE.test(t)) return '';
    return /https?:\/\/|www\./i.test(line) ? dropLinks(line) : line;
  });
};

/**
 * Heading style of a line, or null. `ctx`: { isolated, firstInBlock, prevTerminal, nextLong }.
 * Style keys: md1..md6, num1..num4, roman, label, caps, title, sentence.
 */
export const headingStyle = (raw, ctx = {}) => {
  const line = raw.trim();
  const md = MD_HEADING_RE.exec(line);
  if (md) return { style: `md${md[1].length}`, text: md[2].replace(/\*\*/g, '').trim(), depth: md[1].length };
  if (line.length > 110 || line.length < 2) return null;
  const words = line.split(/\s+/);
  if (words.length > 14) return null;
  if (/[.,;:]$/.test(line) && !/\.\.\.$/.test(line)) return null;
  if (/\?$/.test(line) && words.length > 10) return null;
  if (BULLET_RE.test(line) && !NUMBERED_RE.test(line)) return null;
  if (lettersOf(line) < 2 || lettersOf(line) / line.length < 0.5) return null;
  if (/\s=\s|https?:|www\.|@/.test(line)) return null;
  if (/\(\d{4}[a-z]?\)/.test(line) && /,/.test(line)) return null; // reference-list entry
  const plain = line.replace(/\*\*/g, '');
  if (!ctx.firstInBlock && !ctx.prevTerminal) {
    // Wrapped continuation of a sentence, except a numbered heading right after a wrapped
    // title ("Contingency Theory: Lawrence and Lorsch on" / "Differentiation, …" / "1. Introduction").
    const num = ctx.afterTitleLines ? NUM_HEADING_RE.exec(plain) : null;
    if (!num || !isTitleLikeLine(num[2])) return null;
  }

  const num = NUM_HEADING_RE.exec(plain);
  if (num) {
    const rest = num[2].trim();
    if (rest.split(/\s+/).length > 12 || SMALL_END_RE.test(rest)) return null;
    const depth = num[1].split('.').length;
    return { style: `num${depth}`, text: rest, depth, numbering: num[1] };
  }
  const roman = ROMAN_HEADING_RE.exec(plain);
  if (roman) return { style: 'roman', text: roman[2].trim(), depth: 1 };
  if (SMALL_END_RE.test(plain)) return null;
  if (ctx.notes && /^\p{Ll}/u.test(plain)) return notesHeading(plain, ctx);
  if (!/^["'“‘]?[\p{Lu}\p{N}]/u.test(plain)) return null;
  if (LABEL_HEADING_RE.test(plain) && words.length <= 12) return { style: 'label', text: plain, depth: 1 };

  const letters = plain.match(/\p{L}/gu) ?? [];
  const upper = plain.match(/\p{Lu}/gu)?.length ?? 0;
  if (letters.length >= 4 && upper / letters.length >= 0.8) return { style: 'caps', text: plain, depth: 1 };

  const content = words.filter((w) => !SMALL_WORDS.has(w.toLowerCase()) && /\p{L}/u.test(w));
  const capitalised = content.filter((w) => /^["'“‘(]?[\p{Lu}\p{N}]/u.test(w)).length;
  const isTitle = content.length >= 1 && capitalised / content.length >= 0.6 && (content.length > 1 || ctx.isolated || ctx.nextLong);
  if (isTitle && (ctx.isolated || ctx.nextLong || ctx.firstInBlock)) return { style: 'title', text: plain, depth: 1 };
  if (words.length <= 10 && (ctx.isolated || (ctx.nextLong && ctx.prevTerminal && ctx.firstInBlock))) {
    return { style: 'sentence', text: plain, depth: 1 };
  }
  return null;
};

const isMarker = (t) => SLIDE_RE.test(t) || PAGE_RE.test(t) || NOTES_RE.test(t) || MATERIAL_RE.test(t);

/** Splits lines into blocks separated by blank lines / markers. */
const toBlocks = (lines) => {
  const blocks = [];
  let current = [];
  const flush = () => {
    if (current.length) blocks.push(current);
    current = [];
  };
  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      flush();
      continue;
    }
    if (isMarker(t) || MD_HEADING_RE.test(t)) {
      flush();
      blocks.push([t]);
      continue;
    }
    current.push(t);
  }
  flush();
  return blocks;
};

/** A sentence broken by a page break: block ends mid-sentence and the next starts lower-case. */
const joinPageBreaks = (blocks) => {
  const out = [];
  for (const block of blocks) {
    // A page marker does not end the sentence that runs over it.
    const overPage = PAGE_RE.test(out.at(-1)?.[0] ?? '') && out.length >= 2;
    const at = overPage ? out.length - 2 : out.length - 1;
    const prev = out[at];
    if (
      prev &&
      !isMarker(prev[0]) &&
      !isMarker(block[0]) &&
      !TERMINAL_RE.test(prev.at(-1)) &&
      !/:$/.test(prev.at(-1)) &&
      /^\p{Ll}/u.test(block[0]) &&
      !BULLET_RE.test(block[0])
    ) {
      out[at] = [...prev, ...block];
    } else {
      out.push([...block]);
    }
  }
  return out;
};

const appendLine = (base, line) => {
  if (/\p{Ll}-$/u.test(base) && /^\p{Ll}/u.test(line)) return base.slice(0, -1) + line; // de-hyphenate
  if (/\p{L}[-‐]$/u.test(base)) return base + line; // "Resource-" + "Based"
  return `${base} ${line}`;
};

/**
 * Turns one block (consecutive non-empty lines) into units: heading / bullet / para.
 * `wrapped` mode (PDF-like: many lines of similar width) joins lines into paragraphs.
 */
const isCapsLine = (t) => lettersOf(t) >= 3 && !/\p{Ll}/u.test(t) && wordCount(t) <= 8;

const parseBlock = (block, { nextBlock, slide, notes, notesStyle = false, docStart = false }) => {
  const units = [];
  const lengths = block.map((l) => l.length).sort((a, b) => a - b);
  const width = lengths[Math.floor(lengths.length * 0.9)] || 0;
  const wrapped = block.length >= 3 && width >= 40 && width <= 130;
  const nextBlockFirst = nextBlock?.[0] ?? '';

  for (let i = 0; i < block.length; i += 1) {
    const line = block[i];
    const prevUnit = units.at(-1);
    const nextLine = block[i + 1] ?? (i === block.length - 1 ? nextBlockFirst : '');
    const isolated = block.length === 1;
    const prevLine = block[i - 1] ?? '';
    const ctx = {
      isolated,
      firstInBlock: i === 0,
      prevTerminal: i === 0 || TERMINAL_RE.test(prevLine) || /:$/.test(prevLine) || prevUnit?.type === 'heading' || prevUnit?.type === 'bullet',
      nextLong: nextLine.length >= Math.max(40, line.length * 1.3) || (i === block.length - 1 && nextLine.length >= 40),
      afterTitleLines: prevUnit?.type === 'para' && prevUnit.titleLines && wordCount(prevUnit.text) <= 24,
      notes: notesStyle,
      nextPlain: BULLET_RE.test(nextLine) || (Boolean(nextLine) && !/[.!?]["'”’)]?$/u.test(nextLine)),
    };

    if (isTableRow(line, block[i - 1], block[i + 1])) continue; // tables are not running text

    // A title in capitals wrapped over lines: "SOURCES OF THE SCIENCE" / "OF MANAGEMENT" /
    // "(INTRODUCTION)", "EMPLOYEE WELL-BEING AND ORGANIZATIONAL" / "PERFORMANCE".
    if (prevUnit?.type === 'heading' && prevUnit.style === 'caps' && prevUnit.lastLine === block[i - 1] && isCapsLine(line) && !/[:.]$/.test(prevUnit.text)) {
      const joined = `${prevUnit.text} ${line}`;
      const continues = SMALL_END_RE.test(prevUnit.text) || /\b(?:and|or|of|&)\s+\S+$/i.test(prevUnit.text) || /^(?:of|and|or|for|in|on|to|the|with|\(|&)/i.test(line);
      if (wordCount(joined) <= 12 && (continues || (docStart && (prevUnit.lines ?? 1) < 3))) {
        prevUnit.text = joined.replace(/[:.]$/, '');
        prevUnit.lastLine = line;
        prevUnit.lines = (prevUnit.lines ?? 1) + 1;
        prevUnit.wrapped = true;
        continue;
      }
    }

    if (BULLET_RE.test(line)) {
      units.push({ type: 'bullet', text: stripBullet(line), slide, notes });
      continue;
    }
    const heading = notes ? null : headingStyle(line, ctx);
    // A numbered line followed by more numbered short lines is a list item, not a heading.
    if (heading && heading.style.startsWith('num') && heading.depth === 1 && NUMBERED_RE.test(line)) {
      const nextIsNumbered = NUMBERED_RE.test(block[i + 1] ?? '');
      const prevIsNumbered = prevUnit?.numberedItem;
      if ((nextIsNumbered || prevIsNumbered) && !ctx.nextLong) {
        units.push({ type: 'bullet', text: stripBullet(line), slide, notes, numberedItem: true });
        continue;
      }
    }
    if (heading) {
      if (ctx.afterTitleLines && !ctx.prevTerminal) {
        // The wrapped lines before this numbered heading were the document's title.
        units[units.length - 1] = { type: 'heading', style: 'title', text: prevUnit.text, depth: 1, slide };
      }
      units.push({ type: 'heading', ...heading, slide, lastLine: line });
      continue;
    }
    if (notesStyle) {
      // Typed notes: one line is one point (no wrapped lines to join).
      units.push({ type: 'para', text: line, slide, notes });
      continue;
    }
    if (prevUnit && prevUnit.type === 'bullet') {
      // Continuation of a wrapped bullet.
      if (/^\p{Ll}/u.test(line) || (!TERMINAL_RE.test(prevUnit.text) && wrapped && prevUnit.text.length > width * 0.6)) {
        prevUnit.text = appendLine(prevUnit.text, line);
        continue;
      }
    }
    if (prevUnit && prevUnit.type === 'para') {
      const prev = prevUnit.text;
      const lastLineLen = block[i - 1]?.length ?? 0;
      const join =
        /[-‐]$/u.test(prev) ||
        !TERMINAL_RE.test(prev) ||
        /^\p{Ll}/u.test(line) ||
        (wrapped && lastLineLen >= width * 0.8);
      if (join) {
        prevUnit.text = appendLine(prev, line);
        prevUnit.titleLines = prevUnit.titleLines && isTitleLikeLine(line);
        continue;
      }
    }
    units.push({ type: 'para', text: line, slide, notes, titleLines: (i === 0 || prevUnit?.type === 'heading') && isTitleLikeLine(line) });
  }
  return units;
};

/** Slides: first short line is the title; other lines are bullets; notes are paragraphs. */
const parseSlideBlock = (block, { slide, hasTitle }) => {
  const units = [];
  block.forEach((line, i) => {
    const text = stripBullet(line);
    if (i === 0 && !hasTitle && wordCount(text) <= 14 && !/[.!;,]$/.test(text) && text.length <= 110) {
      units.push({ type: 'heading', style: 'slide', text: text.replace(TITLE_LABEL_RE, ''), depth: 2, slide });
      return;
    }
    const sentences = (text.match(/[.!?](\s|$)/g) ?? []).length;
    units.push({ type: wordCount(text) > 25 || sentences >= 2 ? 'para' : 'bullet', text, slide, marked: text !== line.trim() });
  });
  return units;
};

/**
 * Parses one material's text into units.
 * @returns {{ units: Array<object>, isSlides: boolean }}
 */
export const parseMaterialText = (rawText, { lang = null } = {}) => {
  const text = normalizeRaw(rawText);
  const rawLines = text.split('\n');
  const isSlides = rawLines.filter((l) => SLIDE_RE.test(l.trim())).length >= 2;
  const lines = removeFurniture(rawLines, isSlides);
  const notesStyle = !isSlides && looksLikeNotes(lines);
  // Typed notes have no page breaks; a blank line there separates two points.
  const blocks = notesStyle ? toBlocks(lines) : joinPageBreaks(toBlocks(lines));

  const units = [];
  let slide = null;
  let page = null;
  let notes = false;
  let slideHasTitle = false;
  blocks.forEach((block, bi) => {
    const first = block[0];
    const slideMatch = SLIDE_RE.exec(first);
    if (slideMatch) {
      slide = Number(slideMatch[1]);
      notes = false;
      slideHasTitle = false;
      units.push({ type: 'slide', slide });
      return;
    }
    const pageMatch = PAGE_RE.exec(first);
    if (pageMatch) {
      page = Number(pageMatch[1]);
      return;
    }
    if (NOTES_RE.test(first)) {
      notes = true;
      return;
    }
    const materialMatch = MATERIAL_RE.exec(first);
    if (materialMatch) {
      units.push({ type: 'material', name: materialMatch[1] });
      slide = null;
      page = null;
      notes = false;
      return;
    }
    if (isSlides && slide !== null && !notes) {
      const parsed = parseSlideBlock(block, { slide, hasTitle: slideHasTitle });
      if (parsed.some((u) => u.type === 'heading')) slideHasTitle = true;
      units.push(...parsed);
      return;
    }
    const nextBlock = blocks[bi + 1] && PAGE_RE.test(blocks[bi + 1][0]) ? blocks[bi + 2] : blocks[bi + 1];
    const parsed = parseBlock(block, { nextBlock, slide, notes, notesStyle, docStart: bi === 0 || (bi === 1 && page === 1) });
    units.push(...(page === null ? parsed : parsed.map((u) => ({ ...u, page }))));
  });

  // Speaker notes: join wrapped lines into paragraphs (already done) and mark them.
  for (const u of units) {
    if (!u.text) continue;
    u.text = stripMarkdown(u.text);
    if (notesStyle) u.text = repairNoteText(u.text, lang, { addStop: u.type !== 'heading' });
    delete u.titleLines;
    delete u.lastLine;
    delete u.lines;
  }
  return { units: units.filter((u) => u.type !== 'para' || u.text), isSlides, notesStyle };
};

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

/** Assigns numeric levels to heading styles: order of first appearance per family, then depth. */
const assignLevels = (headings) => {
  const familyOf = (style) => (style.startsWith('md') ? 'md' : style.startsWith('num') ? 'num' : style);
  const firstSeen = new Map();
  headings.forEach((h, i) => {
    const fam = familyOf(h.style);
    if (!firstSeen.has(fam)) firstSeen.set(fam, i);
  });
  const keys = [...new Set(headings.map((h) => h.style))].sort((a, b) => {
    const fa = firstSeen.get(familyOf(a));
    const fb = firstSeen.get(familyOf(b));
    if (fa !== fb) return fa - fb;
    return (Number(a.replace(/\D/g, '')) || 0) - (Number(b.replace(/\D/g, '')) || 0);
  });
  const levelOf = new Map(keys.map((k, i) => [k, i + 1]));
  for (const h of headings) h.level = levelOf.get(h.style);
};

const AUTHOR_RE = /^(?:prof|dr|lect|lecturer|assoc|doc|asist|assist)\b\.?\s*(?:dr\.?\s*)?\p{Lu}/iu;
const unitWordsOf = (units) => units.reduce((n, u) => n + wordCount(u.text), 0);

const JUNK_TITLE_RE =
  /^(?:references?|bibliography|sources?|literature|used literature|useful links|links|contacts?|reading list|further reading|recommended reading|(?:table of )?contents|agenda|outline|plan|thank you!?|thanks!?|questions\??|q\s*&\s*a|any questions\??|literatūra|šaltiniai|naudota literatūra|литература|список литературы|источники|kaynakça|kaynaklar|ədəbiyyat|mənbələr|literaturverzeichnis|quellen|bibliographie|bibliografía|referencias|bibliografia|źródła)$/iu;
const SUMMARY_TITLE_RE =
  /^(?:summary|conclusions?|key takeaways|takeaways|key points|recap|wrap[- ]up|in summary|santrauka|išvados|итоги|выводы|заключение|özet|sonuç|xülasə|nəticə|zusammenfassung|fazit|résumé|conclusion|resumen|conclusiones|podsumowanie|wnioski)$/iu;
const OBJECTIVES_TITLE_RE = /^(?:learning (?:objectives|outcomes|goals)|objectives|aims|goals of (?:this|the) (?:lecture|session)|today you will learn(?: to)?|paskaitos tikslai|(?:lecture|session) (?:goals|objectives|aims))$/iu;

export const isJunkTitle = (t) => JUNK_TITLE_RE.test(squash(t).replace(/[:.]$/, ''));
export const isSummaryTitle = (t) => SUMMARY_TITLE_RE.test(squash(t).replace(/[:.]$/, ''));
export const isObjectivesTitle = (t) => OBJECTIVES_TITLE_RE.test(squash(t).replace(/[:.]$/, ''));

/**
 * Builds a flat list of sections for one material.
 * Section: { title, level, body: units[], slides: Set, kind: 'normal'|'summary'|'junk'|'objectives'|'intro' }
 * Also returns the material's document title (first heading when it is unique at its level).
 */
export const buildSections = (units, { isSlides }) => {
  const headings = units.filter((u) => u.type === 'heading' && u.style !== 'slide');
  assignLevels(headings);
  const sections = [];
  let docTitle = null;
  let current = { title: null, level: 99, body: [], slides: new Set(), kind: 'intro' };
  const push = () => {
    if (current.title !== null || current.body.length) sections.push(current);
  };
  for (const u of units) {
    if (u.type === 'slide' || u.type === 'material') continue;
    if (u.type === 'heading') {
      push();
      const level = u.style === 'slide' ? 50 : u.level;
      current = { title: u.text, level, body: [], slides: new Set(u.slide ? [u.slide] : []), kind: 'normal', style: u.style, wrapped: Boolean(u.wrapped) };
      continue;
    }
    if (u.slide) current.slides.add(u.slide);
    current.body.push(u);
  }
  push();

  // Slide decks: a title slide (slide 1 without sentences) names the deck; title-only slides
  // and slides whose bullets announce the following slide titles become parent sections.
  if (isSlides) {
    const first = sections.find((s) => s.title !== null);
    if (first && first.slides.has(1) && !first.body.some((u) => u.type === 'para') && first.body.length <= 4) {
      docTitle = first.title;
      first.kind = 'title';
    }
    sections.forEach((s, i) => {
      if (s.kind === 'title') return;
      if (s.title !== null && s.body.length <= 1 && wordCount(s.body.map((u) => u.text).join(' ')) <= 12) s.level = 40;
      const items = s.body.filter((u) => u.type === 'bullet').map((u) => u.text.toLowerCase());
      if (items.length >= 3) {
        let children = 0;
        for (let j = i + 1; j < sections.length && j <= i + items.length + 1; j += 1) {
          const t = String(sections[j].title || '').toLowerCase();
          if (items.some((it) => it.length >= 3 && t.includes(it))) children += 1;
          else break;
        }
        if (children >= 2) {
          s.level = 40;
          s.childCount = children;
        }
      }
    });
  } else {
    // A lecturer's name above the title ("Prof. dr. A. Name", "Lect. A. Name") is not a section;
    // the title is the line(s) below it or the next heading.
    const author = sections.find((s) => s.title !== null);
    if (author && AUTHOR_RE.test(author.title) && wordCount(author.title) <= 7 && sections.indexOf(author) <= 1) {
      author.kind = 'junk';
      const lead = author.body.filter((u) => u.type === 'para' || u.type === 'bullet');
      const next = sections[sections.indexOf(author) + 1];
      if (lead.length === 1 && wordCount(lead[0].text) <= 12 && !/[.!?]$/.test(lead[0].text)) docTitle = lead[0].text;
      else if (!lead.length && next?.title && unitWordsOf(next.body) < 30) {
        docTitle = next.title;
        next.kind = 'title';
      }
    }
    // The first heading of a document is its title when nothing else shares its level.
    const firstHeadingIndex = sections.findIndex((s) => s.title !== null && s.kind !== 'junk');
    const first = sections[firstHeadingIndex];
    if (!docTitle && first && firstHeadingIndex <= 2 && sections.slice(0, firstHeadingIndex).every((s) => s.kind === 'junk' || wordCount(s.body.map((u) => u.text).join(' ')) < 30)) {
      const sameLevel = sections.filter((s) => s.title !== null && s.level === first.level).length;
      const deeper = sections.filter((s) => s.title !== null && s.level > first.level).length;
      const emptyFirst = !first.body.length && sections.filter((s) => s.title !== null).length >= 3;
      // A title in capitals wrapped over the first lines names the document too.
      if ((sameLevel === 1 && deeper >= 1) || emptyFirst || (first.wrapped && firstHeadingIndex === 0)) {
        docTitle = first.title;
        first.kind = 'title';
      }
    }
  }

  for (const s of sections) {
    if (s.title === null || s.kind === 'title') continue;
    if (isJunkTitle(s.title)) s.kind = 'junk';
    else if (isSummaryTitle(s.title)) s.kind = 'summary';
    else if (isObjectivesTitle(s.title)) s.kind = 'objectives';
  }
  return { sections, docTitle };
};
