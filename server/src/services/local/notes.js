/**
 * Builds a topic's study notes (the fields of the Topic model) from the analysed records.
 * Everything is extractive: sentences come from the materials (in their language); headings,
 * tips and warnings are in the chosen explanation language.
 */
import { ANAPHORA_RE, COUNT_RE } from './analyze.js';
import { MESSAGES, t } from './i18n.js';
import { selectMMR } from './summarize.js';
import { sourceHash } from './sourceKey.js';
import { stem } from './stemmer.js';
import { capitalize, clipWords, dedupeKey, isCleanBullet, squash, tidyPoint, tokenize, wordCount } from './text.js';

const MAX_KEY_TERMS = 10;
const GENERIC_HEAD_WORDS = new Set(['framework', 'model', 'theory', 'approach', 'concept', 'method', 'analysis', 'view']);

/** Lists worth learning (see questions.js); kept here to avoid a circular import. */
export const isStudyList = (l) => {
  if (l.kind === 'count' || l.kind === 'colon') return true;
  if (l.leadRecord) return true;
  if (l.lead && COUNT_RE.test(l.lead)) return true;
  const items = l.items ?? [];
  if (items.every((it) => wordCount(it) <= 4)) return true;
  return items.every((it) => /^[^:]{2,40}:\s/.test(it));
};

/** "4, 5, 6, 9" → "4–6, 9" */
export const compressRanges = (nums) => {
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i += 1) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    out.push(j > i ? `${sorted[i]}–${sorted[j]}` : String(sorted[i]));
    i = j;
  }
  return out.join(', ');
};

/** Where a record comes from: the slide or page number, or null (Word and text files have none). */
export const recordNumber = (record) => record.slide ?? record.page ?? null;

/** Source of one record: "file.pptx, slide 4". */
export const recordSource = (record, analysis, lang) => {
  const name = analysis.materials[record.material]?.originalName ?? '';
  if (!name) return '';
  if (record.slide) return `${name}, ${t(lang, 'slide')} ${record.slide}`;
  return record.page ? `${name}, ${t(lang, 'page')} ${record.page}` : name;
};

/**
 * Where each statement of the notes comes from. The client finds the source of a paragraph, point or
 * term by the beginning of its text, so the notes stay plain Markdown.
 * @returns {{ files: Array<{ material: string, name: string }>, items: string[] }} items: "<hash>.<file>.<slide or page>"
 */
const buildSources = (topic, analysis, keyTerms) => {
  const out = new Map();
  const files = [];
  const add = (text, record) => {
    const material = analysis.materials[record.material];
    const key = sourceHash(text);
    if (!material?.id || !key || out.has(key)) return;
    let file = files.findIndex((f) => f.material === String(material.id));
    if (file < 0) file = files.push({ material: String(material.id), name: String(material.originalName ?? '').slice(0, 255) }) - 1;
    out.set(key, `${key}.${file}.${recordNumber(record) ?? ''}`);
  };
  for (const r of topic.records) add(r.text, r);
  for (const k of keyTerms) if (k.record) add(k.definition, k.record);
  return { files, items: [...out.values()].slice(0, 600) };
};

/** Same concept: identical keys, or one is the other plus a generic head ("VRIO" / "VRIO framework"). */
export const sameConcept = (a, b) => {
  if (a === b) return true;
  const wa = a.split(' ');
  const wb = b.split(' ');
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  if (long.length - short.length !== 1) return false;
  const extra = long.filter((w) => !short.includes(w));
  return extra.length === 1 && GENERIC_HEAD_WORDS.has(extra[0].replace(/s$/, '')) && short.every((w) => long.includes(w));
};

const GENERIC_HEAD_STEM = /^(?:theor|approach|model|framework|view|concept|method|perspect|school|paradigm)/;

/**
 * Near-synonyms that must never be offered as "wrong" options for each other or listed as two
 * key terms: the same phrase with another generic head ("contingency theory" / "contingency
 * approach") or another form of the same word ("collectivism" / "collectivist",
 * "restraint" / "restrained"). Keys are stem sequences.
 */
export const nearSynonym = (a, b) => {
  if (!a || !b) return false;
  if (sameConcept(a, b)) return true;
  const wa = a.split(' ');
  const wb = b.split(' ');
  if (wa.length !== wb.length) return false;
  return wa.every((x, i) => {
    const y = wb[i];
    if (x === y) return true;
    if (GENERIC_HEAD_STEM.test(x) && GENERIC_HEAD_STEM.test(y)) return true;
    const [short, long] = x.length <= y.length ? [x, y] : [y, x];
    return short.length >= 6 && long.startsWith(short);
  });
};

