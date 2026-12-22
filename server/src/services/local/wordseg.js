/**
 * Repairs English words that PDF text extraction glued together: "Principlesof management",
 * "Threefundamentaldimensionsofglobal leadership", "Master‘sDegree", "view,theredistribution",
 * "3.Whatare". A unigram word segmentation (dynamic programming over word costs taken from a
 * frequency-ordered English word list, the approach of Norvig's segmenter and wordninja) splits a
 * token only when every piece is a plausible English word and the split is clearly cheaper.
 *
 * Never split: listed words (except runs of very frequent words such as "ofthe"), proper nouns and
 * long terms the list does not know ("sociotechnical", "Taylorism", "Petrauskaite"), acronyms,
 * URLs, e-mail addresses, and anything in a material that is not English.
 *
 * Word list: the frequency-ordered English list of the `wordninja` project (MIT), shipped in the
 * `wordsninja` npm package (MIT). Loaded lazily, once per process/worker thread.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

/** Words of management/business courses missing from the list (kept whole, usable as pieces). */
const DOMAIN_WORDS =
  'groupthink stakeholder sociotechnical onboarding offboarding upskilling reskilling crowdfunding crowdsourcing ' +
  'offshoring nearshoring reshoring insourcing workflow workflows ecommerce fintech glocalization glocalisation ' +
  'internationalisation digitalisation digitalization servitization coopetition intrapreneurship intrapreneur ' +
  'cryptocurrency blockchain greenwashing mindsets skillset skillsets dataset datasets roadmap deliverables ' +
  'presenteeism telework teleworking homeworking taylorism fordism scalability decarbonisation decarbonization ' +
  'disempowerment eldercare gamification hashtag startups cybersecurity equifinality reframing ideation sociocultural';

let RANKS = null;
let LOG_N = 1;
/** Names of the material being repaired (lower case → rank used for them), see repairGluedText. */
let NAMES = new Map();
const NAME_RANK = 30_000;

/** Frequency rank of every word (0 = most frequent); empty when the word list is unavailable. */
const ranks = () => {
  if (RANKS) return RANKS;
  RANKS = new Map();
  try {
    const require = createRequire(import.meta.url);
    const dir = path.dirname(require.resolve('wordsninja/package.json'));
    const words = JSON.parse(fs.readFileSync(path.join(dir, 'words-en.json'), 'utf8'));
    words.forEach((w, i) => {
      if (typeof w === 'string' && !RANKS.has(w)) RANKS.set(w, i);
    });
    for (const w of DOMAIN_WORDS.split(' ')) if (!RANKS.has(w)) RANKS.set(w, 25_000);
  } catch {
    RANKS.clear(); // without the word list the text is left as it is
  }
  LOG_N = Math.log(Math.max(RANKS.size, 2));
  return RANKS;
};

/** True when the segmenter can work (word list loaded). */
export const segmenterAvailable = () => ranks().size > 0;

/**
 * Frequency rank of an English word (0 = most frequent; also regular inflections of listed words),
 * or undefined for words the list does not know (and when the list is unavailable).
 */
export const englishRank = (word) => {
  const w = String(word ?? '').toLowerCase();
  return w && segmenterAvailable() ? rankOf(w) : undefined;
};

// One- and two-letter words that may be pieces of a glued token. Other short entries of the list
// are noise ("ol", "ur", "te") and would cut names into fragments.
const SHORT_OK = new Set('a am an as at be by do go he if in is it me my no of on or so to up us vs we'.split(' '));

// Bound morphemes: never a word of their own ("Taylor|ism", "socio|technical").
const BOUND = new Set(
  ('ism isms ist ists ness ship ships ment ments able ible tion tions ation ations ize izes ise ises ity ful less ' +
    'ly er ers ed ing ings al als ic ics ical ology ologies ologist ward wards wise hood dom doms ee ees ian ians ' +
    'ive ives ory ence ance ant ent ous ary ate ates ated ating ' +
    'socio neo bio eco geo psycho pseudo proto multi inter intra trans sub super hyper hypo micro macro mega meta mono ' +
    'poly non anti pre post pro re un de dis mis co counter cross semi mid tele techno info cyber auto extra ultra mini ' +
    'maxi fore uni bi tri omni pan para peri quasi retro').split(' '),
);

