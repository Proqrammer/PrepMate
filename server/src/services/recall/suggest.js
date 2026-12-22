/**
 * Exam questions suggested from the student's slides when there is no list from the lecturer: the best
 * open questions of the study pack and the defined terms of each topic. Pure.
 */
import { MESSAGES, t } from '../local/i18n.js';
import { contentStems, dedupeKey, detectLanguage, squash, wordCount } from '../local/text.js';

export const MAX_SUGGESTIONS = 20;
const PER_TOPIC = 2;
const MAX_CHARS = 300;

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const templateRe = (template) => new RegExp(`^${template.split(/\{\w+\}/).map(escapeRe).join('(.+?)')}$`, 'iu');
/** Kinds of questions, best first. */
const KINDS = [
  ['define', 'qDefine'],
  ['compare', 'qCompare'],
  ['explain', 'qExplainTopic'],
  ['criticism', 'qCriticism'],
  ['example', 'qExample'],
];
const TEMPLATES = KINDS.flatMap(([kind, key], rank) =>
  Object.values(MESSAGES).filter((messages) => messages[key]).map((messages) => ({ kind, rank, re: templateRe(messages[key]) })),
);
const QUOTED_RE = /[“„«]\s*(.+?)\s*[”“»]/gu;

/** Slides about the course itself, not about its content. */
const COURSE_RE = new RegExp(
  '^(?:' +
    [
      '(?:the )?(?:course|module|subject|class|lecture|seminar|workshop) (?:orientation|introduction|overview|outline|information|info|structure|content|contents|plan|description|requirements?|policy|policies|rules|objectives|goals|aims|schedule|assessment|materials|literature)',
      'introduction to (?:the|this) (?:course|module|class|lecture|subject)',
      '(?:introduction|overview|orientation|agenda|outline|syllabus|contents?|table of contents|summary|conclusions?|recap|references|bibliography|literature|sources|homework|assignments?|discussion|exercises?|activity|activities|group work|case study|key takeaways|takeaways|warm[- ]up|break|welcome|contacts?|thanks?|questions(?: and answers)?|q ?& ?a)',
      '(?:agenda|plan|topics?|outline) (?:for|of) (?:today|the day|the lecture|this lecture|the course|this course)',
      '(?:today.s|lecture|seminar|session|class) (?:agenda|plan|topics?|outline)',
      '(?:learning|session) (?:objectives?|outcomes?|goals?|aims?)',
      '(?:assessment|grading|evaluation) (?:criteria|scheme|system|structure|policy)',
      '(?:exam|test|mid-?term) (?:information|info|format|rules|preparation|dates?)',
      '(?:lecture|week|topic|seminar|session|unit|module|chapter|part|slide|page) \\d+',
      '(?:recommended|required|further|suggested) (?:reading|literature)s?',
      // lt, tr, az, ru
      '(?:kurso|dalyko|modulio|paskaitos) (?:apžvalga|planas|įvadas|tikslai|turinys|struktūra|aprašas)', 'įvadas', 'turinys', 'darbotvarkė', 'išvados', 'santrauka', 'literatūra', 'ačiū',
      '(?:dersin?|kursun?) (?:planı|tanıtımı|içeriği|amacı|amaçları|konuları|izlencesi|programı)', 'giriş', 'içindekiler', 'gündem', 'özet', 'sonuç', 'kaynakça', 'kaynaklar', 'teşekkürler',
      '(?:dərsin|fənnin|kursun) (?:planı|məqsədi|məzmunu|proqramı|mövzusu)', 'mündəricat', 'nəticə', 'ədəbiyyat', 'xülasə', 'təşəkkürlər',
      '(?:план|цели|содержание|структура|программа) (?:курса|лекции|занятия)', 'введение', 'содержание', 'заключение', 'выводы', 'литература', 'спасибо',
    ].join('|') +
    ')$',
  'iu',
);
const THANKS_RE = /^(?:thank(?:s| you)|welcome to|any questions|ačiū|teşekkür|təşəkkür|спасибо)(?![\p{L}])/iu;
const SENTENCE_START_RE =
  /^(?:it|its|this|that|these|those|there|here|we|you|they|he|she|i|let|please|note|remember|if|when|because|since|while|although|so|but|and|or|then|also|in this|in the|as|how|what|why|who|which|where|tai|šis|ši|mes|jei|kai|bet|ir|kaip|kas|kodėl|bu|şu|biz|eğer|ama|ve|nasıl|neden|əgər|amma|və|necə|niyə|это|мы|если|но|и|как|что|почему)(?![\p{L}])/iu;
