/**
 * Materials → passages (one per slide, or one per section of a document) with the statements a student could
 * use from each: whole sentences and bullets, one idea each, readable without the slide.
 */
import { ANAPHORA_RE, META_RE } from '../local/analyze.js';
import { isJunkTitle, isObjectivesTitle, isSummaryTitle, parseMaterialText } from '../local/structure.js';
import { capitalize, dedupeKey, detectLanguage, isCleanBullet, isCompleteSentence, splitSentences, squash, wordCount } from '../local/text.js';
import { collectNames, repairGluedText } from '../local/wordseg.js';

/** Total material text analysed (same order of magnitude as one generation job). */
export const MAX_MATERIAL_CHARS = 600_000;
const MAX_PASSAGES = 3000;
/** A section of a document is cut into passages of about this many words. */
const PASSAGE_WORDS = 160;
const MAX_POINT_WORDS = 48;
const MAX_LIST = 8;
const MAX_ITEM_WORDS = 7;

const SMALL = new Set('a an and as at but by for from in into nor of on or per the to vs via with & – ir bei su ve ile və'.split(' '));
const letters = (t) => t.split(/\s+/).filter((w) => /\p{L}/u.test(w));

/** A title or label rather than a statement ("Honey Yield Model (1990)"). */
const isTitleish = (t) => {
  if (/[.!:;]["'”’)]?$/u.test(t)) return false;
  const list = letters(t).filter((w) => !SMALL.has(w.toLowerCase()));
  return !list.length || list.filter((w) => /^["'“‘(]?\p{Lu}/u.test(w)).length / list.length >= 0.7;
};

const QUESTION_RE = /\?["'”’)]?(?:\s*\(.*\))?$/u;
/** Work in class, polls and stage directions. */
const ACTIVITY_RE =
  /^(?:your (?:response|task|turn)|(?:group |pair |individual |class )?(?:task|activity|exercise|homework|assignment|discussion|vote|poll)\b\s*(?:\d+\s*)?(?:[:.–—-]|$)|in (?:pairs|groups|teams|small groups)\b|discuss\b|work in\b|chat\b|share your\b|write (?:down|one|a|two|three)\b|type (?:one|a|only|two|three)\b|watch\b|choose one\b|imagine\b|raise your hand|name (?:one|two|three|a|the)\b|identify (?:one|a|an|two|three|who)\b|propose (?:one|a)\b|explain one\b|open video\b|video\b)/i;
const OUTCOMES_RE = /^(?:(?:lecture|learning|session|course|expected) )?(?:outcomes|objectives|aims|goals)(?: of (?:the|this) (?:lecture|session|course))?$/iu;
/** A sentence cut at an initial or a short name ("… the work of Dr."). */
const CUT_RE = /\s\p{Lu}\p{Ll}\.$/u;
/** Reading lists and source lines. */
const REFERENCE_RE = /\bdoi\b|https?:|www\.|^sources?:|\(\d{4}\)\.\s|,\s\d{1,3}\(\d+\)|\bpp?\.\s?\d+|\bet al\.,? \(?\d{4}\)?\.?$/iu;

/** "Bee dances Bee dances are …" → the sentence; "The Hive Model Colonies are …" → "Title: sentence". */
export const splitGluedTitle = (text) => {
  const words = text.split(' ');
  for (let n = 1; n <= 4; n += 1) {
    for (let i = n; i + n <= Math.min(words.length, 12); i += 1) {
      const a = words.slice(i - n, i).join(' ').toLowerCase();
      const b = words.slice(i, i + n).join(' ').toLowerCase();
      if (a !== b || !/^\p{Lu}/u.test(words[i])) continue;
      const title = words.slice(0, i);
      if (i > n && !title.every((w) => /^[\p{Lu}\d(&–-]/u.test(w) || SMALL.has(w.toLowerCase()))) continue;
      const rest = words.slice(i).join(' ');
      return i === n ? rest : `${title.join(' ')}: ${rest}`;
    }
  }
  let k = 0;
  while (k < words.length && (/^[\p{Lu}\d(&–-]/u.test(words[k]) || (k > 0 && SMALL.has(words[k]) && /^[\p{Lu}(]/u.test(words[k + 1] ?? '')))) k += 1;
  const titleWords = words.slice(0, k - 1);
  const capitalised = titleWords.filter((w) => /^\(?[\p{Lu}\d]/u.test(w)).length;
  if (
    k >= 4 &&
    k < words.length &&
    capitalised >= 3 &&
    /^\p{Ll}/u.test(words[k]) &&
    /^\p{Lu}[\p{L}'’-]*$/u.test(words[k - 1]) &&
    !titleWords.some((w) => /[:.,;!?]$/.test(w)) &&
    !SMALL.has((titleWords.at(-1) ?? '').toLowerCase())
  ) {
    return `${titleWords.join(' ')}: ${words.slice(k - 1).join(' ')}`;
  }
  return text;
};

const FRAGMENT_START_RE = /^(?:[\p{Ll}(]|(?:and|or|but|of|to)\b)/u;
const OPEN_END_RE = /(?:,|\b(?:and|or|of|to|the|a|an|in|for|with|by|that|which|uses|from|as|is|are|into|on))$/i;

/** "a feeder (for the cold weeks),": an item of a list, complete in itself. */
const LIST_ITEM_RE = /[,;]$/;

/** Joins a sentence that the slide breaks over several lines. */
const joinLines = (units) => {
  const out = [];
  for (const u of units) {
    const text = squash(u.text);
    const prev = out.at(-1);
    if (
      prev &&
      Boolean(prev.notes) === Boolean(u.notes) &&
      !/[.!?:;]["'”’)]?$/u.test(prev.text) &&
      ((OPEN_END_RE.test(prev.text) && !(LIST_ITEM_RE.test(prev.text) && !prev.joined && wordCount(prev.text) >= 6)) || (FRAGMENT_START_RE.test(text) && (prev.joined || !LIST_ITEM_RE.test(prev.text)) && !isTitleish(prev.text) && wordCount(prev.text) >= 4)) &&
      wordCount(prev.text) + wordCount(text) <= 70
    ) {
      prev.text = `${prev.text} ${text}`;
      prev.joined = true;
    } else if (text) out.push({ ...u, text });
  }
  return out;
};

const isLabel = (t) => letters(t).length <= 4 && isTitleish(t) && !QUESTION_RE.test(t);

/**
 * Two-column slides come out as statement, label, statement, label (or label first). Gives every statement its
 * label: "The queen lays the first eggs" + "Spring" → "Spring: The queen lays …".
 */
const attachLabels = (lines) => {
  const kinds = lines.map((l) => (isLabel(l.text) ? 'S' : 'L'));
  const pairs = (first) => kinds.filter((k, i) => k === first && kinds[i + 1] && kinds[i + 1] !== first).length;
  const labels = kinds.filter((k) => k === 'S').length;
  if (labels < 3 || lines.some((l) => /^[^.]{2,50}:\s/.test(l.text) && !l.notes)) return lines;
  const after = kinds[0] === 'L' || kinds.at(-1) === 'S';
  if (pairs(after ? 'L' : 'S') < 3) return lines;
  const used = new Set();
  const out = lines.map((l, i) => {
    const j = after ? i + 1 : i - 1;
    if (kinds[i] !== 'L' || kinds[j] !== 'S' || used.has(j) || l.notes) return l;
    used.add(j);
    return { ...l, text: `${lines[j].text}: ${l.text}`, labelled: true };
  });
  return out.filter((_, i) => !used.has(i));
};

/** Makes a line of a slide readable on its own. */
const tidy = (raw) => {
  let t = squash(raw)
    .replace(/^\(?\d{1,2}[.)]\s*(?=\p{L})/u, '')
    .replace(/\s\(\d\)\s/g, ' ')
    .replace(/[;,]$/, '');
  // "SPRING The colony grows" → "Spring: The colony grows"
  t = t.replace(/^(\p{Lu}{3,}(?:[ &-]+\p{Lu}{2,})*)\s+(?=\p{Lu}?\p{Ll})/u, (_, caps) => `${caps[0]}${caps.slice(1).toLocaleLowerCase()}: `);
  t = capitalize(t).replace(/:\s*(\p{Ll})/u, (m) => m);
  return /[\p{L}\p{N})%"”’]$/u.test(t) ? `${t}.` : t;
};

const usable = (t) => !QUESTION_RE.test(t) && !META_RE.test(t) && !ACTIVITY_RE.test(t) && !REFERENCE_RE.test(t) && !CUT_RE.test(t) && !/…$|\.\.\.$/.test(t);

/** Splits a paragraph into ideas: a short labelled paragraph is one idea, a sentence that points back joins its predecessor. */
const paragraphPoints = (text) => {
  const t = squash(text.replace(/\s\p{L}?\s?•\s?/gu, ' '));
  if (/^[^.:!?]{2,60}:\s\p{Lu}/u.test(t) && wordCount(t) <= MAX_POINT_WORDS) return [t];
  const out = [];
  splitSentences(t).forEach((s, i) => {
    const one = i === 0 ? splitGluedTitle(squash(s)) : squash(s);
    const points = ANAPHORA_RE.test(one) || /^(?:instead|as such|for this reason|in other words)\b/i.test(one);
    if (points && i > 0) {
      const prev = out.at(-1);
      if (prev && usable(prev) && wordCount(prev) + wordCount(one) <= MAX_POINT_WORDS) out[out.length - 1] = `${prev} ${one}`;
      return;
    }
    out.push(one);
  });
  return out;
};

/** "The aim of beekeeping" / "is to keep …": the title is the subject of the sentence. */
const SUBJECT_IN_TITLE_RE = /^(?:is|are|was|were|means)\s/;

const pointsOf = (passage) => {
  const out = [];
  const add = (text, kind, extra = {}) => out.push({ text, kind, ...extra });
  let short = [];
  let lead = null;
  const flush = () => {
    if (short.length >= 2) {
      const items = short.filter((s) => !/^(?:etc|ir kt|vb|və s)\.?$/i.test(s)).slice(0, MAX_LIST).map((s) => s.replace(/[.;,]$/, ''));
      const intro = (lead ?? passage.title ?? '').replace(/[?:.]+$/, '');
      if (intro) add(`${capitalize(intro)}: ${items.join('; ')}.`, 'list');
    } else if (short.length && wordCount(short[0]) >= 5 && !isTitleish(short[0])) add(tidy(short[0]), 'bullet');
    short = [];
  };
  let notes = false;
  for (const line of attachLabels(joinLines(passage.lines))) {
    if (Boolean(line.notes) !== notes) {
      flush();
      lead = null;
      notes = Boolean(line.notes);
    }
    if (/:$/.test(line.text)) {
      flush();
      lead = wordCount(line.text) <= 16 && usable(line.text) ? line.text : null;
      continue;
    }
    if (line.type === 'para') {
      flush();
      for (const s of paragraphPoints(line.text)) {
        const t = tidy(s);
        if (usable(t) && isCompleteSentence(t, { minWords: 5, maxWords: 60 })) add(t, 'sentence');
      }
      continue;
    }
    if (SUBJECT_IN_TITLE_RE.test(line.text) && passage.title && !QUESTION_RE.test(passage.title)) line.text = `${passage.title} ${line.text}`;
    if (!usable(line.text) || !(isCleanBullet(line.text) || isCompleteSentence(line.text) || wordCount(line.text) === 1)) continue;
    // Short lines without a full stop are read with the line they stand under.
    const phrase = wordCount(line.text) < 5 || isTitleish(line.text) || (wordCount(line.text) <= MAX_ITEM_WORDS && !/[.!:]/.test(line.text));
    if (!line.labelled && phrase) {
      // Single words count only inside a list ("Honesty; Justice; Respect").
      if (!/^\p{Lu}[\p{Lu}\s•&]+$/u.test(line.text) || wordCount(line.text) > 1) short.push(line.text);
      continue;
    }
    flush();
    const parts = line.labelled ? [line.text] : paragraphPoints(line.text);
    for (const s of parts) {
      const t = tidy(s);
      if (usable(t) && wordCount(t) >= 5) add(t, 'bullet');
    }
  }
  flush();
  return out;
};

/**
 * @param {Array<{ originalName: string, text: string }>} materials
 * @returns {Array<{ material: number, slide: number|null, title: string, context: string, section: number|null, body: string, notes: string, points: Array<{ text, kind }> }>}
 *   context: the heading a slide without a title stands under; section: the slide with only that heading, if there is one
 */
export const buildPassages = (materials, lang) => {
  const passages = [];
  const english = materials.filter((m) => (detectLanguage(m.text).lang ?? 'en') === 'en').map((m) => m.text);
  const names = english.length ? collectNames(english) : null;
  let budget = MAX_MATERIAL_CHARS;
  materials.forEach((m, material) => {
    if (budget <= 0) return;
    const raw = m.text.slice(0, budget);
    budget -= raw.length;
    const detected = detectLanguage(raw).lang ?? lang;
    const text = names && detected === 'en' ? repairGluedText(raw, 'en', { names }) : raw;
    const { units, isSlides } = parseMaterialText(text, { lang: detected });
    let current = null;
    let words = 0;
    const open = (slide, title = '') => {
      current = { material, slide, title, lines: [], repeated: false };
      words = 0;
      passages.push(current);
    };
    for (const u of units) {
      if (passages.length >= MAX_PASSAGES) break;
      if (u.type === 'slide') open(u.slide);
      else if (u.type === 'heading') {
        const title = squash(u.text);
        if (isSlides && current && !current.title && !current.lines.length) current.title = title;
        else if (isSlides && current) current.lines.push({ type: 'bullet', text: title, notes: u.notes });
        else open(null, title);
      } else if (u.type !== 'material' && u.text) {
        if (!current) open(u.slide ?? null);
        const n = wordCount(u.text);
        if (!isSlides && words && words + n > PASSAGE_WORDS) open(null, current.title);
        current.lines.push({ type: u.type, text: u.text, notes: Boolean(u.notes) });
        words += n;
      }
    }
  });

  // A slide without a title continues the last one; a slide with only a title heads those after it.
  let heading = { title: '', material: -1, only: false, index: -1 };
  const seen = new Set();
  return passages
    .filter((p) => p.title || p.lines.length)
    .map((p, index) => {
      if (p.material !== heading.material) heading = { title: '', material: p.material, only: false, index };
      const inherited = p.title ? '' : heading.title;
      if (p.title) heading = { title: p.title, material: p.material, only: !p.lines.length, index };
      const join = (notes) => p.lines.filter((l) => l.notes === notes).map((l) => l.text).join('\n');
      const skip = isJunkTitle(p.title) || isObjectivesTitle(p.title) || OUTCOMES_RE.test(p.title);
      const points = skip
        ? []
        : pointsOf({ ...p, title: p.title || (heading.only ? inherited : '') }).filter((c) => {
            // The same sentence on two slides or in two files: the first one stays.
            const key = dedupeKey(c.text);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
      const lines = p.lines.filter((l) => !l.notes);
      const prompts = lines.filter((l) => QUESTION_RE.test(l.text) || ACTIVITY_RE.test(l.text)).length;
      return {
        material: p.material,
        slide: p.slide ?? null,
        title: p.title,
        context: inherited,
        section: inherited && heading.only ? heading.index : null,
        body: join(false),
        notes: join(true),
        // Slides that mostly ask or give a task explain little.
        prompt: skip || (lines.length > 0 && prompts / lines.length >= 0.4),
        summary: isSummaryTitle(p.title),
        points,
      };
    });
};
