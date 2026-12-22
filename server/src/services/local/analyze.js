/**
 * Corpus analysis shared by notes and questions: parses materials, forms topics, splits text into
 * sentence/bullet records, builds the key-phrase index, finds definitions, lists and examples,
 * and ranks sentences inside each topic.
 */
import { buildPhraseIndex, containsPhrase, extractPhrases, findAcronyms, phraseKey, topicScore } from './keyphrases.js';
import { matchDefinition } from './definitions.js';
import { mergeTopics, sectionsToTopics } from './segment.js';
import { buildSections, parseMaterialText } from './structure.js';
import { MAX_RANKED_SENTENCES, rankSentences } from './summarize.js';
import {
  contentStems,
  detectLanguage,
  isCleanBullet,
  isCompleteSentence,
  splitSentences,
  squash,
  tokensWithOffsets,
  wordCount,
} from './text.js';
import { buildIdf, cosine, vectorize } from './tfidf.js';
import { stem } from './stemmer.js';
import { collectNames, repairGluedText } from './wordseg.js';
import { chooseTopicTitles, collectAcronyms, displayHeading } from './titles.js';

export const EMPHASIS_RE =
  /\b(?:important|importantly|crucial|essential|remember|note that|exam|exams|must|critical|central|fundamental|key point|vital|significant|svarbu|svarbus|egzamin\w*|важн\w*|экзамен\w*|önemli|sınav\w*|vacib|imtahan\w*|wichtig\w*|prüfung\w*|examen\w*|importante|ważn\w*|важлив\w*|іспит\w*)\b/iu;
export const EXAM_HINT_RE = /\b(?:exam|exams|egzamin\w*|экзамен\w*|sınav\w*|imtahan\w*|prüfung\w*|examen\w*|іспит\w*)\b/iu;
export const EXAMPLE_RE =
  /^consider\b|\b(?:for example|for instance|e\.g\.|a case in point|to illustrate|as an example|is an example|is often used as an example|an example of|is often cited|pavyzdžiui|например|örneğin|məsələn|zum beispiel|z\. ?b\.|par exemple|por ejemplo|np\.|наприклад)\b|例如|مثلا|उदाहरण/iu;
export const CONTRAST_RE =
  /\b(?:whereas|unlike|in contrast|by contrast|on the other hand|compared with|compared to|differs from|differ from|rather than|while|but|o tuo tarpu|в отличие|тогда как|ise|halbuki|fərqli olaraq|während|im gegensatz|alors que|contrairement|mientras que|a diferencia)\b/iu;
export const CRITICISM_RE = /\b(?:critic\w*|limitation\w*|weakness\w*|drawback\w*|disadvantage\w*|problem with|kritik\w*|trūkum\w*|недостат\w*|ограничен\w*|eleştir\w*|tənqid\w*|nachteil\w*|limite\w*|limitaci\w*|wad\w*)\b/iu;

/** Instructions for work in class ("Task: In pairs, use …"): no exam content. */
const ACTIVITY_RE =
  /^(?:(?:group |pair |individual |class )?(?:task|activity|exercise|homework|assignment|discussion|work)\b\s*(?:\d+\s*)?[:.–—-]|in (?:pairs|groups|teams|small groups)\b|discuss (?:in|with)\b|work in\b|share your\b|write down\b|form (?:groups|teams)\b|you have \d+ min)/i;
/** Labels in front of a statement that is worth learning ("Key insight: Efficiency begins with …"). */
const STATEMENT_LABEL_RE =
  /^((?:key|core|main|central|final|practical|critical)\s+(?:insight|idea|message|point|takeaway|lesson|finding|conclusion|principle)|insight|takeaway|leadership principle|conclusion|expected learning|remember|note|important)\s*[:.–—-]\s+(?=\p{Lu})/iu;
const SCENE_LABEL_RE = /^(?:situation|scenario|case|context|outcome|what (?:\p{L}+ ){1,2}found|result)\s*[:.]\s+(?=\p{Lu})/iu;

/** Sentences about the document itself ("The table below compares …"): no exam content. */
export const META_RE =
  /\b(?:the|this)\s+(?:table|figure|chart|diagram|graph|picture|image)\s+(?:below|above|shows|illustrates|summari[sz]es|compares)\b|\b(?:see|in)\s+(?:table|figure|fig\.)\s*\d/i;