const FUNCTION_WORDS = new Set(
  ('the of to in on at by for and or is are was were be a an as with from that this it its not has have had can will ' +
    'do does how what which who why when where if we you they he she our your their his her into than then also about ' +
    'more most all each such would should could may might must there these those some any but out up between ' +
    'through only').split(' '),
);

const JUNK_CACHE = new Map();
const JUNK_PARTS = new Set(['other', 'every', 'them', 'least', 'us', 'me']);
/**
 * Rare entries of the list that are two function words glued together ("eachother", "foryour",
 * "inthe"): artefacts of the corpus the list was built from, treated as unknown.
 */
const isJunkCompound = (w, rank) => {
  if (rank < 45_000 || w.length < 4) return false;
  if (JUNK_CACHE.has(w)) return JUNK_CACHE.get(w);
  const fn = (x) => FUNCTION_WORDS.has(x) || JUNK_PARTS.has(x);
  let junk = false;
  for (let i = 1; i < w.length && !junk; i += 1) junk = fn(w.slice(0, i)) && fn(w.slice(i));
  JUNK_CACHE.set(w, junk);
  return junk;
};

/** Rank of a word or of a regular inflection of a listed word ("mindset" ← "mindsets"). */
const rankOf = (w) => {
  const r = ranks();
  const direct = r.get(w);
  if (direct !== undefined) return isJunkCompound(w, direct) ? NAMES.get(w) : direct;
  if (NAMES.has(w)) return NAMES.get(w);
  if (w.length < 6) return undefined;
  const tries = [
    w.endsWith('s') ? null : `${w}s`,
    w.endsWith('s') ? w.slice(0, -1) : null,
    w.endsWith('es') ? w.slice(0, -2) : null,
    w.endsWith('ed') ? w.slice(0, -2) : null,
    w.endsWith('ed') ? w.slice(0, -1) : null,
  ];
  let best;
  for (const t of tries) {
    if (!t || t.length < 5) continue;
    const x = r.get(t);
    if (x !== undefined && (best === undefined || x < best)) best = x;
  }
  return best === undefined ? undefined : best + 2000;
};

const costOfRank = (rank) => Math.log((rank + 1) * LOG_N);
/** Each extra piece costs a little: prefer "inform and" to "in form and". */
const PIECE_PENALTY = 1;

/** A word that may be a piece of a glued token: frequent enough for its length, not a bound morpheme. */
const pieceRank = (w) => {
  if (NAMES.has(w)) return NAMES.get(w);
  if (BOUND.has(w)) return undefined;
  if (w.length <= 2) return SHORT_OK.has(w) ? ranks().get(w) : undefined;
  const rank = rankOf(w);
  if (rank === undefined) return undefined;
  if (w.length === 3 && rank > 2500) return undefined;
  if (w.length === 4 && rank > 12_000) return undefined;
  if (rank > (w.length === 5 ? 30_000 : w.length === 6 ? 45_000 : w.length === 7 ? 70_000 : 110_000)) return undefined;
  return rank;
};

const MAX_WORD = 24;

