/**
 * Practice questions from the analysed materials:
 *  MCQ A  "Which term matches this description?" (definition with the term masked)
 *  MCQ B  cloze: a key phrase blanked out of an important sentence
 *  MCQ C  "Which statement about <topic> is correct?" (one true sentence, three made false by
 *         swapping key terms — checked against the materials so they really are false)
 *  MCQ D  "Which description fits <term>?" (the definition among definitions of related terms)
 *  MCQ E  "Why is it so that …?" (the reason given in the materials among other reasons)
 *  MCQ F  "Which of these belongs to / is not part of <list>?"
 *  Open   the lecturer's own questions (answer: what the same slide says),
 *         define / explain / list / compare / example / criticism, with model answers assembled
 *         from the best supporting sentences.
 * Every question is validated with the same zod schema as the AI path.
 */
import { topicQuestionsSchema } from '../ai/json.js';
import { LANGUAGES } from '../ai/languages.js';
import { ANAPHORA_RE, COUNT_RE, termKey } from './analyze.js';
import { t } from './i18n.js';
import { containsPhrase, extractPhrases } from './keyphrases.js';
import { isStudyList, nearSynonym, recordSource, sameConcept } from './notes.js';
import { capitalize, contentStems, dedupeKey, isPhraseBreaker, squash, wordCount } from './text.js';
import { cosine } from './tfidf.js';

const MAX_QUESTIONS = 10;
const BLANK = '_____';
const NOUN_CONTEXT = new Set('the a an of and in on for with their its this that these those our his her every each real no any some between'.split(' '));

// ---------------------------------------------------------------------------
// Deterministic randomness
// ---------------------------------------------------------------------------

export const hashString = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const mulberry32 = (seed) => {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
};

/** Shuffles options deterministically (seeded by the prompt); returns the new correct index. */
export const shuffleOptions = (options, correctIndex, seedText) => {
  const rand = mulberry32(hashString(seedText));
  const order = options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { options: order.map((i) => options[i]), correctOptionIndex: order.indexOf(correctIndex) };
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const stemsOf = (key) => key.split(' ').filter(Boolean);
const overlaps = (a, b) => {
  const sa = new Set(stemsOf(a));
  return stemsOf(b).some((s) => sa.has(s));
};
const subsetOf = (a, b) => {
  const sb = new Set(stemsOf(b));
  return stemsOf(a).every((s) => sb.has(s));
};
const isAcronymText = (s) => /^\p{Lu}[\p{Lu}\d]{1,7}s?$/u.test(s);
const isPluralText = (s) => {
  const last = s.trim().split(/\s+/).at(-1)?.replace(/\(.*\)$/, '') ?? '';
  return /[^s]s$/i.test(last) || /ies$/i.test(last);
};

/** Same surface form, ignoring case, brackets and a plural ending. */
const sameForm = (surface, display) => {
  const norm = (x) => String(x).toLowerCase().replace(/\s*\([^)]*\)\s*/g, '').replace(/(?:es|s)$/, '').trim();
  return norm(surface) === norm(display);
};

/** Spans of a phrase key (and its acronym) inside a text. */
const spansOf = (text, keys, lang) => {
  const spans = extractPhrases(text, lang)
    .filter((p) => keys.includes(p.key))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const s of spans) if (!out.length || s.start >= out.at(-1).end) out.push(s);
  return out;
};

/** Replaces spans (and a directly following "(ACR)") with the blank. */
const mask = (text, spans) => {
  let out = '';
  let last = 0;
  for (const s of spans) {
    out += text.slice(last, s.start) + BLANK;
    last = s.end;
    const paren = text.slice(last).match(/^\s*\([^)]{1,12}\)/);
    if (paren) last += paren[0].length;
  }
  return out + text.slice(last);
};

const sourceSuffix = (record, analysis, lang) => {
  const src = record ? recordSource(record, analysis, lang) : '';
  return src ? ` (${src})` : '';
};

const quoteFor = (lang) => (['ru', 'uk', 'fr', 'es', 'ar'].includes(lang) ? ['«', '»'] : ['de', 'lt', 'pl'].includes(lang) ? ['„', '“'] : ['“', '”']);
const quoted = (s, lang) => {
  const [o, c] = quoteFor(lang);
  return `${o}${s}${c}`;
};

