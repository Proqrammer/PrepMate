/**
 * Automatic grading of open answers without AI: compares the student's answer with the
 * question's model answer.
 *  - concept coverage: key phrases of the model answer found in the answer (stemmed, with a few
 *    synonyms), weighted; concepts already given in the question count little
 *  - similarity: cosine of stem frequencies (question words down-weighted)
 *  - length relative to the model answer (one-liners lose points; padding gains nothing)
 *  - structure: a definition when the question asks to define, an example when it asks for one
 * Copying the question earns at most 1 point. Answers in another language than the model answer
 * are graded leniently by matching key terms only.
 */
import { normalizeLanguage } from '../ai/languages.js';
import { EXAMPLE_RE } from './analyze.js';
import { t } from './i18n.js';
import { extractPhrases } from './keyphrases.js';
import { stem } from './stemmer.js';
import { contentStems, dedupeKey, detectLanguage, splitSentences, squash, wordCount } from './text.js';

const SYNONYM_GROUPS = [
  'firm company organisation organization business enterprise corporation',
  'employee worker staff personnel workforce',
  'manager boss supervisor',
  'salary pay wage wages income earnings',
  'customer client consumer buyer',
  'rare scarce uncommon',
  'copy imitate replicate',
  'goal aim objective target',
  'increase raise boost grow',
  'decrease reduce lower cut',
  'important significant crucial essential vital',
  'big large',
  'buy purchase acquire',
  'begin start',
  'show demonstrate',
  'help assist',
  'method approach technique',
  'result outcome consequence',
  'reason cause',
  'problem issue difficulty',
  'idea concept notion',
  'quick fast rapid',
  'skill ability competence capability',
  'satisfied happy content',
  'dissatisfied unhappy discontent',
  'advantage edge',
  'environment surroundings context',
  'motivate drive energise energize inspire',
  'rule regulation',
  'test check evaluate assess',
  'user customer',
];

const synonymOf = new Map();
SYNONYM_GROUPS.forEach((group, gi) => {
  for (const w of group.split(' ')) synonymOf.set(stem(w, 'en'), `~${gi}`);
});
const canon = (s, lang) => (lang === 'en' ? synonymOf.get(s) ?? s : s);

const DEFINE_RE = /\b(?:define|definition|apibrėžk\w*|tərif\w*|tanımla\w*|определени\w*|definieren|définissez|defina|define|zdefiniuj|визначення)\b|عرّف|परिभाषित|定义/iu;
const EXAMPLE_ASK_RE = /\b(?:example|pavyzd\w*|nümunə|örnek|пример\w*|beispiel|exemple|ejemplo|przykład|приклад)\b|مثال|उदाहरण|例子/iu;
const DEFINITIONAL_RE = /\b(?:is|are|means|refers to|is defined as|describes|yra|reiškia|это|является|означает|ist|sind|est|sont|es|son|jest|to|є)\b|\s[–—-]\s|dir\b|dır\b|dur\b|dür\b|deməkdir|adlanır/iu;

/**
 * Maximal phrases of a model-answer line; English phrases are split at verb-like words
 * ("firm's ability to integrate" → "ability"), so concepts read as noun phrases.
 */