/** Cheapest split of a lower-case string into plausible words, or null. */
const bestSplit = (s) => {
  const n = s.length;
  const cost = new Array(n + 1).fill(Infinity);
  const back = new Array(n + 1).fill(-1);
  cost[0] = 0;
  for (let i = 1; i <= n; i += 1) {
    for (let j = Math.max(0, i - MAX_WORD); j < i; j += 1) {
      if (cost[j] === Infinity) continue;
      const rank = pieceRank(s.slice(j, i));
      if (rank === undefined) continue;
      const c = cost[j] + costOfRank(rank) + PIECE_PENALTY;
      if (c < cost[i]) {
        cost[i] = c;
        back[i] = j;
      }
    }
  }
  if (cost[n] === Infinity) return null;
  const pieces = [];
  for (let i = n; i > 0; i = back[i]) pieces.unshift([back[i], i]);
  return { pieces, cost: cost[n] - PIECE_PENALTY * pieces.length };
};

const APOS = /['’‘]/u;
const POSSESSIVE_RE = /^(\p{L}+)['’‘](s|t|ve|re|ll|d|m)(?=\p{L}|$)/u;
const isKnown = (w) => rankOf(w.toLowerCase()) !== undefined;

/**
 * Splits one letter run (may contain one apostrophe) into words, or returns null to keep it.
 * `inCamel`: the run is a part of a camel-glued token, so its capital is no sign of a name.
 */
const splitRun = (run, { inCamel = false } = {}) => {
  const lower = run.toLowerCase();
  const caps = run.length > 1 && /^\p{Lu}+$/u.test(run.replace(APOS, ''));
  // "Master‘sDegree" / "manager’sprimary": possessive or contraction followed by more letters.
  const pos = POSSESSIVE_RE.exec(run);
  if (pos && run.length > pos[0].length) {
    const head = pos[0];
    const rest = run.slice(head.length);
    let headWords = [head];
    if (!isKnown(pos[1])) {
      const split = splitRun(pos[1]);
      if (!split) return null;
      headWords = [...split.slice(0, -1), `${split.at(-1)}${head.slice(pos[1].length)}`];
    }
    const tail = isKnown(rest) && rest.length >= 3 ? [rest] : splitRun(rest);
    return tail ? [...headWords, ...tail] : null;
  }
  if (APOS.test(run)) return null;
  if (!/^[a-z]+$/.test(lower)) return null; // other alphabets and accented letters: names, other languages
  if (lower.length < (caps ? 7 : 5)) return null;

  const known = rankOf(lower);
  const split = bestSplit(lower);
  if (!split && known === undefined && NAMES.size && /^\p{Lu}\p{Ll}{3}/u.test(run)) return splitAfterName(run);
  if (!split || split.pieces.length < 2) return null;
  const words = split.pieces.map(([a, b]) => run.slice(a, b));
  const pieceRanks = words.map((w) => pieceRank(w.toLowerCase()));
  const capitalised = !inCamel && /^\p{Lu}\p{Ll}/u.test(run);
  if (known !== undefined) {
    // A listed word is only split when it is a run of very frequent words ("ofthe", "andthe").
    if (capitalised) return null;
    if (pieceRanks.some((r) => r > 1500)) return null;
    if (split.cost + (known < 50_000 ? 4 : 2) >= costOfRank(known)) return null;
    return words;
  }
  // Unknown token: accept only a confident split.
  // Names of the material are known pieces; judge the confidence on the other words.
  const plain = words.filter((w) => !NAMES.has(w.toLowerCase()));
  const plainCost = plain.reduce((n, w) => n + costOfRank(pieceRank(w.toLowerCase())), 0);
  if (plain.length && plainCost / plain.length > (caps ? 10.5 : 11.6)) return null;
  if (words.filter((w) => w.length <= 2).length > Math.ceil(words.length / 2)) return null;
  if (capitalised && words.length === 2) {
    // A capitalised word cut in two is often a name ("Edita", "Isaacson", "Eurofound"): split only
    // with a function word next to a common word ("Conceptof", "Dependson", "Bycriticizing") or
    // into two common words in a long token ("Expertpower", "Coreinsight").
    // A final "a" only after a long common word ("Removinga"), not in names ("Edita").
    if (NAMES.has(words[0].toLowerCase())) return words; // "Cynefinframework"
    const fn = words.findIndex((w, i) => FUNCTION_WORDS.has(w.toLowerCase()) && !(i === 1 && w === 'a' && (words[0].length < 6 || pieceRanks[0] > 15_000)));
    if (fn >= 0) {
      if (pieceRanks[1 - fn] > 40_000) return null;
    } else if (run.length < 10 || pieceRanks.some((r) => r > 16_000)) return null;
  }
  return words;
};

/**
 * A name of the material (seen on its own elsewhere) glued to ordinary words: "Fayolcallsit" →
 * Fayol calls it, "Folletintroducedanew" → Follet introduced a new. The rest must split confidently.
 */
const splitAfterName = (run) => {
  const lower = run.toLowerCase();
  for (let k = 4; k <= Math.min(14, run.length - 6); k += 1) {
    if (!NAMES.has(lower.slice(0, k))) continue;
    const rest = bestSplit(lower.slice(k));
    if (!rest || rest.pieces.length < 2 || rest.cost / rest.pieces.length > 10.5) continue;
    const words = rest.pieces.map(([a, b]) => run.slice(k + a, k + b));
    if (words[0].length < 2 || words.filter((w) => w.length <= 2).length > Math.ceil(words.length / 2)) continue;
    return [run.slice(0, k), ...words];
  }
  return null;
};

/** "GDPRis" → GDPR is; "GRIStandards" → GRI Standards; "ALSslides" → ALS slides. Null if unsure. */
const splitAcronymPrefix = (run) => {
  const m = /^(\p{Lu}{2,})(\p{Ll}+)$/u.exec(run);
  if (!m) return null;
  const [, caps, rest] = m;
  if (rest === 's') return null; // "KPIs", "CEOs"
  // Plural acronym glued to a word: "KPIsto" → KPIs to.
  if (/^s\p{Ll}{2,}$/u.test(rest) && wordish(rest.slice(1))) return [`${caps}s`, rest.slice(1)];
  if (rest.length >= 2 && (SHORT_OK.has(rest) || (rest.length >= 3 && isKnown(rest)))) return [caps, rest];
  const restSplit = rest.length >= 5 ? splitRun(rest) : null;
  if (restSplit) return [caps, ...restSplit];
  const word = caps.slice(-1) + rest;
  if (caps.length >= 3 && word.length >= 3 && isKnown(word)) return [caps.slice(0, -1), word];
  return null;
};

/** Parts of a camel-glued run ("SixThinkingHats", "leadershipEthical"), or null when unsafe. */
const camelParts = (run) => {
  const raw = run.split(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll}{2,})/u);
  // "McGregor", "MacArthur": the prefix belongs to the next part.
  const parts = [];
  for (const p of raw) {
    if (parts.length && /^(?:Mc|Mac)$/.test(parts.at(-1))) parts[parts.length - 1] += p;
    else parts.push(p);
  }
  if (parts.length < 2) return parts[0] === run && raw.length > 1 ? [run] : null;
  if (isKnown(run)) return [run]; // "PowerPoint", "YouTube"
  // "McGregor", "LinkedIn", "iPhone", "OpenAI": short parts belong to a name, except a leading
  // lower-case function word glued to a name ("inMassachusetts", "ofJapanese").
  const shortOk = (p, i) =>
    p.replace(APOS, '').length >= 3 || (i === 0 && SHORT_OK.has(p) && p.length === 2) || (i > 0 && /^(?:II|IV|VI|IX|XI)$/.test(p));
  if (!parts.every(shortOk)) return [run];
  return parts;
};