const termDisplay = (entry, def) => {
  const base = def?.term && def.strength >= 1 ? def.term : (entry?.display ?? def?.term ?? '');
  const acronym = entry?.acronymOf ?? def?.acronym;
  const display = acronym && base.toUpperCase() !== acronym && !base.includes(`(${acronym})`) ? `${base} (${acronym})` : base;
  return capitalize(display.trim());
};

/**
 * Chooses the key terms of a topic: defined terms first (definition found in this topic), then
 * the most important phrases with an informative sentence that starts with the term.
 */
export const selectKeyTerms = (topic, analysis) => {
  const { defsByKey, phraseIndex } = analysis;
  const out = [];
  const taken = [];
  const add = (key, entry, def, fallback = false) => {
    if (taken.some((k) => nearSynonym(k, key) || k === entry?.aliasFor)) return false;
    let definition = squash(def.definition ?? def.text);
    if (!definition || wordCount(definition) < 3) return false;
    if (!/[.!?…]$/.test(definition)) definition += '.';
    out.push({
      key,
      entry,
      def,
      term: termDisplay(entry, def).slice(0, 200),
      definition: clipWords(definition, 300),
      record: def.record ?? def,
      fallback,
    });
    taken.push(key);
    return true;
  };

  // 1. Terms defined inside this topic.
  const defined = [];
  for (const [key, defs] of defsByKey) {
    const local = defs.filter((d) => d.record.topic === topic.index && !d.fromSummary);
    if (!local.length) continue;
    const best = local[0];
    if (best.strength < 1.4) continue;
    const entry = phraseIndex.get(key);
    const phrase = topic.phrases.find((p) => p.entry.key === key);
    const importance = (phrase?.score ?? 0.5) + best.strength * 1.5 + (entry?.headingTopics?.has(topic.index) ? 2 : 0);
    defined.push({ key, entry, def: best, importance });
  }
  // Terms this topic "owns" (scores highest here) may use their best definition from elsewhere,
  // e.g. from the lecture summary.
  for (const { entry } of topic.phrases.slice(0, 6)) {
    if (defined.some((d) => d.key === entry.key) || !defsByKey.has(entry.key)) continue;
    const all = defsByKey.get(entry.key);
    if (all.some((d) => !d.fromSummary && d.strength >= 1.4)) continue; // defined in a topic: shown there
    const best = all[0];
    if (best.strength < 1.4) continue;
    const owner = analysis.ownerOf?.get(entry.key);
    if (owner !== topic.index) continue;
    defined.push({ key: entry.key, entry, def: best, importance: best.strength });
  }
  defined.sort((a, b) => b.importance - a.importance || a.def.record.id - b.def.record.id);
  for (const d of defined) {
    if (out.length >= MAX_KEY_TERMS) break;
    add(d.key, d.entry, d.def);
  }

  // 2. Important phrases without a definition pattern: an informative sentence that starts with
  //    the term (multi-word terms, acronyms and names only).
  const fallbackLimit = Math.max(0, Math.min(MAX_KEY_TERMS, 6) - out.length);
  let added = 0;
  for (const { entry } of topic.phrases.slice(0, 15)) {
    if (out.length >= MAX_KEY_TERMS || added >= fallbackLimit) break;
    if (!(entry.words >= 2 || entry.acronymOf) || entry.freq < 2 || !entry.termy) continue;
    if (/^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d)/i.test(entry.display)) continue; // "four dimensions" introduces a list
    if (defsByKey.has(entry.key) && defsByKey.get(entry.key).some((d) => d.record.topic !== topic.index && d.strength >= 2)) continue;
    const keyStems = entry.key.split(' ');
    // The sentence must open with the term itself ("The issuing bank sends …"), not merely
    // mention it later ("Integrating mechanisms include … integrating departments").
    const opensWithTerm = (r) => {
      const lead = tokenize(r.text);
      while (lead.length && /^(?:the|a|an)$/.test(lead[0])) lead.shift();
      return Boolean(lead.length) && stem(lead[0], analysis.lang) === keyStems[0] && r.stems.slice(0, keyStems.length).join(' ') === entry.key;
    };
    const candidates = topic.records
      .filter((r) => r.complete && r.words >= 8 && r.words <= 40 && !r.example)
      .filter((r) => opensWithTerm(r) && !ANAPHORA_RE.test(r.text) && !/\b(?:this|these|those|such)\s+\p{L}/iu.test(r.text) && !r.meta)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    if (candidates[0] && add(entry.key, entry, { definition: candidates[0].text, record: candidates[0], strength: 0.5 }, true)) added += 1;
  }
  return out;
};

const LONG_PART_SENTENCES = 14;

const LABELLED_RE = /^\p{Lu}[^:.!?]{1,40}:\s/u;
/** "Clear/Simple: Cause and effect are evident" → the label in bold. */
const boldLabel = (text) => text.replace(/^([^:*]{2,60}):\s+(?=\S)/u, (m, label) => (wordCount(label) <= 7 && !/[.!?]/.test(label) ? `**${label}:** ` : m));