/**
 * Pairs of phrase keys that name the same thing in the materials: "documentary credit (letter
 * of credit)", "country risk, also called political risk". They are never distractors for each other.
 */
const findAliasPairs = (records, lang) => {
  const pairs = new Set();
  const add = (a, b) => {
    if (!a || !b || a === b) return;
    pairs.add(`${a}|${b}`);
    pairs.add(`${b}|${a}`);
  };
  for (const r of records) {
    const text = r.text;
    if (!/\(|also (?:called|known as)|otherwise known as/i.test(text)) continue;
    const phrases = extractPhrases(text, lang);
    const phraseEndingAt = (pos) => phrases.filter((p) => p.end === pos).sort((x, y) => y.words - x.words)[0];
    for (const m of text.matchAll(/\s*\((?:also called |also known as |or )?([\p{L}][\p{L}\s'’-]{2,50})\)/gu)) {
      const inner = m[1].trim();
      if (!/\p{Ll}/u.test(inner) || wordCount(inner) > 4) continue;
      const before = phraseEndingAt(m.index);
      if (before) add(before.key, termKey(inner, lang));
    }
    for (const m of text.matchAll(/,\s+(?:also|sometimes|often|otherwise)\s+(?:called|known as|referred to as)\s+(?:the\s+|a\s+|an\s+)?([\p{L}][\p{L}\s'’-]{2,50}?)(?=,|\.|;|$)/giu)) {
      const before = phraseEndingAt(m.index);
      if (before && wordCount(m[1]) <= 4) add(before.key, termKey(m[1], lang));
    }
  }
  return pairs;
};

/** Sentences that only make sense after the previous one ("It …", "This …", "Its …"). */
export const ANAPHORA_RE = /^(?:it|its|this|these|they|their|them|he|she|his|her|such|that|those|then|thus|hence|therefore|however|also|in addition|moreover|finally|on their own)\b/i;

const COUNT_WORDS = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const COUNT_NOUNS =
  'types|kinds|stages|steps|levels|factors|elements|components|dimensions|categories|principles|phases|forces|needs|criteria|characteristics|activities|forms|approaches|sources|pillars|features|conditions|questions|attributes|capabilities|processes|groups|areas|roles|functions|tools|methods|strategies|theories|models|ways|reasons|benefits|advantages|disadvantages|limitations|criticisms|requirements|rules|modes|layers|perspectives|beliefs|assumptions|building blocks|blocks|parts|points|barriers|drivers|values|resources|competences|skills|tasks|goals|objectives|outcomes|groups of activities';
export const COUNT_RE = new RegExp(
  `\\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[2-9]|1[0-2])\\s+((?:[\\p{L}-]+\\s+){0,3}?(?:${COUNT_NOUNS}))\\b((?:\\s+of\\s+(?:the\\s+)?[\\p{L}'’-]+(?:\\s+[\\p{L}'’-]+){0,4})?)`,
  'iu',
);

const sourceLabel = (topicMaterials, materials) => topicMaterials.map((i) => materials[i]?.originalName).filter(Boolean);

/** Splits list items: "a, b, c and d" → [a, b, c, d]. */
const CONJ = '(?:and|or|ir|ar|и|или|та|або|ve|veya|və|ya|und|oder|et|ou|y|o|i|lub)';
const ITEM_SPLIT_RE = new RegExp(`\\s*[,;]\\s*(?:${CONJ}\\s+)?|\\s+${CONJ}\\s+`, 'iu');
export const splitItems = (text) =>
  squash(text)
    .replace(/[.;]$/, '')
    .split(ITEM_SPLIT_RE)
    .map((s) => s.trim())
    .filter((s) => s && wordCount(s) <= 8);

/** Detects enumerations in a topic: bullet groups, colon lists and "the five stages of …" phrases. */
const findLists = (records, lang, topicTitle = null) => {
  const lists = [];
  // Bullet groups (3+ consecutive bullets of the same part), led by a sentence ending with ":"
  // or by the part/slide heading.
  let group = [];
  const flush = () => {
    if (group.length >= 3) {
      const first = group[0];
      const lead = first.prev && /:$/.test(first.prev.text) ? first.prev.text.replace(/:$/, '') : (first.partTitle ?? (first.part === 0 ? topicTitle : null));
      lists.push({ kind: 'bullets', lead, leadRecord: first.prev && /:$/.test(first.prev.text) ? first.prev : null, items: group.map((r) => r.text), records: [...group], part: first.part, count: group.length });
    }
    group = [];
  };
  for (const r of records) {
    if (r.repeats) continue;
    if (r.kind === 'bullet' && (!group.length || (group.at(-1).part === r.part && group.at(-1).index === r.index - 1))) group.push(r);
    else {
      flush();
      if (r.kind === 'bullet') group.push(r);
    }
  }
  flush();

  for (const r of records) {
    if (r.kind !== 'sentence') continue;
    if (lang === 'en') {
      const m = COUNT_RE.exec(r.text);
      if (m) {
        const n = COUNT_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
        // "the four dimensions of differentiation are: …" → "four dimensions of differentiation"
        const span = squash(`${m[1]} ${m[2]}${m[3] || ''}`)
          .replace(/[.,;:]$/, '')
          .replace(/(?:\s+(?:are|is|were|was|include|includes|consist|consists|can|could|will|would|should|must|may|that|which|who|the|a|an|and|or|in|on|at|by|for|to|with|as|from|of))+$/i, '');
        let items = [];
        const after = r.text.slice(m.index + m[0].length);
        const colon = after.match(/^[^.]*?:\s*(.+)$/);
        if (colon) items = splitItems(colon[1]);
        else {
          const before = r.text.slice(0, m.index).match(/^(.+?)\s+(?:are|is|were)\s+(?:the\s+)?$/i);
          if (before) items = splitItems(before[1]);
        }
        if (items.length !== n) items = items.length >= 2 && Math.abs(items.length - n) <= 0 ? items : [];
        lists.push({ kind: 'count', span: /^the\s/i.test(span) ? span : `the ${span}`, n, items, record: r, part: r.part });
        continue;
      }
    }
    // A bare enumeration right under a heading ("Awareness, desire, knowledge, ability,
    // reinforcement."), typical of slides and notes.
    if (!r.complete && r.posInPart <= 1 && !/[:;]/.test(r.text) && /,/.test(r.text)) {
      const items = splitItems(r.text);
      const lead = r.partTitle ?? (r.part === 0 ? topicTitle : null);
      if (lead && items.length >= 3 && items.every((it) => wordCount(it) <= 3 && !/[.!?]/.test(it))) {
        lists.push({ kind: 'colon', lead, items, record: r, part: r.part, count: items.length });
        continue;
      }
    }
    const colonList = r.text.match(/^(.{10,}?):\s+([^:]+)$/);
    if (colonList) {
      const items = splitItems(colonList[2]);
      if (items.length >= 3 && items.every((it) => wordCount(it) <= 6)) {
        lists.push({ kind: 'colon', lead: colonList[1], items, record: r, part: r.part, count: items.length });
      }
    }
  }
  return lists;
};

const SMALL = new Set(['of', 'and', 'for', 'to', 'in', 'on', '&', 'the', 'a', 'an']);

/** English words that end verb phrases ("firm controls", "customers perceive"), not terms. */
const EN_VERBISH = new Set(
  ('control controls perceive perceives compete competes exist exists earn earns own owns possess possesses copy copies ' +
    'imitate imitates lose loses act acts behave behaves feel feels decide decides prefer prefers try tries matter matters ' +
    'grow grows face faces stop stops continue continues fail fails occur occurs operate operates deliver delivers capture ' +
    'captures renew renews reconfigure reconfigures identify identifies assess assesses mobilise mobilises mobilize transform ' +
    'transforms integrate integrates deploy deploys combine combines enjoy enjoys reach reaches buy buys sell sells pay pays ' +
    'win wins cost costs rise rises fall falls happen happens last lasts remain remains move moves stay stays serve serves ' +
    'drive drives rely relies replace replaces protect protects invest invests encourage encourages spend spends value values ' +
    'communicate communicates matter changes adapt adapts resist resists accept accepts reject rejects inspire inspires translate translates spread spreads').split(' '),
);
const ADJ_SUFFIX = /(?:able|ible|ful|ous|ive|al|ic|ary|less|ent|ant)$/i;

/** True for phrases that look like terms: defined, in a heading, acronyms, or noun-like multi-word phrases. */
export const isTermLike = (e, lang, defsByKey) => {
  if (!e.valid) return false;
  const words = e.display.split(/\s+/);
  const first = words[0];
  const last = words.at(-1);
  if (/['’]s$/i.test(last)) return false; // "Porter's"
  if (/^\p{Ll}.*['’]s$/u.test(first) && words.length > 1) return false; // "firm's ability"
  if (words.some((w) => /^(?:exam|exams|tip|tips|note|notes|remember|lecture|slide|seminar|question|questions)$/i.test(w))) return false;
  if (lang === 'en' && words.length > 1 && /^(?:redesign|improv|reduc|increas|creat|build|offer|rais|link|giv|keep|set|get|produc|mail|deliver|captur|renew)\w*$/i.test(first)) return false;
  if (defsByKey.has(e.key) || e.acronymOf || (e.acronym && e.freq >= 2)) return true;
  if (e.headingTopics.size && (e.words >= 2 || !ADJ_SUFFIX.test(last))) return true;
  if (/^(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/.test(first)) return false; // "three-step", "two factors"
  if (e.words < 2) {
    // Frequent noun-like single words ("leadership", "communication") can be cloze answers.
    if (e.freq < 3 || e.display.length < 5) return false;
    if (lang !== 'en') return true;
    if (!e.afterDet) return false; // never seen after "the/a/of …": probably a verb
    const l = e.display.toLowerCase();
    return !EN_VERBISH.has(l) && !ADJ_SUFFIX.test(l) && !/(?:ly|ed|ing|s's)$/.test(l) && !/^\p{Lu}\p{Ll}+$/u.test(e.display) ;
  }
  if (lang === 'en') {
    const l = last.toLowerCase();
    if (EN_VERBISH.has(l) || /ly$/.test(l) || /ed$/.test(l)) return false;
    if (/ing$/.test(l) && e.words === 2 && !e.properNoun) return false;
  }
  return e.freq >= 2;
};

const PLACE_RE = /^(?:japan|china|india|germany|france|italy|spain|poland|lithuania|russia|turkey|azerbaijan|ukraine|europe|asia|africa|america|usa|uk|oxford|cambridge|united (?:kingdom|states)|brazil|canada|mexico|sweden|norway|denmark|finland)$/i;

/** Names and one-off labels that match a definition pattern but are not worth learning as terms. */
const WEAK_TERMS = new Set('men women area experience examination meaning change fear discuss trust loyalty goal old new charity contributions leaders others people society feature inputs outputs'.split(' '));
const isWeakTerm = (d, entry) => {
  if (PLACE_RE.test(d.term) || WEAK_TERMS.has(d.term.toLowerCase())) return true;
  if (/\bexample$/i.test(d.term) || /\b(?:universit[ay]s?|universitetas|studios?|faculty|department)\b/i.test(d.term)) return true;
  const inHeading = Boolean(entry?.headingTopics?.size);
  const words = d.term.split(/\s+/);
  if (words.length === 1) {
    if (inHeading) return false;
    if (entry?.properNoun && !entry.acronym) return true;
    return false;
  }
  // A person ("Zeynep Ton"): only when the lecture is about them.
  if (words.length <= 3 && words.every((w) => /^\p{Lu}[\p{Ll}'’-]+$/u.test(w)) && entry?.properNoun && !inHeading && (entry?.freq ?? 0) < 3) return true;
  return false;
};

/** Phrase key of a free-text term (same stemming as the phrase index). */
export const termKey = (term, lang) => phraseKey(tokensWithOffsets(term).filter((t) => !SMALL.has(t.lower)), lang);

/**
 * Analyses all materials.
 * @param {Array<{ id, originalName, text }>} materials
 * @param {{ maxTopics: number, existingTopics?: Array<object>|null, onProgress?: Function }} options
 */
export const analyzeCorpus = (materials, { maxTopics = 15, existingTopics = null, onProgress = () => {} } = {}) => {
  // --- Parse --------------------------------------------------------------
  // Words glued together by PDF extraction are separated first (English materials only).
  const firstLangs = materials.map((m) => detectLanguage(m.text).lang);
  const english = materials.filter((_, i) => !firstLangs[i] || firstLangs[i] === 'en').map((m) => m.text);
  const names = english.length ? collectNames(english) : null;
  const parsed = materials.map((m, i) => {
    const text = names ? repairGluedText(m.text, firstLangs[i], { names }) : m.text;
    const detected = text === m.text ? { lang: firstLangs[i] } : detectLanguage(text);
    const { units, isSlides, notesStyle } = parseMaterialText(text, { lang: detected.lang });
    if (text !== m.text) {
      // Lines joined by the structure pass ("others-" + "individually") can glue words again.
      for (const u of units) if (u.text) u.text = repairGluedText(u.text, 'en', { names });
    }
    const { sections, docTitle } = buildSections(units, { isSlides });
    return { index: i, units, isSlides, notesStyle, sections, docTitle, lang: detected.lang, chars: text.length, name: m.originalName, text };
  });
  // A list of test questions among lectures ("Questions for Test Preparation") has no content of its own.
  const isQuestionList = (p) => {
    const lines = p.units.filter((u) => (u.type === 'para' || u.type === 'bullet') && u.text.length > 15);
    return lines.length >= 5 && lines.filter((u) => /\?\s*$/.test(u.text)).length >= lines.length * 0.6;
  };
  if (!existingTopics?.length) {
    const lists = parsed.filter(isQuestionList);
    if (lists.length < parsed.length) for (const p of lists) p.sections = [];
  }
  const langWeights = new Map();
  for (const p of parsed) if (p.lang) langWeights.set(p.lang, (langWeights.get(p.lang) || 0) + p.chars);
  const lang = [...langWeights.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'en';
  onProgress('structure', 1);

  // --- Topics -------------------------------------------------------------
  let topics;
  if (existingTopics?.length) {
    topics = assignToExisting(parsed, existingTopics, lang);
  } else {
    const candidates = parsed.flatMap((p) =>
      sectionsToTopics({ sections: p.sections, docTitle: p.docTitle, isSlides: p.isSlides, materialIndex: p.index, lang: p.lang ?? lang, name: p.name }),
    );
    topics = mergeTopics(candidates, { maxTopics, lang });
  }
  // One casing for the whole course: Title Case for English lecture material, the student's own
  // casing for typed notes and other languages. Section headings are cleaned for the notes.
  const notesChars = parsed.filter((p) => p.notesStyle).reduce((n, p) => n + p.chars, 0);
  const titleStyle = lang === 'en' && notesChars < 0.5 * parsed.reduce((n, p) => n + p.chars, 0) ? 'title' : 'sentence';
  const titleAcronyms = collectAcronyms(parsed.map((p) => p.text));
  if (!existingTopics?.length) {
    for (const topic of topics) {
      for (const part of topic.parts) {
        part.rawTitle = part.title;
        part.title = part.title ? displayHeading(part.title, { style: titleStyle, acronyms: titleAcronyms, lang }) : null;
      }
    }
  }
  onProgress('topics', 0.5);

  // --- Records --------------------------------------------------------------
  const records = [];
  const headingRecords = [];
  const summaryRecords = [];
  topics.forEach((topic, ti) => {
    topic.index = ti;
    topic.records = [];
    let prev = null;
    topic.parts.forEach((part, pi) => {
      let pos = 0;
      if (part.title) headingRecords.push({ text: part.title, topic: ti, kind: 'heading', material: topic.materialIndex });
      for (const unit of part.units) {
        const material = unit.material ?? topic.materialIndex;
        const statement = STATEMENT_LABEL_RE.exec(unit.text)?.[0];
        const scene = SCENE_LABEL_RE.exec(unit.text)?.[0];
        if (scene) part.scene = true;
        const body = unit.text.slice((statement ?? scene ?? '').length);
        const pieces = unit.type === 'para' ? splitSentences(body) : [body];
        pieces.forEach((text, si) => {
          const isBullet = unit.type === 'bullet';
          const rec = {
            id: part.kind === 'summary' ? 1_000_000 + summaryRecords.length : records.length,
            index: topic.records.length,
            topic: ti,
            part: pi,
            partTitle: part.title,
            partKind: part.kind,
            material,
            slide: unit.slide ?? null,
            page: unit.page ?? null,
            notes: Boolean(unit.notes),
            kind: isBullet ? 'bullet' : 'sentence',
            marked: unit.marked !== false, // false: a line of a slide without a bullet sign
            text: squash(text),
            posInPart: pos,
            paraStart: si === 0,
            prev,
          };
          rec.stems = contentStems(rec.text, lang);
          rec.words = wordCount(rec.text);
          rec.activity = ACTIVITY_RE.test(unit.text);
          rec.meta = rec.activity || META_RE.test(rec.text);
          rec.question = /\?["'”’)]?$/.test(rec.text);
          rec.complete = !rec.meta && (!isBullet ? isCompleteSentence(rec.text) : isCompleteSentence(rec.text) && rec.words >= 8);
          rec.cleanBullet = !rec.meta && isBullet && isCleanBullet(rec.text);
          rec.emphasis = Boolean(statement) || EMPHASIS_RE.test(rec.text) || part.kind === 'summary';
          rec.examHint = EXAM_HINT_RE.test(rec.text);
          // The story of a case ("Situation: A robot installed …") illustrates; it is not a key statement.
          rec.example = EXAMPLE_RE.test(rec.text) || Boolean(part.scene && !statement);
          rec.contrast = CONTRAST_RE.test(rec.text);
          rec.criticism = CRITICISM_RE.test(rec.text);
          if (part.kind === 'summary') {
            rec.summary = true;
            summaryRecords.push(rec);
            return;
          }
          records.push(rec);
          topic.records.push(rec);
          prev = rec;
          pos += 1;
        });
      }
    });
    for (const title of [topic.title, topic.parentTitle]) {
      if (title) headingRecords.push({ text: title, topic: ti, kind: 'heading', material: topic.materialIndex });
    }
  });

  // Words of a drawing repeat the sentences next to it ("Manager" → "Employees" → "Correct").
  for (const topic of topics) {
    for (const [pi] of topic.parts.entries()) {
      const own = topic.records.filter((r) => r.part === pi);
      const told = new Set(own.filter((r) => r.complete).flatMap((r) => r.stems));
      if (!told.size) continue;
      for (const r of own) {
        if (r.kind !== 'bullet' || r.marked || r.complete || r.words > 9) continue;
        if (r.stems.filter((s) => told.has(s)).length >= r.stems.length * 0.75) {
          r.repeats = true;
          r.cleanBullet = false;
        }
      }
    }
  }

  // --- Phrases and acronyms -------------------------------------------------
  const acronyms = findAcronyms(records.map((r) => r.text));
  const aliasOf = new Map();
  for (const { acronym, expansion } of acronyms.values()) {
    const expKey = termKey(expansion, lang);
    const acrKey = stem(acronym.toLowerCase(), lang);
    if (expKey && expKey !== acrKey) aliasOf.set(acrKey, { key: expKey, acronym, expansion });
  }
  const phraseIndex = buildPhraseIndex([...records, ...headingRecords], { lang, topicCount: topics.length });
  // Fold acronym counts into their expansion.
  for (const [acrKey, { key, acronym, expansion }] of aliasOf) {
    const a = phraseIndex.get(acrKey);
    let e = phraseIndex.get(key);
    if (!e && a) {
      e = { ...a, key, words: expansion.split(/\s+/).length, surfaces: new Map([[expansion, 1]]), display: expansion };
      phraseIndex.set(key, e);
    }
    if (!e) continue;
    if (a && a !== e) {
      e.freq += a.freq;
      e.independent = (e.independent ?? 0) + (a.independent ?? 0);
      for (const [t, c] of a.topicCounts) e.topicCounts.set(t, (e.topicCounts.get(t) || 0) + c);
      for (const t of a.headingTopics) e.headingTopics.add(t);
      for (const m of a.materials) e.materials.add(m);
      e.emphasis += a.emphasis;
      a.valid = false;
      a.aliasFor = key;
    }
    e.acronymOf = acronym;
    e.display = /^\p{Ll}/u.test(e.display) ? expansion : e.display;
    e.valid = true;
    e.topicDf = new Set([...e.topicCounts.keys(), ...e.headingTopics]).size;
    e.globalScore = Math.max(e.globalScore || 0, 1) * 1.4;
  }
  onProgress('topics', 0.8);

  // --- Definitions ------------------------------------------------------------
  const definitions = [];
  for (const r of [...records, ...summaryRecords]) {
    if (r.kind === 'sentence' && !r.complete && !/[:–—=]/.test(r.text)) continue;
    const d = matchDefinition(r.text, lang, { isBullet: r.kind === 'bullet' });
    if (!d) continue;
    if (!r.complete && d.kind !== 'colon') continue;
    let definition = d.definition;
    if (!definition && d.kind === 'reversed-pronoun' && r.prev?.complete && r.prev.topic === r.topic) definition = r.prev.text;
    if (!definition) continue;
    if (d.kind === 'colon') {
      // "Complex: Cause and effect … . Conduct safe-to-fail experiments …": the paragraph is the definition.
      for (let next = records[r.id + 1]; next && !r.summary && !next.paraStart && next.part === r.part && next.topic === r.topic && next.kind === r.kind && !next.question; next = records[next.id + 1]) {
        if (definition.length + next.text.length > 280 || !/[.!]$/.test(definition) || /^\p{Lu}[^:.!?]{1,40}:\s/u.test(next.text)) break;
        definition += ` ${next.text}`;
      }
    }
    let key = termKey(d.term, lang);
    if (aliasOf.has(key)) key = aliasOf.get(key).key;
    if (!key) continue;
    const entry = phraseIndex.get(key);
    const acronym = d.acronym ?? entry?.acronymOf ?? null;
    if (d.acronym && !d.term.includes(' ') && d.acronym[0].toLowerCase() !== d.term[0].toLowerCase()) continue; // "Vilnius (LT)"
    if (!acronym && isWeakTerm(d, entry)) continue;
    definitions.push({ key, term: d.term, acronym, definition, sentence: d.sentence, record: r, strength: d.strength, kind: d.kind, verb: d.verb, predicateWords: d.predicateWords, fromSummary: Boolean(r.summary) });
  }
  const defsByKey = new Map();
  for (const d of definitions) {
    if (!defsByKey.has(d.key)) defsByKey.set(d.key, []);
    defsByKey.get(d.key).push(d);
  }
  const defLength = (d) => Math.min(35, d.predicateWords ?? 12);
  for (const list of defsByKey.values()) list.sort((a, b) => b.strength - a.strength || defLength(b) - defLength(a) || a.record.id - b.record.id);

  // --- Termhood: phrases that can serve as answers / distractors ---------------
  for (const e of phraseIndex.values()) e.termy = isTermLike(e, lang, defsByKey);

  // --- Sentence vectors and ranking per topic ---------------------------------
  const idf = buildIdf(records.map((r) => r.stems));
  for (const r of records) r.vec = vectorize(r.stems, idf);
  // Sentences restated in a summary / learning objectives are emphasised; exam hints found there
  // are attached to the most similar topic.
  for (const s of summaryRecords) {
    s.vec = vectorize(s.stems, idf);
    let best = null;
    let bestSim = 0;
    for (const r of records) {
      const sim = cosine(s.vec, r.vec);
      if (sim >= 0.35) r.emphasis = true;
      if (sim > bestSim) {
        bestSim = sim;
        best = r;
      }
    }
    if (s.examHint && (s.complete || s.cleanBullet)) {
      const target = best ? topics[best.topic] : topics[s.topic];
      if (target) (target.extraHints ??= []).push(s);
    }
  }
  const corpusKeys = new Set(records.map((r) => squash(r.text).toLowerCase()));
  const aliasPairs = findAliasPairs(records, lang);

  topics.forEach((topic, ti) => {
    const entries = [];
    for (const e of phraseIndex.values()) {
      if (!e.valid) continue;
      const s = topicScore(e, ti, topics.length);
      if (s > 0) entries.push({ entry: e, score: s * (defsByKey.has(e.key) ? 1.6 : 1) });
    }
    entries.sort((a, b) => b.score - a.score);
    topic.phrases = entries.slice(0, 40);
    const top = topic.phrases.slice(0, 12).map((p) => p.entry.key);

    const rankable = topic.records.filter((r) => (r.complete || r.cleanBullet) && !r.question).slice(0, MAX_RANKED_SENTENCES);
    const defIds = new Set(definitions.filter((d) => d.record.topic === ti && d.strength >= 2).map((d) => d.record.id));
    const items = rankable.map((r) => {
      const hits = top.filter((k) => containsPhrase(r.stems, k)).length;
      let boost = 1 + 0.15 * Math.min(3, hits);
      if (defIds.has(r.id)) boost *= 1.35;
      if (r.emphasis) boost *= 1.15;
      if (r.kind === 'bullet') boost *= 0.85;
      if (ANAPHORA_RE.test(r.text)) boost *= 0.6;
      if (r.words <= 12 && COUNT_RE.test(r.text) && !r.text.includes(':')) boost *= 0.5;
      if (r.examHint) boost *= 0.7;
      if (r.part === 0) boost *= 1.05;
      return { vec: r.vec, stems: r.stems, words: r.words, posInPart: r.posInPart, boost };
    });
    const scores = rankSentences(items);
    rankable.forEach((r, i) => {
      r.score = scores[i];
    });
    topic.ranked = rankable;
    topic.lists = findLists(topic.records, lang, topic.title);
    topic.words = topic.records.reduce((n, r) => n + r.words, 0);
    topic.materialIndexes = [...new Set(topic.records.map((r) => r.material))];
    topic.pages = [...new Set(topic.records.map((r) => r.page).filter((p) => p !== null))].sort((a, b) => a - b);
    topic.slides = [...new Set(topic.records.map((r) => r.slide).filter((s) => s !== null))].sort((a, b) => a - b);
    topic.lang = parsed[topic.materialIndex]?.lang ?? lang;
  });
  onProgress('topics', 1);

  // Topic that "owns" each phrase: the first topic (in course order) where it scores at least
  // 70% of its best topic score — usually where the term is introduced.
  const ownerOf = new Map();
  const maxScore = new Map();
  for (const topic of topics) for (const p of topic.phrases) maxScore.set(p.entry.key, Math.max(maxScore.get(p.entry.key) ?? 0, p.score));
  topics.forEach((topic, ti) => {
    for (const p of topic.phrases) if (!ownerOf.has(p.entry.key) && p.score >= 0.7 * maxScore.get(p.entry.key)) ownerOf.set(p.entry.key, ti);
  });

  // --- Titles ------------------------------------------------------------------
  // Questions-only regeneration keeps the stored topics and their titles.
  if (!existingTopics?.length) chooseTopicTitles(topics, { parsed, materials, lang, style: titleStyle, acronyms: titleAcronyms });

  return {
    lang,
    materials,
    parsed,
    topics,
    records,
    phraseIndex,
    definitions,
    defsByKey,
    aliasOf,
    ownerOf,
    corpusKeys,
    aliasPairs,
    idf,
    sources: (topic) => sourceLabel(topic.materialIndexes, materials),
  };
};

/**
 * Questions-only regeneration: assigns paragraphs/bullets of the materials to the existing topics
 * by TF-IDF similarity with each topic's title, summary, key points and key terms.
 */
const assignToExisting = (parsed, existingTopics, lang) => {
  const topics = existingTopics.map((t) => ({
    title: t.title,
    existingId: String(t._id ?? t.id ?? ''),
    parts: [{ title: null, units: [], slides: new Set(), kind: 'normal' }],
    materialIndex: 0,
    isSlides: false,
    query: [t.title, t.title, t.summary, ...(t.keyPoints ?? []), ...(t.keyTerms ?? []).map((k) => `${k.term} ${k.term} ${k.definition}`)].join(' '),
    sourceIds: (t.sourceMaterials ?? []).map(String),
  }));
  const units = [];
  for (const p of parsed) {
    let heading = null;
    for (const s of p.sections) {
      if (s.kind === 'junk') continue;
      heading = s.title ?? heading;
      for (const u of s.body) if (u.type === 'para' || u.type === 'bullet') units.push({ ...u, material: p.index, context: heading });
    }
  }
  const idf = buildIdf([...topics.map((t) => contentStems(t.query, lang)), ...units.map((u) => contentStems(u.text, lang))]);
  const tv = topics.map((t) => vectorize(contentStems(t.query, lang), idf));
  for (const u of units) {
    const v = vectorize(contentStems(`${u.context ?? ''} ${u.text}`, lang), idf);
    let best = -1;
    let bestSim = 0.05;
    tv.forEach((vec, i) => {
      const s = cosine(v, vec);
      if (s > bestSim) {
        bestSim = s;
        best = i;
      }
    });
    if (best >= 0) {
      topics[best].parts[0].units.push(u);
      topics[best].materialIndex = topics[best].parts[0].units[0].material;
    }
  }
  return topics;
};

/** Phrase occurrences inside a text (used for masking terms). */
export const phraseSpans = (text, key, lang) =>
  extractPhrases(text, lang).filter((p) => p.key === key).map((p) => ({ start: p.start, end: p.end }));