const POSSESSIVE_WORD_RE = /^(\p{L}+)['’‘](?:s|t|ve|re|ll|d|m)$/u;

/** Segments one letter run; returns it unchanged when nothing is safe to change. */
const segmentRun = (run) => {
  const acronym = splitAcronymPrefix(run);
  if (acronym) return acronym.join(' ');
  const camel = camelParts(run);
  if (camel?.length === 1) return run;
  if (camel) {
    const out = [];
    for (const part of camel) {
      // Glued words inside a part ("Isthe", "Dependson") even when the word list has the glued form.
      const split = /^\p{Lu}+$/u.test(part) ? null : (splitAcronymPrefix(part) ?? splitRun(part, { inCamel: true }));
      if (split) out.push(...split);
      else if (isKnown(part) || /^\p{Lu}+$/u.test(part) || isKnown(POSSESSIVE_WORD_RE.exec(part)?.[1] ?? '')) out.push(part);
      else if (/^\p{Lu}\p{Ll}+$/u.test(part)) out.push(part); // a name: "EthanMollick"
      else return run;
    }
    return out.join(' ');
  }
  const split = splitRun(run);
  return split ? split.join(' ') : run;
};

const URLISH_RE = /(?:https?:\/\/|www\.|doi\.org|\S@\S|\.(?:com|org|net|edu|gov|lt|eu|pdf|docx?|pptx?|php|html?)\b|\?\w+=|\w_\w)/i;
const ORDINAL_RE = /^(?:st|nd|rd|th)$/;

/** True when a lower-case run is a word or a confidently glued run of words. */
const wordish = (s) => (s.length >= 2 && SHORT_OK.has(s)) || (s.length >= 3 && isKnown(s)) || Boolean(splitRun(s));

/** Spaces after punctuation glued to the next word ("view,the", "Simple:Cause", "3.What", "the“Hierarchy"). */
const spacePunctuation = (chunk) =>
  chunk
    .replace(/(^|[\s•▪●◦‣∙○■□➢➤►▶✓✔])(\d{1,2})\.(?=\p{Lu}\p{Ll})/gu, '$1$2. ')
    .replace(/([\p{L}\p{N})\]”’"]\p{L}|\p{L}[)\]”’"])([,;:])(?=\p{Lu}|\p{Ll}{2})/gu, '$1$2 ')
    .replace(/(\p{Ll}{2})([.?!])(?=\p{Lu}\p{Ll})/gu, '$1$2 ')
    .replace(/(\p{Ll}{2})&(?=\p{L}{2})/gu, '$1 & ')
    .replace(/(\p{Ll}{2})(\d{4})(?!\d)/gu, '$1 $2')
    .replace(/(\p{Ll}{2})(\p{Lu}\.)(?=\s?\p{Lu}|$)/gu, '$1 $2') // "toM.P.Follet", "SimonandJ. G. March"
    .replace(/(^|[^\p{L}])(\p{Lu}\p{Ll}?\.)(?=\p{Lu}\p{Ll}{2})/gu, '$1$2 ') // "E.Mayo", "Ch.Barnard"
    .replace(/(\p{Ll}{2})\((?=[\p{L}\d]{3})/gu, '$1 (')
    .replace(/(\p{Ll}{2})\((?=\d{1,2}\))/gu, '$1 (')
    .replace(/(\((?:\d{1,2}|[^()\s][^()]{3,})\))(?=\p{L})/gu, '$1 ')
    .replace(/(\p{L})([„«])/gu, '$1 $2')
    .replace(/(\p{Ll})“(?=\p{L})/gu, '$1 “')
    .replace(/(\p{L}[.!?]?)”(?=\p{L})/gu, '$1” ')
    .replace(/(?<!\p{L})(\p{L}\p{Ll}+)(?=\d+(?:st|nd|rd|th|s)?(?!\p{L}))/gu, (m, w) => (wordish(w.toLowerCase()) ? `${w} ` : m))
    .replace(/(\d)(\p{Ll}{2,})/gu, (m, d, rest) => {
      // "14principles", "1923in"; never "1960s" or "3rd"; "4thindustrial" → "4th industrial".
      const ord = /^(st|nd|rd|th)(\p{Ll}*)$/u.exec(rest);
      if (ord && ORDINAL_RE.test(ord[1])) return ord[2].length >= 3 && wordish(ord[2]) ? `${d}${ord[1]} ${ord[2]}` : m;
      return wordish(rest) ? `${d} ${rest}` : m;
    });

/** Segments the glued words of one line of English text. */
export const segmentLine = (line) => {
  if (!line || !segmenterAvailable()) return line;
  return line
    .split(/(\s+)/)
    .map((chunk) => {
      if (!chunk.trim() || URLISH_RE.test(chunk)) return chunk;
      return spacePunctuation(chunk).replace(/\p{L}+(?:['’‘]\p{L}+)?/gu, (run) => segmentRun(run));
    })
    .join('');
};

/** Share of a text's word tokens (2+ letters) that are English words. */
export const englishCoverage = (text) => {
  const tokens = String(text).toLowerCase().match(/\p{L}{2,}/gu) ?? [];
  if (!tokens.length) return 0;
  let hits = 0;
  for (const t of tokens) if (rankOf(t) !== undefined) hits += 1;
  return hits / tokens.length;
};

/**
 * Repairs glued words in a material when it is English: `lang` is 'en' or unknown and, after the
 * repair, at least 60% of its tokens are English words. Line structure is kept. `names`: from
 * collectNames() over all materials of the course (default: the names of this text).
 */
export const repairGluedText = (text, lang = null, { names = null } = {}) => {
  const s = String(text ?? '');
  if (!s || (lang && lang !== 'en') || !segmenterAvailable()) return s;
  const previous = NAMES;
  NAMES = names ?? findNames(s);
  try {
    const repaired = s
      .split('\n')
      .map((line) => segmentLine(line))
      .join('\n');
    return repaired !== s && englishCoverage(repaired.slice(0, 40_000)) >= 0.6 ? repaired : s;
  } finally {
    NAMES = previous;
  }
};

/**
 * Names the material uses on their own ("Fayol (1841-1925)", "Cynefin: …", "M.P. Follet,"): capitalised
 * words the list does not know (or only as rare entries) that do not start with a common word. They
 * may then be recognised inside glued runs ("Fayolcallsit", "Cynefinframework").
 */
/** Names used by a course's materials (see findNames), for repairGluedText. */
export const collectNames = (texts) => (segmenterAvailable() ? findNames(texts.join('\n')) : new Map());

const findNames = (text) => {
  const names = new Map();
  const r = ranks();
  const source = String(text);
  for (const m of source.matchAll(/(?<![\p{L}'’‘])(\p{Lu}\p{Ll}{3,11})(?=['’‘]s(?!\p{L})|[^\p{L}'’‘]|$)/gu)) {
    const w = m[1].toLowerCase();
    if (names.has(w) || !/^[a-z]+$/.test(w)) continue;
    const rank = r.get(w);
    if (rank !== undefined && rank < NAME_RANK) {
      // A listed but uncommon word used as a name inside a sentence: "E. Mayo", "by Simon".
      const before = source.slice(Math.max(0, m.index - 4), m.index);
      if (rank >= 3000 && /(?:\b\p{Lu}\.\s?|\p{Ll}\s)$/u.test(before)) names.set(w, rank);
      continue;
    }
    if (rank !== undefined && isJunkCompound(w, rank)) continue; // "Ifthat"
    if (rank === undefined && splitRun(m[1])) continue; // glued words, "Howvaluesare"
    let commonStart = false;
    for (let j = 4; j < w.length && !commonStart; j += 1) commonStart = (r.get(w.slice(0, j)) ?? Infinity) < 20_000;
    if (!commonStart) names.set(w, NAME_RANK);
  }
  // "Fayolcallsit" is "Fayol" + words, not a name of its own.
  for (const w of [...names.keys()]) {
    for (let k = 4; k < w.length - 1; k += 1) {
      if (names.has(w.slice(0, k))) {
        names.delete(w);
        break;
      }
    }
  }
  return names;
};