const conceptPhrases = (line, lang) => {
  const full = extractPhrases(line, lang).filter((p) => p.full);
  if (lang !== 'en') return full;
  const out = [];
  for (const p of full) {
    const words = [...p.surface.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)];
    let group = [];
    const flush = () => {
      if (group.length) {
        const start = p.start + group[0].index;
        const last = group.at(-1);
        const end = p.start + last.index + last[0].length;
        const sub = extractPhrases(line.slice(start, end), lang).find((x) => x.full);
        if (sub) out.push({ ...sub, start, end, sentenceInitial: p.sentenceInitial && group[0].index === 0, capitalised: sub.capitalised });
      }
      group = [];
    };
    for (const w of words) {
      const lw = w[0].toLowerCase();
      if (VERBISH.test(lw) || /^(?:of|to|in|on|for|and)$/.test(lw)) {
        if (/^(?:of|to|in|on|for)$/.test(lw) && group.length) {
          group.push(w);
          continue;
        }
        flush();
      } else group.push(w);
    }
    while (group.length && /^(?:of|to|in|on|for)$/i.test(group.at(-1)[0])) group.pop();
    flush();
  }
  return out;
};
const VERBISH = /^(?:\p{L}+ed|integrate|reconfigure|build|address|identify|assess|mobilise|mobilize|capture|renew|prevent|create|divide|deploy|combine|perform|explain|describe|make|take|give|lead|leads|allow|allows|use|uses|help|helps|reduce|increase|\p{L}+['’]s)$/u;

const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);

/** Key concepts of the model answer: maximal phrases, weighted, de-duplicated. */
const conceptsOf = (modelAnswer, promptStems, lang) => {
  const concepts = new Map();
  let order = 0;
  let spanNo = 0;
  for (const sentence of splitSentences(modelAnswer.replace(/\n-\s*/g, '\n'))) {
    for (const line of sentence.split('\n')) {
      // Items of an illustration ("such as salary, company policy, …") are examples: naming a
      // few of them is enough, so each weighs less than the core concepts.
      const exampleSpans = [...line.matchAll(/\b(?:such as|for example|for instance|e\.g\.|including)\s/giu)].map((m) => {
        const from = m.index + m[0].length;
        const rest = line.slice(from);
        const stop = rest.search(/,?\s+(?:that|which|but|and they|and it)\b|[;:]|\.(?:\s|$)/u);
        spanNo += 1;
        return [from, stop < 0 ? line.length : from + stop, spanNo];
      });
      for (const p of conceptPhrases(line, lang)) {
        const group = exampleSpans.find(([a, b]) => p.start >= a && p.start < b)?.[2] ?? null;
        const stems = p.key.split(' ').filter((s) => s.length >= 2);
        if (!stems.length) continue;
        if (stems.length === 1 && stems[0].length < 4 && !p.acronym) continue;
        const key = stems.join(' ');
        const existing = concepts.get(key);
        if (existing) {
          existing.count += 1;
          continue;
        }
        const inPrompt = stems.every((s) => promptStems.has(s));
        let weight = stems.length > 1 ? 1.5 : 1;
        if (p.acronym || (p.capitalised && !p.sentenceInitial)) weight *= 1.3;
        if (inPrompt) weight *= 0.35;
        concepts.set(key, { key, stems, surface: squash(p.surface), weight, count: 1, order: order++, inPrompt, termLike: p.acronym || p.capitalised, group });
      }
    }
  }
  return [...concepts.values()];
};

/**
 * @param {{ question: { prompt: string, modelAnswer: string, explanation?: string }, answer: string, language?: string }} input
 * @returns {{ score: number, feedback: string, modelAnswer: string, details: object }}
 */
export function gradeOpenAnswerLocal({ question, answer, language = 'en' }) {
  const lang = normalizeLanguage(language);
  const modelAnswer = String(question?.modelAnswer ?? '');
  const prompt = String(question?.prompt ?? '');
  const raw = typeof answer === 'string' ? answer : '';
  if (!raw.trim()) return { score: 0, feedback: t(lang, 'noAnswer'), modelAnswer, details: { reason: 'empty' } };

  // Padding with repeated sentences gains nothing: grade unique sentences only.
  const sentences = splitSentences(raw);
  const uniqueSentences = [...new Map(sentences.map((s) => [dedupeKey(s), s])).values()];
  const repeatedSentences = sentences.length - uniqueSentences.length;
  const text = uniqueSentences.join(' ') || raw;

  const modelLang = detectLanguage(`${modelAnswer} ${prompt}`).lang ?? 'en';
  const answerDetected = detectLanguage(text);
  const otherLanguage =
    Boolean(answerDetected.lang) && answerDetected.lang !== modelLang && answerDetected.confidence >= 0.3 && wordCount(text) >= 5;
  const plang = modelLang;

  const promptStems = new Set(contentStems(prompt, plang));
  const answerStemsList = contentStems(text, plang);
  const answerStems = new Set(answerStemsList.map((s) => canon(s, plang)));
  const answerRawStems = new Set(answerStemsList);
  const modelStemsList = contentStems(modelAnswer, plang);

  const allConcepts = conceptsOf(modelAnswer, promptStems, plang);
  // Items of an illustration ("such as salary, company policy, supervision …") form one group:
  // naming two of them covers the group, so a good answer need not list every example.
  const groups = new Map();
  for (const c of allConcepts) if (c.group !== null && !c.inPrompt) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);
  for (const [g, items] of groups) if (items.length < 2) groups.delete(g);
  let concepts = allConcepts.filter((c) => c.group === null || !groups.has(c.group));
  // Long model answers: keep the most important concepts (weight, repetition, early position).
  const maxConcepts = Math.min(14, Math.max(4, Math.round(modelStemsList.length / 4)));
  concepts = concepts
    .map((c) => ({ ...c, rank: c.weight * (1 + 0.3 * (c.count - 1)) * (1 - Math.min(0.4, c.order / 60)) }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, maxConcepts);

  const covered = [];
  const missing = [];
  let total = 0;
  let got = 0;
  // Words the question already gives ("power distance" in "Define power distance") prove
  // nothing; a two-word concept needs both of its other words ("emotional orientation" is not
  // covered by "orientation" alone), longer ones most of them.
  const isCovered = (c) => {
    const own = c.inPrompt ? c.stems : c.stems.filter((s) => !promptStems.has(s));
    const hits = own.filter((s) => answerStems.has(canon(s, plang)) || answerRawStems.has(s)).length;
    return { hits, own, ok: hits >= (own.length <= 2 ? own.length : Math.ceil(own.length * 0.6)) };
  };
  for (const items of groups.values()) {
    const done = items.filter((c) => isCovered(c).ok);
    const ratio = Math.min(1, done.length / Math.min(2, items.length));
    total += 1.5;
    got += 1.5 * ratio;
    covered.push(...done);
    if (ratio < 1) missing.push(...items.filter((c) => !done.includes(c)).slice(0, 2 - done.length));
  }
  for (const c of concepts) {
    const { hits, own, ok } = isCovered(c);
    const ratio = ok ? 1 : (hits / Math.max(1, own.length)) * 0.5;
    total += c.weight;
    got += c.weight * ratio;
    if (ratio >= 1) covered.push(c);
    else if (!c.inPrompt) missing.push(c);
  }
  const coverage = total ? got / total : 0;

  // Similarity of stem distributions; words of the question count less.
  const vec = (stems) => {
    const m = new Map();
    for (const s of stems) {
      const k = canon(s, plang);
      m.set(k, (m.get(k) || 0) + (promptStems.has(s) ? 0.3 : 1));
    }
    return m;
  };
  const a = vec(answerStemsList);
  const b = vec(modelStemsList);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, v] of a) {
    na += v * v;
    if (b.has(k)) dot += v * b.get(k);
  }
  for (const v of b.values()) nb += v * v;
  const similarity = na && nb ? dot / Math.sqrt(na * nb) : 0;

  // Length relative to the model answer (capped: a long model answer does not demand an essay).
  const answerWords = answerStemsList.length;
  const target = Math.min(Math.max(modelStemsList.length, 8), 60);
  const r = answerWords / target;
  let lengthFactor = r >= 0.45 ? 1 : r >= 0.3 ? 0.9 : r >= 0.18 ? 0.75 : r >= 0.1 ? 0.55 : 0.35;
  if (answerWords < 4) lengthFactor = Math.min(lengthFactor, 0.4);
  const tooShort = lengthFactor < 0.8;

  // Repetition of the same words.
  const uniqueRatio = answerStemsList.length ? new Set(answerStemsList).size / answerStemsList.length : 1;
  const repetitive = (answerStemsList.length >= 15 && uniqueRatio < 0.45) || repeatedSentences > 0;
  const repetitionFactor = answerStemsList.length >= 15 && uniqueRatio < 0.45 ? 0.75 : 1;

  // Copying the question.
  const answerUnique = [...new Set(answerStemsList)];
  const novelty = answerUnique.length ? answerUnique.filter((s) => !promptStems.has(s)).length / answerUnique.length : 0;
  const copied = novelty < 0.25;

  // Structure.
  const asksDefinition = DEFINE_RE.test(prompt);
  const asksExample = EXAMPLE_ASK_RE.test(prompt);
  const hasDefinition = DEFINITIONAL_RE.test(text);
  const hasExample = EXAMPLE_RE.test(text) || /\b(?:such as|like)\b/i.test(text);
  let bonus = 0;
  if (asksDefinition && hasDefinition && coverage >= 0.3) bonus += 0.4;
  if (asksExample && hasExample && coverage >= 0.3) bonus += 0.5;

  let score;
  if (otherLanguage) {
    // Only key terms (names, acronyms, English terms in brackets …) can be compared.
    const terms = [...concepts, ...[...groups.values()].flat()].filter((c) => !c.inPrompt && (c.termLike || c.stems.length > 1));
    const lowerAnswer = text.toLowerCase();
    const found = (c) => lowerAnswer.includes(c.surface.toLowerCase()) || c.stems.every((s) => answerRawStems.has(s));
    const termHits = terms.filter(found);
    const promptTermHit = concepts.some((c) => c.inPrompt && found(c));
    const termCoverage = terms.length ? termHits.length / terms.length : promptTermHit ? 0.3 : 0;
    const lenient = r >= 0.2 ? 1 : r >= 0.1 ? 0.8 : 0.5;
    score = (4 + 6 * Math.min(1, termCoverage * 1.5 + (promptTermHit ? 0.15 : 0))) * lenient;
    covered.length = 0;
    covered.push(...termHits);
    missing.length = 0;
    missing.push(...terms.filter((c) => !termHits.includes(c)));
  } else {
    const rawScore = 0.7 * coverage + 0.3 * Math.min(1, similarity / 0.55);
    score = 10 * rawScore ** 0.85 * lengthFactor * repetitionFactor + bonus;
    // A definition of something else: the asked term is (mostly) not named and most key ideas are
    // missing. Shared subject vocabulary (similarity) must not lift such an answer.
    if (asksDefinition && coverage < 0.5) {
      const asked = prompt.match(/[“„«"]([^”“»"]{2,80})[”“»"]/u)?.[1];
      const askedStems = asked ? contentStems(asked, plang).filter((x) => !answerRawStems.has(x) && !answerStems.has(canon(x, plang))) : [];
      const all = asked ? contentStems(asked, plang).length : 0;
      if (all && askedStems.length / all >= 0.5) score = Math.min(score, 3);
    }
  }
  if (copied && !otherLanguage) score = Math.min(score, 1);
  score = Math.max(0, Math.min(10, Math.round(score)));
  if (score === 10 && missing.length && !otherLanguage) score = 9;

  // --- Feedback (in the explanation language; concepts stay in the materials' language) ---
  const list = (items) => items.slice(0, 5).map((c) => c.surface).join(', ');
  const lines = [];
  if (otherLanguage) lines.push(t(lang, 'gOtherLang'));
  if (copied && !otherLanguage) lines.push(t(lang, 'gCopy'));
  if (covered.length) lines.push(t(lang, 'gCovered', { list: list(covered.sort((x, y) => x.order - y.order)) }));
  else if (!copied && !otherLanguage) lines.push(t(lang, 'gNoKey'));
  if (missing.length) lines.push(t(lang, 'gMissing', { list: list(missing.sort((x, y) => y.weight - x.weight || x.order - y.order)) }));
  if (tooShort && !copied) lines.push(t(lang, 'gShort'));
  if (repetitive) lines.push(t(lang, 'gRepeat'));
  if (score >= 10) lines.push(t(lang, 'gPerfect'));
  else {
    const advice = [];
    if (missing.length) advice.push(t(lang, 'gAdviceMention', { list: missing.slice(0, 3).map((c) => c.surface).join(', ') }));
    if (asksDefinition && !hasDefinition) advice.push(t(lang, 'gAdviceDefine'));
    if (asksExample && !hasExample) advice.push(t(lang, 'gAdviceExample'));
    if (tooShort || !advice.length) advice.push(t(lang, 'gAdviceDetail'));
    lines.push(t(lang, 'gToTen', { advice: advice.join('; ') }));
  }
  lines.push(t(lang, 'gAuto'));

  return {
    score,
    feedback: lines.join('\n').slice(0, 4000),
    modelAnswer,
    details: { coverage, similarity, lengthFactor, novelty, otherLanguage, concepts: concepts.length, median: median(concepts.map((c) => c.weight)) },
  };
}