/** Sentences of a long text part that carry it: the best two thirds, never without what they refer to. */
const chooseSentences = (records) => {
  const complete = records.filter((r) => r.kind === 'sentence' && r.complete && !r.question);
  if (complete.length <= LONG_PART_SENTENCES) return new Set(complete);
  const chosen = new Set([...complete].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, Math.max(LONG_PART_SENTENCES, Math.ceil(complete.length * 0.66))));
  for (const r of complete) if (chosen.has(r) && ANAPHORA_RE.test(r.text) && r.prev?.complete && r.prev.part === r.part) chosen.add(r.prev);
  return chosen;
};

/**
 * The notes themselves (Markdown): the author's headings, paragraphs and lists in their order, without
 * broken lines, class instructions and repeated text. Questions of the lecturer become quotes.
 */
const buildExplanation = (topic, lang) => {
  const md = [];
  const seen = new Set();
  let lastHeading = null;
  topic.parts.forEach((part, pi) => {
    const records = topic.records.filter((r) => r.part === pi && !r.activity);
    const sentences = chooseSentences(records);
    const blocks = [];
    const push = (type, text, fresh = false) => {
      const last = blocks.at(-1);
      if (type !== 'quote' && last?.type === type && !fresh) last.items.push(text);
      else blocks.push({ type, items: [text] });
    };
    records.forEach((r, i) => {
      const key = dedupeKey(r.text);
      if (!key || seen.has(key) || r.repeats) return;
      const next = records[i + 1];
      const enumeration = r.complete ? null : topic.lists.find((l) => l.record === r && l.items?.length >= 3);
      if (enumeration) {
        blocks.push({ type: 'list', items: enumeration.items.map(tidyPoint) });
      } else if (r.question) {
        if (r.words < 4 || !/^["'“‘(]?\p{Lu}/u.test(r.text)) return;
        push('quote', r.text);
      } else if (r.kind === 'bullet') {
        const inGroup = [records[i - 1], next].some((n) => n?.kind === 'bullet' && n.index === r.index + (n === next ? 1 : -1));
        const lead = /:$/.test(r.text) && next?.kind === 'bullet';
        const text = tidyPoint(r.text);
        if (lead) push('para', text, true);
        else if (r.cleanBullet || (inGroup && /^\p{L}[\p{L}-]{2,}$/u.test(r.text))) push(r.complete && (!inGroup || !r.marked) ? 'para' : 'list', boldLabel(text), r.complete && LABELLED_RE.test(text));
        else return;
      } else if (/:$/.test(r.text) && next?.kind === 'bullet') push('para', tidyPoint(r.text), true);
      else if (sentences.has(r)) push('para', boldLabel(r.text), r.paraStart || r.prev !== records[i - 1] || LABELLED_RE.test(r.text));
      else if (!r.complete && blocks.at(-1)?.type === 'para' && !r.paraStart && /[.!]$/.test(r.text) && sentences.has(r.prev)) push('para', r.text);
      else if (!r.complete && r.words >= 3 && r.words <= 40 && isCleanBullet(r.text) && /^["'“‘(]?[\p{Lu}\p{N}]/u.test(r.text)) push('list', boldLabel(tidyPoint(r.text)));
      else return;
      seen.add(key);
    });
    if (!blocks.length) return;
    const heading = part.title ?? (pi === 0 ? null : lastHeading);
    if (heading && heading !== lastHeading && dedupeKey(heading) !== dedupeKey(topic.title ?? '')) md.push(`## ${heading}`);
    else if (!md.length) md.push(`## ${t(lang, 'overview')}`);
    lastHeading = heading;
    for (const block of blocks) {
      if (block.type === 'list') md.push(block.items.map((item) => `- ${item}`).join('\n'));
      else if (block.type === 'quote') md.push(`> ${block.items[0]}`);
      else md.push(block.items.join(' '));
    }
  });
  const hints = (topic.extraHints ?? []).filter((r) => r.examHint && (r.complete || r.cleanBullet) && !seen.has(dedupeKey(r.text))).slice(0, 2);
  for (const r of hints) md.push(`> ${tidyPoint(r.text)}`);
  if (!md.length) md.push(`## ${t(lang, 'overview')}`);
  return md.join('\n\n');
};

/**
 * Builds the Topic fields.
 * @returns {{ title, summary, explanation, keyPoints, keyTerms, examples, isSupplementary, missingInfo, keyTermsDetailed, used }}
 */
export const buildTopicNotes = (topic, analysis, lang) => {
  // The notes quote the materials, so their headings are in the materials' language too. Only the
  // remark about thin materials speaks to the student in the language they chose.
  const tlang = Object.hasOwn(MESSAGES, topic.lang ?? '') ? topic.lang : Object.hasOwn(MESSAGES, analysis.lang ?? '') ? analysis.lang : lang;
  const ranked = topic.ranked;
  const items = ranked.map((r) => ({ vec: r.vec }));
  const scores = ranked.map((r) => r.score);
  const idxOf = new Map(ranked.map((r, i) => [r.id, i]));
  const used = new Set();
  const usedKeys = new Set();
  const markUsed = (r) => {
    used.add(r.id);
    usedKeys.add(dedupeKey(r.text));
  };
  const isDup = (r) => usedKeys.has(dedupeKey(r.text));

  const keyTerms = selectKeyTerms(topic, analysis);
  const defRecordIds = new Set(keyTerms.filter((k) => !k.fallback).map((k) => k.record.id));
  const listRecordIds = new Set(topic.lists.flatMap((l) => (l.records ?? []).map((r) => r.id)));

  // --- Summary: 2–3 central sentences ----------------------------------------
  const sentences = ranked.filter((r) => r.kind === 'sentence' && r.complete);
  const summaryCount = topic.words < 150 ? 2 : 3;
  const summaryIdx = selectMMR(items, scores, {
    count: summaryCount,
    filter: (i) => ranked[i].kind === 'sentence' && ranked[i].complete && ranked[i].words <= 40 && !ranked[i].example && !ranked[i].examHint && !ANAPHORA_RE.test(ranked[i].text),
  });
  let summaryRecords = summaryIdx.map((i) => ranked[i]).sort((a, b) => a.id - b.id);
  let summary;
  if (summaryRecords.length) {
    summaryRecords.forEach(markUsed);
    summary = summaryRecords.map((r) => r.text).join(' ');
  } else {
    const bullets = ranked.filter((r) => r.cleanBullet).sort((a, b) => b.score - a.score).slice(0, 3).sort((a, b) => a.id - b.id);
    bullets.forEach(markUsed);
    summaryRecords = bullets;
    summary = bullets.length ? `${bullets.map((r) => tidyPoint(r.text).replace(/[.;:]$/, '')).join('; ')}.` : '';
  }
  summary = clipWords(summary, 1200);

  // --- Examples ------------------------------------------------------------------
  const examples = topic.records
    .filter((r) => r.example && r.complete && !used.has(r.id) && !isDup(r) && r.words >= 8)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 4)
    .sort((a, b) => a.id - b.id);
  examples.forEach(markUsed);

  // --- Key points: short central statements and bullets -----------------------------
  const kpCount = Math.min(8, Math.max(4, Math.round(ranked.length * 0.3)));
  const kpIdx = selectMMR(items, scores, {
    count: kpCount,
    exclude: new Set([...used].map((id) => idxOf.get(id)).filter((i) => i !== undefined)),
    filter: (i) => {
      const r = ranked[i];
      if (isDup(r) || r.example || r.examHint || listRecordIds.has(r.id) || defRecordIds.has(r.id) || ANAPHORA_RE.test(r.text)) return false;
      if (r.kind === 'bullet') return r.cleanBullet && wordCount(r.text) >= 3;
      return r.complete && r.words <= 35;
    },
  });
  let keyPointRecords = kpIdx.map((i) => ranked[i]);
  if (keyPointRecords.length < 4) {
    // Small topics: allow definition sentences and longer sentences too.
    const extra = ranked
      .filter((r) => !used.has(r.id) && !keyPointRecords.includes(r) && !isDup(r) && !r.example && !r.examHint && !listRecordIds.has(r.id) && (r.complete || r.cleanBullet))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4 - keyPointRecords.length);
    keyPointRecords = [...keyPointRecords, ...extra];
  }
  keyPointRecords.sort((a, b) => a.id - b.id);
  keyPointRecords.forEach(markUsed);
  const keyPoints = keyPointRecords.map((r) => (r.kind === 'bullet' ? tidyPoint(r.text) : r.text));

  const explanation = buildExplanation(topic, tlang);

  const substantial = topic.records.filter((r) => r.complete || r.cleanBullet).length;
  const missingInfo = substantial < 4 || topic.words < 60 ? t(lang, 'missingInfo') : '';

  return {
    title: topic.title,
    summary,
    explanation: explanation.slice(0, 60000),
    keyPoints: keyPoints.map((p) => clipWords(p, 800)),
    keyTerms: keyTerms.map((k) => ({ term: k.term, definition: k.definition })),
    examples: examples.map((r) => clipWords(r.text, 1500)),
    isSupplementary: false,
    missingInfo,
    keyTermsDetailed: keyTerms,
    sources: buildSources(topic, analysis, keyTerms),
    summaryRecords,
    sentences,
  };
};