/** Lower case only: "Vitamin A" is a term, "types of a" is not. */
const OPEN_END_RE = /(?:[.,:;!?…&/\\+=(–—-]|(?<![\p{L}])(?:and|or|of|to|the|a|an|in|on|for|with|by|from|as|is|are|that|which|ir|su|ve|ile|və|ilə|и|с|в))$/u;
/** "IT governance", "WHO guidelines": an abbreviation, not the first word of a sentence. */
const ABBREVIATION_START_RE = /^\p{Lu}{2,}(?![\p{L}])/u;

/** false for headings that only make sense on the slide ("Agenda", "We can see that", "Types of:"). */
export function isRealTerm(raw) {
  const term = squash(raw);
  const letters = term.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 3 || (letters === 3 && term !== term.toUpperCase())) return false;
  if (letters < term.replace(/\s/g, '').length * 0.6) return false;
  if (wordCount(term) > 9 || term.length > 100) return false;
  if (/^\d+(?:[.)]|\s*[/-]\s*\d)|\||https?:|www\.|\bcont(?:inued|\.|’d|'d)|\(\d+\s*\/?\s*\d*\)$/iu.test(term)) return false;
  return !OPEN_END_RE.test(term) && (ABBREVIATION_START_RE.test(term) || !SENTENCE_START_RE.test(term)) && !COURSE_RE.test(term) && !THANKS_RE.test(term);
}

/** The kind, rank and quoted terms of a question of the study pack; null when it is no exam question. */
function describe(prompt) {
  // "Slide title", empty line, the lecturer's own question: only the question. A quoted claim is not usable.
  const blocks = String(prompt ?? '').split(/\n\s*\n/).map(squash).filter(Boolean);
  const text = blocks.at(-1) ?? '';
  if (!text || text.length > MAX_CHARS || wordCount(text) < 3 || /_{3,}|\.{4,}|^[“„«"]/u.test(text)) return null;
  const terms = [...text.matchAll(QUOTED_RE)].map((match) => match[1]);
  if (!terms.every(isRealTerm)) return null;
  const found = TEMPLATES.find(({ re }) => re.test(text));
  if (found) return { text, kind: found.kind, rank: found.rank };
  // Something else counts only when it is a complete question or task.
  return /[?.]$/.test(text) ? { text, kind: 'other', rank: KINDS.length } : null;
}

const TASK_WORDS =
  'define explain discuss compare describe analyse analyze identify outline evaluate give list name main idea ideas concept concepts important difference between example examples key role briefly';

const signature = (text, lang, ignored) => new Set(contentStems(text, lang).filter((stem) => !ignored.has(stem)));
const shared = (a, b) => [...a].filter((stem) => b.has(stem)).length;
const similarity = (a, b) => {
  const common = shared(a, b);
  return common / Math.max(1, a.size + b.size - common);
};
/** Existing questions often ask for more ("Define culture and discuss its levels"): that covers the term too. */
const alreadyAsked = (mine, theirs) => similarity(mine, theirs) >= 0.7 || (mine.size >= 2 && shared(mine, theirs) === mine.size && similarity(mine, theirs) >= 0.5);

/**
 * @param {{ topics: Array<{ _id, title, keyTerms?, summary?, isSupplementary? }>,
 *           questions: Array<{ topic, type, prompt }>, existing: Array<{ text, parts? }> }} input
 * @returns {Array<{ text: string, group: string|null }>}
 */
export function buildSuggestions({ topics = [], questions = [], existing = [] }) {
  const sample = topics.map((topic) => `${topic.summary ?? ''} ${(topic.keyTerms ?? []).map((k) => k?.definition ?? '').join(' ')}`).join('\n');
  const detected = detectLanguage(sample.slice(0, 20_000)).lang;
  const lang = MESSAGES[detected] ? detected : 'en';
  const taskText = KINDS.map(([, key]) => t(lang, key, { term: '', topic: '', a: '', b: '' })).join(' ');
  const ignored = new Set(contentStems(`${taskText} ${lang === 'en' ? TASK_WORDS : ''}`, lang));
  const known = existing.map((q) => signature(`${q.text} ${(q.parts ?? []).join(' ')}`, lang, ignored));
  const knownKeys = new Set(existing.map((q) => dedupeKey(q.text)));

  const chosen = [];
  const pools = topics
    .filter((topic) => !topic.isSupplementary && !COURSE_RE.test(squash(topic.title)) && !THANKS_RE.test(squash(topic.title)))
    .map((topic, index) => {
      const title = squash(topic.title);
      const own = questions.filter((q) => q.type === 'open' && String(q.topic ?? '') === String(topic._id)).map((q) => describe(q.prompt));
      const made = (topic.keyTerms ?? [])
        .filter((k) => isRealTerm(k?.term) && wordCount(k.definition) >= 5)
        .map((k) => describe(t(lang, 'qDefine', { term: squash(k.term) })));
      if (isRealTerm(title)) made.push(describe(t(lang, 'qExplainTopic', { topic: title })));
      // Stable sort: the questions of the study pack stay before the ones made here.
      const pool = [...own, ...made].filter(Boolean).sort((a, b) => a.rank - b.rank);
      return { index, group: isRealTerm(title) ? title : null, pool, kinds: new Set(), left: PER_TOPIC };
    });

  // One question of every topic first, then a second one of another kind, then of any kind.
  for (const pass of [0, 1, 2]) {
    for (const topic of pools) {
      if (chosen.length >= MAX_SUGGESTIONS) break;
      if (!topic.left) continue;
      const pick = topic.pool.find((candidate) => {
        if (pass === 1 && topic.kinds.has(candidate.kind)) return false;
        const mine = signature(candidate.text, lang, ignored);
        if (!mine.size || knownKeys.has(dedupeKey(candidate.text))) return false;
        return !known.some((theirs) => alreadyAsked(mine, theirs)) && !chosen.some((other) => similarity(mine, other.signature) >= 0.7);
      });
      if (!pick) continue;
      topic.left -= 1;
      topic.kinds.add(pick.kind);
      chosen.push({ topic: topic.index, text: pick.text, group: topic.group, signature: signature(pick.text, lang, ignored) });
    }
  }
  return chosen.sort((a, b) => a.topic - b.topic).map(({ text, group }) => ({ text, group }));
}