const matchCase = (display, answerSurface, entry) => {
  if (entry?.acronym || entry?.acronymOf || isAcronymText(display)) return display;
  if (/^\p{Ll}/u.test(answerSurface)) {
    if (entry?.properNoun && /^\p{Lu}/u.test(display) && !/^(?:[\p{Lu}][\p{Ll}'’-]*\s?)+$/u.test(display)) return display;
    if (entry?.properNoun && /['’]s\b/.test(display)) return display; // "Porter's Five Forces"
    return display.replace(/(^|\s)\p{Lu}(?=\p{Ll})/gu, (m) => m.toLowerCase());
  }
  return capitalize(display);
};

/** "a ideation" → "an ideation" after a replacement. */
const fixArticles = (text) =>
  text.replace(/\b([Aa])n?\s+(?=(\p{L}+))/gu, (m, a, word) => {
    const vowel = /^[aeiou]/i.test(word) && !/^(?:uni|use|usu|eu|one)/i.test(word);
    return `${a}${vowel ? 'n' : ''} `;
  });

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

/**
 * @param {object} topic   analysed topic (records, phrases, lists, ranked …)
 * @param {object} notes   result of buildTopicNotes for this topic
 * @param {object} analysis corpus analysis (+ keyTermPool set by the engine)
 * @param {string} lang    explanation language
 */
export const buildTopicQuestions = (topic, notes, analysis, lang) => {
  const qlang = topic.lang && Object.hasOwn(LANGUAGES, topic.lang) ? topic.lang : 'en';
  const plang = analysis.lang;
  const { phraseIndex } = analysis;
  const keyTerms = notes.keyTermsDetailed ?? [];
  const topicTitle = topic.title;
  const usedRecords = new Set();
  const usedTerms = new Map(); // key → count
  const out = { termMatch: [], cloze: [], trueStatement: [], definitionOf: [], reason: [], belongs: [], notPart: [], discussion: [], define: [], explain: [], list: [], compare: [], example: [], criticism: [] };

  const allRecords = analysis.records;
  const hintText = [...allRecords, ...(topic.extraHints ?? [])]
    .filter((r) => r.examHint && topic.materialIndexes.includes(r.material))
    .map((r) => r.text.toLowerCase())
    .join(' ');
  const scoreCut = (() => {
    const s = topic.ranked.map((r) => r.score).sort((a, b) => b - a);
    return s[Math.floor(s.length * 0.25)] ?? Infinity;
  })();

  const likelihoodOf = ({ entry, records = [], type }) => {
    let score = 0;
    if (entry?.headingTopics?.size) score += 2;
    if (records.some((r) => r.emphasis || r.prev?.emphasis)) score += 2;
    if (entry?.materials?.size >= 2) score += 1;
    if (records.some((r) => (r.score ?? 0) >= scoreCut)) score += 1;
    if (entry && analysis.defsByKey.get(entry.key)?.[0]?.strength >= 2.6) score += 1;
    const typeHints = {
      define: /defin|key terms|terms/,
      termMatch: /defin|key terms|terms/,
      compare: /compar|differen|contrast/,
      criticism: /critic|limitation|weakness/,
      example: /example|apply|case/,
      list: /list|name|stages|types|levels|steps|five|four|three/,
      explain: /explain|describe|discuss/,
    };
    if (hintText && typeHints[type]?.test(hintText)) score += 2;
    if (hintText && entry && containsPhrase(contentStems(hintText, plang), entry.key)) score += 2;
    return score >= 5 ? 'high' : score >= 2 ? 'medium' : 'low';
  };

  // --- Distractor pool -------------------------------------------------------------
  const poolMap = new Map();
  const keyTermsSet = new Set([...keyTerms, ...(analysis.keyTermPool ?? [])].filter((k) => !k.fallback).map((k) => k.key));
  // Headings are not answers: a phrase seen only in headings ("Learning Objectives", "Risks in
  // International Trade") or a combined topic title ("Culture & Origin") would be an odd option.
  const headingOnly = (entry) => entry && entry.headingTopics?.size > 0 && (entry.topicCounts?.size ?? 0) === 0 && !analysis.defsByKey.has(entry.key);
  const addPool = (key, display, entry, sourceTopic, weight) => {
    if (!key || !display || poolMap.has(key)) return;
    if (headingOnly(entry) || (/\s&\s/.test(display) && !analysis.defsByKey.has(key))) return;
    if (display.length > 80 || wordCount(display) > 6) return;
    if (wordCount(display) === 1 && /(?:ing|ed)$/i.test(display) && !keyTermsSet.has(key)) return;
    poolMap.set(key, { key, display, entry, topic: sourceTopic, weight });
  };
  for (const kt of keyTerms) if (!kt.fallback || kt.entry?.termy) addPool(kt.key, kt.term, kt.entry, topic.index, 3);
  for (const kt of analysis.keyTermPool ?? []) if (!kt.fallback || kt.entry?.termy) addPool(kt.key, kt.term, kt.entry, kt.topic, 2);
  for (const p of topic.phrases) if (p.entry.termy) addPool(p.entry.key, p.entry.display, p.entry, topic.index, 1.5);
  for (const p of analysis.globalPhrases ?? []) if (p.termy) addPool(p.key, p.display, p, -1, 1);
  const pool = [...poolMap.values()];

  const pickDistractors = (correct, { excludeStems = [], plural = null, seed, count = 3, sameShape = true, forbidden = [] }) => {
    const correctAcr = isAcronymText(correct.display) || /\([\p{Lu}\d]{2,8}\)$/u.test(correct.display);
    const scored = [];
    for (const d of pool) {
      if (d.key === correct.key || nearSynonym(d.key, correct.key)) continue;
      if (subsetOf(d.key, correct.key) || subsetOf(correct.key, d.key)) continue;
      if (dedupeKey(d.display) === dedupeKey(correct.display)) continue;
      if (excludeStems.length && containsPhrase(excludeStems, d.key)) continue;
      if (forbidden.some((f) => f && (d.key === f || sameConcept(d.key, f)))) continue;
      if (d.entry?.aliasFor === correct.key || correct.entry?.aliasFor === d.key) continue;
      if (analysis.aliasPairs?.has(`${d.key}|${correct.key}`)) continue; // another name for the answer
      let s = d.weight + (d.topic === topic.index ? 1.5 : 0);
      const dAcr = isAcronymText(d.display) || /\([\p{Lu}\d]{2,8}\)$/u.test(d.display);
      if (sameShape && correctAcr === dAcr) s += 1.5;
      const wd = Math.abs(wordCount(d.display) - wordCount(correct.display));
      s += wd === 0 ? 1.5 : wd === 1 ? 0.5 : -1;
      if (plural !== null) s += isPluralText(d.display) === plural ? 1.5 : -1.5;
      if (Boolean(d.entry?.properNoun) === Boolean(correct.entry?.properNoun)) s += 0.5;
      if (overlaps(d.key, correct.key)) s += 0.5; // shares a head word: plausible
      s += (hashString(`${seed}|${d.key}`) % 100) / 1000;
      scored.push({ d, s });
    }
    scored.sort((a, b) => b.s - a.s);
    const chosen = [];
    for (const { d } of scored) {
      if (chosen.some((c) => nearSynonym(c.key, d.key) || subsetOf(c.key, d.key) || subsetOf(d.key, c.key) || dedupeKey(c.display) === dedupeKey(d.display))) continue;
      chosen.push(d);
      if (chosen.length >= count) break;
    }
    return chosen.length >= count ? chosen : null;
  };

  const mcq = (type, { prompt, correct, distractors, modelAnswer, explanation, difficulty, likelihood }) => {
    const options = [correct, ...distractors].map((o) => squash(o));
    if (new Set(options.map(dedupeKey)).size !== options.length) return null;
    const shuffled = shuffleOptions(options, 0, prompt);
    return { type: 'mcq', prompt, options: shuffled.options, correctOptionIndex: shuffled.correctOptionIndex, modelAnswer, explanation, difficulty, likelihood, _kind: type };
  };

  // --- MCQ A: which term matches this description? --------------------------------
  const strongTerms = keyTerms.filter((k) => !k.fallback && k.def.strength >= 1.4 && k.def.sentence);
  for (const kt of strongTerms) {
    if (out.termMatch.length >= 3) break;
    const def = kt.def;
    let description;
    if (def.kind === 'colon' || def.kind === 'reversed-pronoun' || def.kind === 'reversed') description = kt.definition;
    else {
      const keys = [kt.key];
      if (kt.entry?.acronymOf) keys.push(kt.entry.acronymOf.toLowerCase());
      const forms = [def.term, kt.term, kt.entry?.acronymOf].filter(Boolean);
      const spans = spansOf(def.sentence, keys, plang).filter((sp) => forms.some((f) => sameForm(def.sentence.slice(sp.start, sp.end), f)));
      if (!spans.length) continue;
      description = mask(def.sentence, spans);
    }
    if (!description || wordCount(description) < 5) continue;
    // The answer must not be guessable from words left in the description.
    const left = contentStems(description.replaceAll(BLANK, ' '), plang);
    const leftText = ` ${description.toLowerCase()} `;
    if ([def.term, kt.term].filter(Boolean).some((f) => leftText.includes(` ${f.toLowerCase().replace(/\s*\([^)]*\)/g, '').replace(/s$/, '')}`))) continue;
    const verbAfter = description.match(new RegExp(`${BLANK}\\s+(\\p{L}+)`, 'u'))?.[1]?.toLowerCase();
    const plural = ['are', 'were', 'have', 'refer', 'mean', 'include', 'consist', 'describe'].includes(verbAfter) ? true : ['is', 'was', 'has', 'refers', 'means', 'stands', 'includes', 'describes', 'consists'].includes(verbAfter) ? false : null;
    const correct = { key: kt.key, display: kt.term, entry: kt.entry };
    const distractors = pickDistractors(correct, { excludeStems: left, plural, seed: kt.key });
    if (!distractors) continue;
    // Distractors whose own definition says nearly the same are not clearly wrong.
    const defVec = def.record?.vec;
    if (defVec && distractors.some((d) => {
      const other = analysis.defsByKey.get(d.key)?.[0]?.record?.vec;
      return other && cosine(other, defVec) > 0.6;
    })) continue;
    const prompt = `${t(qlang, 'qTermMatch')}\n\n${quoted(description, qlang)}`;
    const q = mcq('termMatch', {
      prompt,
      correct: capitalize(kt.term),
      distractors: distractors.map((d) => capitalize(d.display)),
      modelAnswer: `${capitalize(kt.term)}: ${kt.definition}`,
      explanation: t(lang, 'eTerm', { term: kt.term, src: sourceSuffix(def.record, analysis, lang) }),
      difficulty: 'easy',
      likelihood: likelihoodOf({ entry: kt.entry, records: [def.record], type: 'termMatch' }),
    });
    if (q) {
      out.termMatch.push(q);
      usedRecords.add(def.record.id);
      usedTerms.set(kt.key, (usedTerms.get(kt.key) || 0) + 1);
    }
  }

  // --- MCQ D: which description fits the term? ------------------------------------
  {
    const hasTerm = (text, k) => containsPhrase(contentStems(text, plang), k.key);
    const describable = (k) => !k.fallback && k.def.strength >= 2 && wordCount(k.definition) >= 5 && k.definition.length <= 240 && !hasTerm(k.definition, k);
    const all = [...keyTerms, ...(analysis.keyTermPool ?? []).filter((k) => k.topic !== topic.index)].filter(describable);
    for (const kt of keyTerms.filter(describable)) {
      if (out.definitionOf.length >= 2) break;
      if (usedTerms.has(kt.key) && keyTerms.length > 3) continue;
      const others = [];
      for (const o of all) {
        if (others.length >= 3) break;
        if (o.key === kt.key || nearSynonym(o.key, kt.key) || overlaps(o.key, kt.key) || others.some((x) => nearSynonym(x.key, o.key))) continue;
        const ratio = o.definition.length / kt.definition.length;
        if (ratio < 0.4 || ratio > 2.5 || hasTerm(o.definition, kt)) continue;
        if (o.record?.vec && kt.record?.vec && cosine(o.record.vec, kt.record.vec) > 0.5) continue;
        others.push(o);
      }
      if (others.length < 3) continue;
      const q = mcq('definitionOf', {
        prompt: t(qlang, 'qDefinitionOf', { term: kt.term }),
        correct: capitalize(kt.definition),
        distractors: others.map((o) => capitalize(o.definition)),
        modelAnswer: `${capitalize(kt.term)}: ${kt.definition}`,
        explanation: t(lang, 'eTerm', { term: kt.term, src: sourceSuffix(kt.record, analysis, lang) }),
        difficulty: 'medium',
        likelihood: likelihoodOf({ entry: kt.entry, records: [kt.record], type: 'define' }),
      });
      if (q) {
        out.definitionOf.push(q);
        usedTerms.set(kt.key, (usedTerms.get(kt.key) || 0) + 1);
      }
    }
  }

  // --- MCQ E: why? ------------------------------------------------------------------
  if (plang === 'en') {
    const reasonOf = (r) => {
      if (!r.complete || r.question || r.words > 45 || r.text.includes('“')) return null;
      const m = r.text.match(/^(.{20,200}?),?\s+because\s+(?!of\b)([^;]{15,170})\.$/);
      if (!m || ANAPHORA_RE.test(m[1]) || /\b(?:not|partly|only|simply|precisely|just)$/i.test(m[1]) || wordCount(m[1]) < 5) return null;
      return { r, claim: m[1].trim(), reason: m[2].trim() };
    };
    analysis.reasons ??= allRecords.map(reasonOf).filter(Boolean);
    for (const own of analysis.reasons.filter((x) => x.r.topic === topic.index)) {
      if (out.reason.length >= 2) break;
      const others = analysis.reasons
        .filter((x) => x !== own && cosine(x.r.vec, own.r.vec) < 0.3 && x.reason.length / own.reason.length < 2.6 && own.reason.length / x.reason.length < 2.6)
        .sort((a, b) => Number(b.r.topic === topic.index) - Number(a.r.topic === topic.index) || (hashString(`${own.r.id}|${a.r.id}`) % 97) - (hashString(`${own.r.id}|${b.r.id}`) % 97))
        .slice(0, 3);
      const next = topic.records.find((x) => x.prev === own.r && x.complete && x.part === own.r.part);
      const answer = [own.r.text, next?.text].filter(Boolean).join(' ');
      const common = { modelAnswer: answer, likelihood: likelihoodOf({ records: [own.r], type: 'explain' }) };
      const q =
        others.length === 3
          ? mcq('reason', {
              ...common,
              prompt: `${t(qlang, 'qWhy')}\n\n${quoted(`${own.claim}.`, qlang)}`,
              correct: `${capitalize(own.reason)}.`,
              distractors: others.map((x) => `${capitalize(x.reason)}.`),
              explanation: t(lang, 'eSentence', { sentence: own.r.text, src: sourceSuffix(own.r, analysis, lang) }),
              difficulty: 'medium',
            })
          : { type: 'open', prompt: `${t(qlang, 'qWhy')}\n\n${quoted(`${own.claim}.`, qlang)}`, options: [], correctOptionIndex: null, explanation: t(lang, 'eOpen', { src: sourceSuffix(own.r, analysis, lang) }), difficulty: 'medium', ...common, _kind: 'reason' };
      if (q) {
        out.reason.push(q);
        usedRecords.add(own.r.id);
      }
    }
  }

  // --- MCQ F: does it belong to the list? -----------------------------------------------
  {
    const usable = (l) => l.lead && l.items?.length >= 3 && l.items.length <= 12 && isStudyList(l) && wordCount(l.lead) >= 2 && wordCount(l.lead) <= 12 && l.items.every((it) => wordCount(it) <= 14) && !/\?/.test(l.lead);
    const nameOf = (it) => {
      const head = it.split(/:\s|\s[–—-]\s/)[0];
      return capitalize(squash(wordCount(head) >= 1 && wordCount(head) <= 8 ? head : it).replace(/[.;,]$/, ''));
    };
    analysis.studyLists ??= analysis.topics.flatMap((x) => x.lists.filter(usable).map((l) => ({ ...l, topic: x.index, title: x.title, stems: new Set(l.items.flatMap((it) => contentStems(it, plang)).concat(contentStems(l.lead, plang))) })));
    const own = analysis.studyLists.filter((l) => l.topic === topic.index).sort((a, b) => b.items.length - a.items.length);
    const foreign = (list, count, seed) => {
      const pickedItems = [];
      const lengths = list.items.map((x) => wordCount(nameOf(x))).sort((a, b) => a - b);
      const size = lengths[Math.floor(lengths.length / 2)];
      for (const other of [...analysis.studyLists].sort((a, b) => Number(b.topic === topic.index) - Number(a.topic === topic.index) || (hashString(seed + a.lead) % 101) - (hashString(seed + b.lead) % 101))) {
        if (dedupeKey(other.lead) === dedupeKey(list.lead)) continue;
        const it = other.items.find((x) => {
          const stems = contentStems(x, plang);
          const words = wordCount(nameOf(x));
          if (/^\d/.test(x) || words < size - 2 || words > size + 3 || (words < 2 && size > 1)) return false;
          return stems.length && !stems.some((s) => list.stems.has(s)) && !pickedItems.some((p) => contentStems(p, plang).some((s) => stems.includes(s))) && wordCount(nameOf(x)) <= 8;
        });
        if (it) pickedItems.push(it);
        if (pickedItems.length >= count) break;
      }
      return pickedItems.length >= count ? pickedItems : null;
    };
    own.slice(0, 2).forEach((list, li) => {
      const items = [...list.items].map(nameOf).filter((x) => wordCount(x) <= 8);
      if (items.length < 3) return;
      const heading = capitalize(squash(list.lead).replace(/:$/, ''));
      const record = list.leadRecord ?? list.records?.[0] ?? list.record;
      const modelAnswer = `${heading}:\n${list.items.map((it) => `- ${capitalize(it)}`).join('\n')}`;
      const likelihood = likelihoodOf({ records: [record].filter(Boolean), type: 'list' });
      const explanation = t(lang, 'eList', { heading, list: items.join('; '), src: sourceSuffix(record, analysis, lang) });
      if (li === 0) {
        const wrong = foreign(list, 1, heading);
        const inside = items.slice().sort((a, b) => (hashString(heading + a) % 89) - (hashString(heading + b) % 89)).slice(0, 3);
        const q = wrong && mcq('notPart', { prompt: t(qlang, 'qNotPart', { heading }), correct: nameOf(wrong[0]), distractors: inside, modelAnswer, explanation, difficulty: 'medium', likelihood });
        if (q) out.notPart.push(q);
      } else {
        const wrong = foreign(list, 3, heading);
        const right = items[hashString(heading) % items.length];
        const q = wrong && mcq('belongs', { prompt: t(qlang, 'qBelongs', { heading }), correct: right, distractors: wrong.map(nameOf), modelAnswer, explanation, difficulty: 'easy', likelihood });
        if (q) out.belongs.push(q);
      }
    });
  }

  // --- MCQ B: cloze ----------------------------------------------------------------
  const topPhraseScore = new Map(topic.phrases.map((p) => [p.entry.key, p.score]));
  const keyTermKeys = new Set(keyTerms.map((k) => k.key));
  const clozeCandidates = topic.ranked
    .filter((r) => r.kind === 'sentence' && r.complete && r.words >= 8 && r.words <= 35 && !ANAPHORA_RE.test(r.text) && !r.examHint && !usedRecords.has(r.id))
    .sort((a, b) => b.score - a.score);
  for (const r of clozeCandidates) {
    if (out.cloze.length >= 3) break;
    const phrases = extractPhrases(r.text, plang)
      .map((p) => ({ p, entry: phraseIndex.get(p.key) }))
      .filter(({ entry }) => entry?.termy && topPhraseScore.has(entry.key))
      .filter(({ p }) => r.text[p.start - 1] !== '-' && r.text[p.end] !== '-' && !/^\p{L}/u.test(r.text[p.end] ?? ''))
      .filter(({ p }) => {
        if (p.full) return true;
        // Not a modifier inside a longer noun phrase ("change in _____ volume") …
        const next = r.text.slice(p.end).match(/^\s+([\p{L}\p{N}][\p{L}\p{N}'’-]*)/u)?.[1];
        if (next && !/^\d/.test(next) && !isPhraseBreaker(next.toLowerCase(), plang)) return false;
        // … and not the end of a compound whose start gives it away ("a letter of _____").
        const head = r.text.slice(0, p.start).match(/([\p{L}'’-]+)\s+(?:of|for)\s+$/u)?.[1];
        return !(head && !isPhraseBreaker(head.toLowerCase(), plang));
      })
      .filter(({ p, entry }) => {
        if (p.words > 1 || keyTermKeys.has(entry.key) || plang !== 'en') return true;
        const surface = r.text.slice(p.start, p.end);
        return Boolean(p.prevWord) && NOUN_CONTEXT.has(p.prevWord) && !/(?:ing|ed)$/i.test(surface) && sameForm(surface, entry.display);
      })
      .filter(({ p }) => {
        // The answer must not be given away elsewhere in the sentence.
        const others = contentStems(r.text.slice(0, p.start) + ' ' + r.text.slice(p.end), plang);
        return !stemsOf(p.key).some((x) => others.includes(x));
      })
      .map(({ p, entry }) => ({
        p,
        entry,
        s: topPhraseScore.get(entry.key) + (keyTermKeys.has(entry.key) ? 3 : 0) + (p.words >= 2 ? 1.5 : 0) + (p.full ? 2 : 0) - (p.start === 0 ? 2 : 0) - (usedTerms.get(entry.key) || 0) * 2,
      }))
      .sort((a, b) => b.s - a.s);
    const best = phrases.find((x) => !usedTerms.has(x.entry.key));
    if (!best || best.s <= 0) continue;
    const surface = r.text.slice(best.p.start, best.p.end);
    const sentenceStems = r.stems;
    const correct = { key: best.entry.key, display: surface, entry: best.entry };
    const distractors = pickDistractors(correct, { excludeStems: sentenceStems, plural: isPluralText(surface), seed: r.text, sameShape: true });
    if (!distractors) continue;
    // A single name ("Burns and _____") needs other names as options, not concepts.
    if (best.entry.properNoun && best.p.words === 1 && !isAcronymText(surface) && distractors.filter((d) => d.entry?.properNoun).length < 2) continue;
    const variants = distractors.map((d) => matchCase(d.display, surface, d.entry));
    if (/\b[Aa]n?\s+$/.test(r.text.slice(0, best.p.start))) continue; // "a/an _____" would give the answer away
    const before = r.text.slice(0, best.p.start);
    const after = r.text.slice(best.p.end);
    if (variants.some((v) => analysis.corpusKeys.has(squash(before + v + after).toLowerCase()))) continue;
    const prompt = `${t(qlang, 'qCloze')}\n\n${quoted(`${before}${BLANK}${after}`, qlang)}`;
    const q = mcq('cloze', {
      prompt,
      correct: surface,
      distractors: variants,
      modelAnswer: r.text,
      explanation: t(lang, 'eCloze', { answer: surface, sentence: r.text, src: sourceSuffix(r, analysis, lang) }),
      difficulty: 'medium',
      likelihood: likelihoodOf({ entry: best.entry, records: [r], type: 'cloze' }),
    });
    if (q) {
      out.cloze.push(q);
      usedRecords.add(r.id);
      usedTerms.set(best.entry.key, (usedTerms.get(best.entry.key) || 0) + 1);
    }
  }

  // --- MCQ C: which statement is correct? ------------------------------------------
  // False options swap "sibling" terms (terms defined in this topic, items of one list), e.g.
  // "Sensing is the ability to identify …" → "Seizing is the ability to identify …".
  {
    const siblings = new Map();
    const familyOf = (kt) => {
      if (kt.def?.kind === 'colon') return 'colon';
      const v = String(kt.def?.verb ?? '').replace(/^(?:is|are|was|were)$/, 'be').replace(/^means?$/, 'mean').replace(/^refers? to$/, 'refer');
      return `${kt.def?.kind ?? 'x'}:${v}`;
    };
    for (const kt of keyTerms) {
      if (kt.fallback) continue;
      const display = kt.def?.term ?? kt.term;
      siblings.set(kt.key, { key: kt.key, display, words: wordCount(display), entry: kt.entry, family: familyOf(kt) });
    }
    topic.lists.forEach((list, li) => {
      for (const it of list.items ?? []) {
        const head = it.split(/:\s|\s[–—-]\s/)[0];
        if (wordCount(head) > 4) continue;
        const key = termKey(head, plang);
        if (key && !siblings.has(key)) siblings.set(key, { key, display: head, words: wordCount(head), entry: phraseIndex.get(key), family: `list${li}` });
      }
    });

    const statementPool = topic.ranked
      .filter((r) => r.kind === 'sentence' && r.complete && r.words >= 6 && r.words <= 32 && !ANAPHORA_RE.test(r.text) && !r.examHint && !r.example && !/^[^:.]{2,50}:\s/.test(r.text))
      .sort((a, b) => b.score - a.score);
    const swapIn = (s) => {
      const found = extractPhrases(s.text, plang).filter(
        (ph) => ph.full && siblings.has(ph.key) && s.text[ph.start - 1] !== '-' && s.text[ph.end] !== '-' && sameForm(s.text.slice(ph.start, ph.end), siblings.get(ph.key).display),
      );
      for (const ph of found) {
        const surface = s.text.slice(ph.start, ph.end);
        const from = siblings.get(ph.key);
        for (const rep of siblings.values()) {
          if (rep.family !== from.family) continue;
          if (rep.key === ph.key || overlaps(rep.key, ph.key) || containsPhrase(s.stems, rep.key)) continue;
          if (Math.abs(rep.words - from.words) > 1 || isPluralText(rep.display) !== isPluralText(surface)) continue;
          // Not inside an enumeration ("empathise, define, ideate, prototype and test").
          const beforeText = s.text.slice(Math.max(0, ph.start - 2), ph.start);
          const afterText = s.text.slice(ph.end, ph.end + 5);
          if (/,\s$/.test(beforeText) || /^(?:,|\s+and\s|\s+or\s)/.test(afterText) || /\band\s$/.test(s.text.slice(Math.max(0, ph.start - 4), ph.start))) continue;
          // A term glossed in brackets ("FCA (Free Carrier)", "(EXW)") would contradict its gloss,
          // and the second side of a comparison ("higher … than CIF") need not become false.
          if (/^\s*\(/.test(afterText) || /\(\s*$/.test(beforeText) || /\bthan\s+(?:the\s+|a\s+|an\s+)?$/i.test(s.text.slice(Math.max(0, ph.start - 12), ph.start))) continue;
          if (nearSynonym(rep.key, ph.key) || analysis.aliasPairs?.has(`${rep.key}|${ph.key}`)) continue;
          const replacement = ph.start === 0 ? capitalize(rep.display) : matchCase(rep.display, surface, rep.entry);
          const text = fixArticles(s.text.slice(0, ph.start) + replacement + s.text.slice(ph.end));
          if (analysis.corpusKeys.has(squash(text).toLowerCase())) continue;
          // Really false? No sentence in the materials says the same about the replacement.
          const restSet = new Set(s.stems.filter((x) => !stemsOf(ph.key).includes(x)));
          const supported = allRecords.some((o) => {
            if (o.id === s.id || !containsPhrase(o.stems, rep.key)) return false;
            let hit = 0;
            for (const x of new Set(o.stems)) if (restSet.has(x)) hit += 1;
            return restSet.size > 0 && hit / restSet.size >= 0.5;
          });
          if (!supported) return text;
        }
      }
      return null;
    };
    const truth = statementPool.find((r) => !usedRecords.has(r.id));
    if (truth && siblings.size >= 2) {
      const variants = [];
      for (const s of statementPool) {
        if (variants.length >= 3) break;
        if (s.id === truth.id) continue;
        const made = swapIn(s);
        if (!made) continue;
        const ratio = made.length / truth.text.length;
        if (ratio < 0.45 || ratio > 2.2) continue;
        if (!variants.some((v) => dedupeKey(v) === dedupeKey(made)) && dedupeKey(made) !== dedupeKey(truth.text)) variants.push(made);
      }
      if (variants.length === 3) {
        const prompt = t(qlang, 'qTrue', { topic: topicTitle });
        const q = mcq('trueStatement', {
          prompt,
          correct: truth.text,
          distractors: variants,
          modelAnswer: truth.text,
          explanation: t(lang, 'eTrue', { src: sourceSuffix(truth, analysis, lang) }),
          difficulty: 'medium',
          likelihood: likelihoodOf({ records: [truth], type: 'explain' }),
        });
        if (q) {
          out.trueStatement.push(q);
          usedRecords.add(truth.id);
        }
      }
    }
  }

  // --- Open questions -----------------------------------------------------------------
  const sentencesWith = (key, exclude = new Set()) =>
    topic.records
      .filter((r) => r.complete && r.kind === 'sentence' && !exclude.has(r.id) && containsPhrase(r.stems, key))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const joinAnswer = (records) => {
    const seen = new Set();
    const list = [];
    for (const r of records) {
      if (!r || seen.has(r.id)) continue;
      if (ANAPHORA_RE.test(r.text) && !(r.prev && seen.has(r.prev.id))) continue;
      seen.add(r.id);
      list.push(r);
    }
    // Bullets start a new line; " - " inside a sentence or bullet text is left alone.
    return list.map((r, i) => (r.kind === 'bullet' ? `${i ? '\n' : ''}- ${capitalize(r.text)}` : `${i && list[i - 1].kind === 'bullet' ? '\n' : i ? ' ' : ''}${r.text}`)).join('');
  };
  const openQ = (type, { prompt, modelAnswer, record, entry, records = [], difficulty }) => {
    if (!modelAnswer || wordCount(modelAnswer) < 6) return null;
    return {
      type: 'open',
      prompt,
      options: [],
      correctOptionIndex: null,
      modelAnswer: modelAnswer.slice(0, 8000),
      explanation: t(lang, 'eOpen', { src: sourceSuffix(record, analysis, lang) }),
      difficulty,
      likelihood: likelihoodOf({ entry, records: records.length ? records : [record].filter(Boolean), type }),
      _kind: type,
    };
  };

  // The lecturer's own questions: the answer is what the same slide or section says.
  for (const r of topic.records) {
    if (out.discussion.length >= 3) break;
    if (!r.question || r.activity || r.words < 6 || r.words > 45 || /\|/.test(r.text) || !/^["'“‘]?\p{Lu}/u.test(r.text)) continue;
    const place = topic.records.filter((x) => x.part === r.part && x.slide === r.slide && x.page === r.page && !x.question && !x.activity);
    let body = place.filter((x) => x.complete || x.cleanBullet);
    if (body.length > 7) {
      const near = body.filter((x) => cosine(x.vec, r.vec) > 0 || Math.abs(x.index - r.index) <= 4);
      body = near.slice(0, 7);
    }
    if (body.reduce((n, x) => n + x.words, 0) < 18) continue;
    // The slide must speak about what is asked; otherwise there is no answer in the materials.
    const told = new Set(body.flatMap((x) => x.stems));
    if (new Set(r.stems.filter((s) => told.has(s))).size < 2) continue;
    const asked = r.text.replace(/^(?:questions?|discuss(?:ion)?|think|reflect(?:ion)?)\s*:\s*/i, '');
    const title = topic.parts[r.part]?.title;
    const q = openQ('discussion', {
      prompt: title && dedupeKey(title) !== dedupeKey(r.text) ? `${title}\n\n${asked}` : asked,
      modelAnswer: joinAnswer(body),
      record: r,
      records: body,
      difficulty: 'hard',
    });
    if (q) out.discussion.push(q);
  }

  // Define
  for (const kt of strongTerms.filter((k) => k.def.strength >= 2 && !/\?$/.test(k.definition)).slice(0, 2)) {
    const defRecord = kt.def.record;
    const support = sentencesWith(kt.key, new Set([defRecord.id])).filter((r) => r.words <= 40 && !r.example).slice(0, 2);
    const example = sentencesWith(kt.key, new Set([defRecord.id])).find((r) => r.example);
    const body = [defRecord, ...support.sort((a, b) => a.id - b.id), example].filter(Boolean);
    const q = openQ('define', {
      prompt: t(qlang, 'qDefine', { term: kt.term }),
      modelAnswer: joinAnswer(body),
      record: defRecord,
      entry: kt.entry,
      records: body,
      difficulty: 'easy',
    });
    if (q) out.define.push(q);
  }

  // Explain the topic
  {
    const sentenceRecords = (notes.summaryRecords ?? []).filter((r) => r.kind === 'sentence');
    const extra = topic.ranked.filter((r) => r.kind === 'sentence' && r.complete && !sentenceRecords.includes(r) && !ANAPHORA_RE.test(r.text) && !r.examHint).sort((a, b) => b.score - a.score).slice(0, 3);
    const body = [...sentenceRecords, ...extra].sort((a, b) => a.id - b.id);
    if (body.length >= 3) {
      const q = openQ('explain', {
        prompt: t(qlang, 'qExplainTopic', { topic: topicTitle }),
        modelAnswer: joinAnswer(body),
        record: body[0],
        records: body,
        difficulty: 'medium',
      });
      if (q) out.explain.push(q);
    }
  }

  // List
  {
    const list = topic.lists
      .filter((l) => (l.items?.length ?? 0) >= 3 && l.items.length <= 10 && isStudyList(l))
      .sort((a, b) => (a.kind === 'count' ? 0 : 1) - (b.kind === 'count' ? 0 : 1))[0];
    if (list) {
      const n = list.items.length;
      const leadText = list.kind === 'count' ? list.span : list.lead;
      const countSpan = list.kind === 'count' ? list.span : null;
      let prompt;
      const leadCount = !countSpan && list.lead && qlang === 'en' ? COUNT_RE.exec(list.lead) : null;
      const leadSpan = leadCount ? squash(`the ${leadCount[1]} ${leadCount[2]}${leadCount[3] || ''}`) : null;
      if (countSpan && /\sof\s/i.test(countSpan) && qlang === 'en') prompt = t(qlang, 'qList', { span: countSpan });
      else if (leadSpan && /\sof\s/i.test(leadSpan)) prompt = t(qlang, 'qList', { span: leadSpan });
      else if (countSpan && qlang === 'en') {
        const m = COUNT_RE.exec(countSpan);
        if (m && topicTitle.toLowerCase().includes(`${m[1]} ${m[2]}`.toLowerCase())) prompt = t(qlang, 'qList', { span: topicTitle.replace(/^The\s/, 'the ') });
        else prompt = m ? t(qlang, 'qListNoun', { count: m[1], noun: m[2], heading: topicTitle }) : t(qlang, 'qListHeading', { n, heading: topicTitle });
      } else {
        const leadClean = list.lead ? squash(list.lead).replace(/\s+(?:the following|as follows)$/i, '') : '';
        const leadNoun = qlang === 'en' && leadClean ? leadClean.match(/^(?:the|these|its|their)\s+([\p{L}\s-]{3,40}?)\s+(?:are|is|include|includes)$/iu)?.[1] : null;
        if (leadNoun) prompt = t(qlang, 'qListNoun', { count: n, noun: leadNoun, heading: topicTitle });
        else prompt = t(qlang, 'qListHeading', { n, heading: list.kind === 'bullets' && list.lead && wordCount(list.lead) <= 8 ? list.lead : topicTitle });
      }
      const leadRecord = list.record ?? list.leadRecord ?? null;
      const itemSentences = list.items
        .map((it) => {
          const first = contentStems(it, plang)[0];
          return first ? topic.records.find((r) => r.kind === 'sentence' && r.complete && r.stems[0] === first && r.id !== leadRecord?.id) : null;
        })
        .filter(Boolean);
      const answer = [leadRecord?.complete ? leadRecord.text : leadText ? `${capitalize(leadText)}:` : '', ...list.items.map((it) => `- ${capitalize(it)}`)].filter(Boolean).join('\n');
      const detail = itemSentences.length ? `\n\n${[...new Set(itemSentences)].map((r) => r.text).join(' ')}` : '';
      const q = openQ('list', { prompt, modelAnswer: answer + detail, record: leadRecord ?? list.records?.[0], records: [leadRecord, ...(list.records ?? [])].filter(Boolean), difficulty: 'medium' });
      if (q) out.list.push(q);
    }
  }

  // Compare: sibling definitions next to each other ("Hygiene factors are …" / "Motivators are …")
  // or two key terms on both sides of a contrast ("whereas", "while", "unlike" …).
  {
    const candidates = [];
    const defined = keyTerms.filter((k) => !k.fallback && k.def.strength >= 2 && k.def.record && (k.def.kind !== 'colon' || wordCount(k.definition) >= 8));
    const fam = (k) => String(k.def.verb ?? '').replace(/^(?:is|are|was|were)$/, 'be').replace(/^means?$/, 'mean');
    for (let i = 0; i < defined.length; i += 1) {
      for (let j = i + 1; j < defined.length; j += 1) {
        const a = defined[i];
        const b = defined[j];
        if (Math.abs(a.def.record.id - b.def.record.id) > 2 || overlaps(a.key, b.key) || fam(a) !== fam(b)) continue;
        if (isPluralText(a.def.term) !== isPluralText(b.def.term)) continue;
        candidates.push({ ta: a, tb: b, record: null, s: 4 });
      }
    }
    const termByKey = new Map(keyTerms.filter((k) => !k.fallback).map((k) => [k.key, k]));
    for (const r of topic.records) {
      if (!r.complete || !r.contrast) continue;
      const marker = r.text.search(/\b(?:whereas|unlike|in contrast|by contrast|on the other hand|compared with|compared to|differs? from|rather than|while)\b/i);
      if (marker < 0) continue;
      const found = extractPhrases(r.text, plang).filter((p) => p.full && termByKey.has(p.key));
      const left = found.find((p) => p.end <= marker);
      const right = found.find((p) => p.start > marker && left && p.key !== left.key && !overlaps(p.key, left.key));
      if (left && right) candidates.push({ ta: termByKey.get(left.key), tb: termByKey.get(right.key), record: r, s: 3 + (r.score ?? 0) });
    }
    candidates.sort((x, y) => y.s - x.s);
    const c = candidates[0];
    if (c) {
      const body = [c.record, c.ta.def.record, c.tb.def.record].filter(Boolean);
      const q = openQ('compare', {
        prompt: t(qlang, 'qCompare', { a: c.ta.term, b: c.tb.term }),
        modelAnswer: joinAnswer(body),
        record: body[0],
        entry: c.ta.entry,
        records: body,
        difficulty: 'hard',
      });
      if (q && body.length >= 2) out.compare.push(q);
    }
  }

  // Example
  for (const kt of keyTerms) {
    if (out.example.length) break;
    const ex = topic.records.find((r) => r.example && r.complete && containsPhrase(r.stems, kt.key));
    if (!ex) continue;
    const body = [kt.fallback ? null : kt.def.record, ex].filter(Boolean);
    const q = openQ('example', { prompt: t(qlang, 'qExample', { term: kt.term }), modelAnswer: joinAnswer(body), record: ex, entry: kt.entry, records: body, difficulty: 'medium' });
    if (q) out.example.push(q);
  }

  // Criticism
  {
    const crit = topic.records.filter((r) => r.criticism && r.complete);
    if (crit.length >= 2) {
      const ids = new Set();
      for (const r of crit) {
        ids.add(r.id);
        const next = topic.records.find((x) => x.prev === r);
        if (next?.complete && next.part === r.part) ids.add(next.id);
      }
      const body = topic.records.filter((r) => ids.has(r.id)).slice(0, 7);
      const subject = topicTitle.replace(/^(?:criticisms?|limitations?|critique)\s+of\s+(?:the\s+)?/i, '') || topicTitle;
      const q = openQ('criticism', { prompt: t(qlang, 'qCriticism', { topic: subject }), modelAnswer: joinAnswer(body), record: body[0], records: body, difficulty: 'hard' });
      if (q) out.criticism.push(q);
    }
  }

  // --- Mix, dedupe, validate ----------------------------------------------------------
  const order = [
    // Understanding first; filling a gap is the last resort.
    out.reason[0], out.definitionOf[0], out.discussion[0], out.notPart[0], out.explain[0], out.compare[0], out.termMatch[0], out.trueStatement[0],
    out.define[0], out.criticism[0], out.belongs[0], out.discussion[1], out.reason[1], out.list[0], out.example[0],
    out.definitionOf[1], out.define[1], out.termMatch[1], out.discussion[2], out.termMatch[2],
  ].filter(Boolean);
  if (order.length < 7) order.push(...out.cloze.slice(0, 7 - order.length));
  const picked = [];
  const seen = [];
  for (const q of order) {
    const stems = new Set(contentStems(q.prompt, plang));
    const dup = seen.some((s) => {
      let inter = 0;
      for (const x of stems) if (s.has(x)) inter += 1;
      return inter / Math.max(1, Math.min(stems.size, s.size)) >= 0.9 && Math.abs(stems.size - s.size) <= 2;
    });
    if (dup) continue;
    seen.push(stems);
    picked.push(q);
    if (picked.length >= MAX_QUESTIONS) break;
  }
  const parsed = topicQuestionsSchema.safeParse({ questions: picked.map(({ _kind, ...q }) => q) });
  return parsed.success ? parsed.data.questions : [];
};
