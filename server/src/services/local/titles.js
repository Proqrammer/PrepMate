/**
 * Topic titles a lecturer would put in a syllabus: short, meaningful, correctly spaced and cased.
 *
 *  - cleanHeading(): removes what is not part of a title: file-name artefacts (extensions,
 *    underscores, "(5)", dates, years, "slides", "online"), label prefixes ("Topic 6", "Theory 10",
 *    "Lecture 1", "Part 3", "Q.", "1.2"), activity labels ("TASK 1:", "Opening case:"), glosses
 *    ("(lit.) mokslinis"), life dates "(1908-1970)", repeated words, "What is …?" wrappers.
 *  - headingQuality(): 0 (unusable) … 1 (a good syllabus title). Rejects times, e-mails, people
 *    with academic titles, dates, single generic words, audience prompts ("Vote", "To stop"),
 *    truncated fragments, other-language lines; penalises assertions, questions and long lines.
 *  - formatTitle(): one casing for the whole course (Title Case for English material; fixes ALL
 *    CAPS while keeping acronyms such as SWOT, HRM, AI, P&G).
 *  - chooseTopicTitles(): per topic, the best-scoring heading among its own heading, the headings of
 *    merged sections, the parent heading and the material's title (weighted by how much of the
 *    topic each one covers and how well it matches the topic's key phrases), or a title built from
 *    the topic's key phrases; titles are made unique.
 */
import { stem } from './stemmer.js';
import { squash, titleCase, tokenize, wordCount } from './text.js';
import { englishRank } from './wordseg.js';

const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';
const SEASONS = 'fall|autumn|spring|winter|summer';
const LABEL_WORDS = 'topic|theory|lecture|lect|part|chapter|unit|week|session|module|seminar|section|slide|slides|tema|paskaita|lesson|class';
const ACTIVITY_LABEL_RE = new RegExp(
  `^(?:opening|closing|final|bot|retrieval|real[- ]world|pair|group|individual|business)?\\s*(?:case(?: study| introduction)?|poll|task|exercise|activity|discussion|debrief|exit ticket|challenge|example|system check|video|film case|key takeaways|takeaways|question|quiz|reflection|self-reflection|workshop|homework|chat|warm-up|icebreaker|case debrief|example of policy|background)(?:\\s*\\d+)?\\s*[:•|–—-]\\s+`,
  'iu',
);
const SMALL_END_RE =
  /\b(?:of|the|and|or|to|in|for|with|a|an|on|by|from|that|which|as|at|is|are|be|was|were|their|its|our|your|his|her|than|vs|versus|between|into|about|can|will|would|should|must|we|you|they|this|these|those|but|nor|so|if|when|what|how|why|who|whose)$/i;
const IMPERATIVE_RE =
  /^(?:vote|prepare|watch|look|build|launch|check|improve|find|identify|discuss|use|take|answer|think|imagine|read|write|choose|try|stop|to stop|to be|make|let|go|move|pause|post|screenshot|share|plan|agree|ask|then ask|retrieve|generate|decide|intervene|converge|elaborate|defer|record|focus on|say|protect|hire|act|measure|keep|start|avoid|remember|note|consider|compare|explain|describe|analyse|analyze|evaluate|apply|define|list|name|give|complete|fill|tick|select|reflect|review|submit|bring|join|meet|follow|click|visit|open|download|upload)\b/i;
/** Words that make a poor title on their own or that only label a slide. */
const GENERIC_WORDS = new Set(
  ('vote poll chat purpose relevance factors factor functional strategic physical social financial economic political legal ' +
    'technological environmental system systems theory theories classical management analysis example examples case cases ' +
    'task tasks question questions discussion reflection self-reflection summary conclusion conclusions introduction ' +
    'overview background content contents context data results result findings inspiration decision decisions simulation ' +
    'consequence consequences learning tools tool provocation itself success balance organization organisation organizational ' +
    'organisational performance well-being wellbeing interaction definition definitions concept concepts notes note part ' +
    'section topic topics lecture slide slides presentation name agenda outline objectives aims goals goal scope methods ' +
    'method approach approaches model models issue issues problem problems challenge challenges design function functions ' +
    'importance features feature process processes structure types type elements element principles principle ideas idea ' +
    'remember important key main general other more test exam assignment requirements requirement information ' +
    'additional documented reported inferred keypoint composition inputs input outputs output feedback signal timing incentives ' +
    'safety power knowledge evidence emails email trends levels level stage stages step steps cycle work workload ' +
    'research study studies survey report case-study video film watch tips tip practical').split(' '),
);
/** Titles that announce material rather than name content ("Exam questions", "Questions for test preparation"). */
const ANNOUNCE_RE =
  /^(?:(?:exam|test|review|practice|revision|sample|seminar|discussion|control|self-check)\s+questions?|questions?\s+(?:for|to)\s+(?:the\s+)?(?:test|exam|review|discussion|revision|self-check)(?:\s+preparation)?|(?:test|exam)\s+preparation|prepare to answer|presentation name|thank you|thanks|key terms(?: and concepts)?|additional information|further reading|references|literature|sources|learning (?:outcomes|objectives)|lecture outcomes|what this lecture will help you explain|the management questions for today|by the end of (?:this|the) (?:lecture|session|seminar|course|module|class),? you (?:can|will)\b.*|you will be able to\b.*|scope of the (?:research|study)|research data|(?:key |main )?findings|results|methodology|research design)$/i;
/** Course, programme and institution names: not the name of a topic. */
const PROGRAMME_RE =
  /\b(?:studies for|degree|master[‘'’]?s|bachelor[‘'’]?s|programme|program me|study programme|semester|faculty|department|university|college|academy|institute)\b|\b(?:fall|spring|autumn|winter)\b|\b20\d{2}\s*\/\s*20\d{2}\b|^(?:research project|course|module)\s*\d*$/i;
/** Slide labels for activities and media rather than content. */
const ACTIVITY_WORD_RE = /\b(?:inspiration|video|watch|film|poll|quiz|break|chat|exercise|homework|debrief|icebreaker|warm-up|screenshot|exit ticket|blitz)\b/i;
const ACADEMIC_TITLE_RE = /(?:^|\s)(?:prof|dr|lect|lecturer|assoc|doc|asist|assist|phd|msc|mba|habil)\b\.?/i;

const lettersOf = (s) => s.match(/\p{L}/gu)?.length ?? 0;
const capitalise = (s) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

/** Words shared by the start of several file names of a course ("Research_Project_1_"), or ''. */
export const commonNamePrefix = (names) => {
  const lists = names.filter(Boolean).map((n) => String(n).replace(/\.[a-z0-9]+$/i, '').split(/[\s_]+/));
  if (lists.length < 2) return '';
  let best = '';
  for (const list of lists) {
    for (let k = list.length - 2; k >= 1; k -= 1) {
      const head = list.slice(0, k).join(' ').toLowerCase();
      const shared = lists.filter((l) => l.slice(0, k).join(' ').toLowerCase() === head && l.length > k + 1).length;
      if (shared >= 2 && shared >= lists.length * 0.5 && head.length > best.length) {
        best = head;
        break;
      }
    }
  }
  return best;
};
const isCapsWord = (w) => lettersOf(w) >= 2 && !/\p{Ll}/u.test(w);

/** Words of a title without punctuation. */
const wordsOf = (s) => squash(s).split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w));

/** Removes repeated halves: "TOO NARROW TOO NARROW" → "TOO NARROW", "SYMPTOMSYMPTOM" → "SYMPTOM". */
const dedupeRepeats = (s) => {
  let x = s.replace(/\b(\p{Lu}{3,})\1\b/gu, '$1');
  // "GOAL SEEKINGGOAL SEEKING", "INPUTS & OUTPUTSINPUTS & OUTPUTS": a label printed twice.
  for (let k = 3; k <= x.length - 3; k += 1) {
    const a = x.slice(0, k).trim();
    if (a.length >= 3 && a.toLowerCase() === x.slice(k).trim().toLowerCase()) {
      x = a;
      break;
    }
  }
  const words = x.split(' ');
  for (let n = Math.floor(words.length / 2); n >= 1; n -= 1) {
    if (words.length === 2 * n && words.slice(0, n).join(' ').toLowerCase() === words.slice(n).join(' ').toLowerCase()) {
      x = words.slice(0, n).join(' ');
      break;
    }
  }
  return x;
};

/** A material's file name as a title: "Topic 6 International Marketing Management.pdf" → "International Marketing Management". */
export const cleanMaterialName = (name, { prefix = '' } = {}) => {
  if (!name) return null;
  let s = String(name)
    .replace(/\.(?:pdf|docx?|pptx?|txt|md|rtf|odt|odp|key)$/i, '')
    .replace(/[_+]+/g, ' ')
    .replace(/\s*\(\d{1,3}\)\s*$/, '') // "(5)" copy number
    .replace(/\((?:\p{Lu}\.?\s+)(\p{Lu}\p{Ll}{2,})\)/gu, '($1)') // "(A Fayol)" → "(Fayol)"
    .trim();
  if (prefix && s.toLowerCase().startsWith(`${prefix} `)) s = s.slice(prefix.length + 1); // "Research Project 1 …"
  // Course code / project prefix before a lecture label: "Research Project 1 Lecture 1 Selecting a Research Topic".
  const lecture = new RegExp(`^.*?\\b(?:${LABEL_WORDS})\\s*\\d+[.:)–—-]?\\s+(?=\\S+\\s+\\S)`, 'iu').exec(s);
  if (lecture && lecture.index === 0 && /\d/.test(lecture[0])) s = s.slice(lecture[0].length).replace(/^[-–—:.\s]+/, ''); // "Week 3 - Marketing basics"
  s = s
    .replace(/^\d{1,3}\s*[-_.)]?\s*/u, '') // "4 Theory …", "1_BUSINESS…", "7-methods …"
    .replace(/^(\p{L}+)\s+(?=\p{Lu}[\p{Ll}\p{Lu}]+\s+(?!of\b|and\b))/u, (m, w) => (new RegExp(`^(?:${LABEL_WORDS})$`, 'i').test(w) ? '' : m)) // "Theory Globalization …"
    .replace(/^(?:slides?|lecture notes|notes|presentation)\s+/i, '')
    .replace(new RegExp(`\\s+(?:slides?|online|presentation|final|draft|copy|v\\d+|${SEASONS})(?=\\s|$)`, 'giu'), ' ')
    .replace(/\s+\d{8}\b/g, ' ')
    .replace(new RegExp(`\\s+(?:19|20)\\d{2}(?:\\s*[-/]\\s*\\d{1,4})?(?:\\s+(?:${MONTHS}|${SEASONS}))?(?=\\s|$)`, 'giu'), ' ')
    .replace(/\s+\d{1,2}(?:\s*[\s_-]\s*\d{1,2})?\s*$/, '') // "WB 01", "1_3"
    .replace(/[\s.,;:–—-]+$/u, '');
  return squash(s) || null;
};

/**
 * Removes non-title parts of a heading. Returns { text, flags } or null when nothing is left.
 * flags: { question, activity, label } tell what was removed (used to lower the quality).
 */
export const cleanHeading = (raw) => {
  if (!raw) return null;
  const flags = { question: false, activity: false, label: false };
  let s = squash(String(raw))
    .replace(/\s*\((?:[^()]|\([^()]*\))*(?:_|\.(?:pdf|docx?|pptx?))(?:[^()]|\([^()]*\))*\)\s*/giu, ' ') // "(Business design methodology_exam_questions (5))"
    .replace(/\.(?:pdf|docx?|pptx?|txt)\b/giu, '')
    .replace(/\s*[–—-]?\s*\((?:lit|liet|lt|en|eng|transl|angl)\.?\)\s*.*$/iu, '') // "Scientific – (lit.) mokslinis"
    .replace(/\s*\((?:\s*(?:c\.|b\.|born)?\s*(?:1[5-9]|20)\d{2}\s*[-–—]\s*(?:(?:1[5-9]|20)\d{2})?\s*|(?:19|20)\d{2}[a-z]?)\)/giu, '') // "(1908-1970)", "(2024)"
    .replace(/\s*[-–—:,(]\s*\d{1,3}(?:[.,]\d)?\s?%\s*\)?\s*$/u, '') // a weight: "Control Work — 20%"
    .replace(/\((?:\p{Lu}\.?\s+)(\p{Lu}\p{Ll}{2,})\)/gu, '($1)') // "(A Fayol)" → "(Fayol)"
    .replace(/[»«]/g, '')
    .trim();
  s = dedupeRepeats(s);
  // "Organizational Behaviour – Lecture 3: Motivation Theories" → "Motivation Theories";
  // "Strategic Management – Seminar Notes" → "Strategic Management".
  const course = new RegExp(`^.+?\\s+[-–—]\\s+(?:${LABEL_WORDS})\\s*\\d*\\s*[:.–—-]\\s*(\\S.+)$`, 'iu').exec(s);
  if (course && wordCount(course[1]) >= 2) {
    s = course[1];
    flags.label = true;
  }
  s = s.replace(/\s+[-–—]\s+(?:(?:lecture|seminar|class|course|session)\s+)?(?:notes|slides|handout)$/iu, '');
  // Activity labels: "TASK 1: The worst boss competition", "RETRIEVAL CASE • THE AI EFFICIENCY PARADOX".
  const act = ACTIVITY_LABEL_RE.exec(s);
  if (act && wordCount(s.slice(act[0].length)) >= 2) {
    s = s.slice(act[0].length);
    flags.activity = true;
  }
  // Label prefixes and numbering: "Topic 6 …", "Theory 10 …", "PART 3", "1.2 …", "Q. …", "A. …".
  const before = s;
  s = s
    .replace(new RegExp(`^(?:${LABEL_WORDS})\\s*(?:\\d{1,3}|[IVX]{1,4})\\b\\s*[.:)–—-]?\\s*`, 'iu'), '')
    .replace(/^(?:\d{1,2}(?:\.\d{1,2})*\.?|[IVX]{1,4}[.)]|[A-Z][.)]|Q\d*[.:)]?)\s+/u, '')
    .replace(/^[•▪●◦‣∙·○■□➢➤►▶✓✔*–—-]+\s*/u, '');
  if (s !== before) flags.label = true;
  // "WHAT IS X?" / "What is X" → X; other questions stay questions.
  const not = /^what\s+(.+?)\s+is\s+not\??$/iu.exec(s);
  if (not) return { text: `What ${not[1]} Is Not`, flags }; // "What business design is not?"
  const q = /^(?:what|who)\s+(?:exactly\s+|really\s+)?(?:is|are|was|were)\s+(?:an?\s+|the\s+)?(.+?)\??$/iu.exec(s);
  if (q && wordCount(q[1]) >= 1 && !/\b(?:is|are|do|does|can|should)\b/i.test(q[1])) {
    s = /^the\s/i.test(s.slice(s.toLowerCase().indexOf(q[1].toLowerCase()) - 4)) && wordCount(q[1]) >= 3 ? `The ${q[1]}` : q[1];
    flags.question = 'what';
  } else if (/\?$/.test(s)) flags.question = true;
  // "International business and globalization: essence, concepts, content" → the main title.
  const sub = /^(.{8,}?):\s+(\p{Ll}[\p{Ll}-]*(?:,\s*\p{Ll}[\p{Ll}-]*)+(?:,?\s+and\s+\p{Ll}[\p{Ll}-]*)?)$/u.exec(s);
  const subItems = sub ? sub[2].split(/,\s*|\s+and\s+/) : [];
  const genericItem = (w) => GENERIC_WORDS.has(w) || /^(?:essence|concepts?|content|history|meaning|nature|scope|basics|terms|overview)$/.test(w);
  if (sub && wordCount(sub[1]) >= 2 && subItems.filter(genericItem).length * 2 >= subItems.length) s = sub[1];
  // Two parts joined by a bullet or bar: keep "A: B".
  s = s
    .replace(/\s+[|•]\s+/gu, ': ')
    .replace(/\s*\((?:introduction|overview|summary|lecture|slides|part \d+|continued|cont\.?)\)\s*$/iu, '')
    .replace(/\s*[:;,.–—-]+$/u, '')
    .trim();
  // Quotes around the whole title go; quotes inside stay balanced ("“X” theory").
  if (/^["“]/.test(s) && (s.match(/["“”]/g) ?? []).length % 2 === 1) s = s.replace(/^["“]+/u, '');
  if (/^["“][^"“”]+["”]$/u.test(s)) s = s.slice(1, -1);
  s = s.replace(/^(\p{L})(["”])/u, '“$1$2'); // "Z” theory" → "“Z” theory"
  s = s.trim();
  if (!s || lettersOf(s) < 2) return null;
  return { text: s, flags };
};

const isTimeOrDate = (s) =>
  /\b\d{1,2}:\d{2}\b/.test(s) ||
  /\b\d{1,2}[./]\d{1,2}[./](?:19|20)?\d{2}\b/.test(s) ||
  new RegExp(`^(?:\\d{1,2}\\s+)?(?:${MONTHS})\\b`, 'i').test(s) && wordCount(s) <= 3;

/** Share of the content words of a title that are English (or acronyms / numbers). */
const englishShare = (words) => {
  const content = words.filter((w) => lettersOf(w) >= 2);
  if (!content.length) return 0;
  let ok = 0;
  for (const w of content) {
    const bare = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/['’]s$/u, '');
    if (isCapsWord(bare) && bare.length <= 5) ok += 1;
    else if (/^[a-z-]+$/i.test(bare) && bare.split('-').every((p) => !p || englishRank(p) !== undefined)) ok += 1;
  }
  return ok / content.length;
};

/** A person's name, optionally with an academic title: "Prof. dr. Inga Zemaitiene", "Chris Agyris". */
const looksLikePerson = (s) => {
  if (ACADEMIC_TITLE_RE.test(s) && /\p{Lu}\p{Ll}+\s+\p{Lu}\p{L}+/u.test(s)) return 'titled';
  const words = wordsOf(s);
  if (words.length < 2 || words.length > 4) return false;
  if (!words.every((w) => /^(?:\p{Lu}\p{Ll}+|\p{Lu}\.)(?:[-–]\p{Lu}\p{Ll}+)?$/u.test(w))) return false;
  // Unknown (or name-like) words only: "Pablo Picasso", "Steven Pinker"; not "Digital Marketing".
  const known = words.filter((w) => w.length > 2 && (englishRank(w) ?? Infinity) < 8000 && !/^(?:john|james|steven|chris|mary|david|michael|robert|william|peter|paul|george|richard|thomas|henry|frederick|douglas|abraham|albert|warren|pablo|elton)$/i.test(w));
  return known.length === 0 ? 'name' : false;
};

/**
 * Quality of a cleaned heading as a syllabus title, 0..1.
 * @param {string} text cleaned heading
 * @param {{ flags?: object, english?: boolean }} [opts]
 */
export const headingQuality = (text, { flags = {}, english = true, fileName = false } = {}) => {
  const s = squash(text);
  if (!s || lettersOf(s) < 3) return 0;
  if (/https?:|www\.|\S@\S/.test(s) || isTimeOrDate(s)) return 0;
  if (ANNOUNCE_RE.test(s.replace(/[?:.!]+$/, ''))) return 0.05;
  const person = looksLikePerson(s);
  if (person === 'titled') return 0;
  const words = wordsOf(s);
  const n = words.length;
  // Truncated: ends with a function word, a dash or an open bracket; unbalanced brackets/quotes.
  if (SMALL_END_RE.test(s) || /[–—-]$|[([“"]$|…$|\.\.\.$/.test(s)) return 0.02;
  // Cut after a preposition or a conjunction and an adjective: "Law on Financial",
  // "Employee well-being and organizational" (but "Conservative and Liberal" is a pair).
  {
    const adj = /^\p{L}+(?:al|ic|ical|ive|ous|ary)$/iu;
    const NOUNS = /^(?:capital|rival|potential|professional|material|individual|proposal|approval|manual|journal|executive|objective|initiative|narrative|alternative|representative|incentive|motive|perspective|directive|summary|boundary|secretary|dictionary|literary|missionary|anniversary|logic|topic|public|ethic|critic|clinic|music|panic|republic|mechanic|ic)s?$/i;
    const last = words[n - 1]?.replace(/[^\p{L}]/gu, '') ?? '';
    const prev = (words[n - 2] ?? '').toLowerCase();
    const before = (words[n - 3] ?? '').replace(/[^\p{L}]/gu, '');
    if (n >= 2 && adj.test(last) && !NOUNS.test(last)) {
      if (/^(?:on|of|for|in|to|with)$/.test(prev)) return 0.03;
      if (/^(?:and|or|&)$/.test(prev) && before && !adj.test(before)) return 0.03;
    }
  }
  if (/^(?:not|also|only|then|thus|so|but|and|or|of|to|in|for|with|by|which|that|because|while|although|if|when)\b/i.test(s)) return 0.05;
  if ((s.match(/\(/g)?.length ?? 0) !== (s.match(/\)/g)?.length ?? 0)) return 0.05;
  if (/['’]s$/u.test(s) && n <= 6) return 0.05; // "One is traditional, based on Taylor's"
  if (/^\p{Ll}/u.test(s) && !fileName) return 0.05; // lower-case fragment ("essence, concepts, content")
  if (/\b(\p{L}+)\s+\1\b/iu.test(s)) return 0.02; // "Activity Activity Activity Goals"
  const share = english ? englishShare(words) : 1;
  if (share < 0.5) return 0.03; // other language ("Gerovės dimensijos")
  let q = 1;
  // An unknown lower-case word: a cut or misspelt word ("sociotechn", "Grabvs").
  if (share < 1 && words.some((w, i) => (i > 0 || fileName) && /^\p{Ll}{4,}$/u.test(w) && englishRank(w) === undefined)) q *= fileName ? 0.2 : 0.4;
  if (english && words.some((w) => /\p{Ll}(?:vs|and|of|the)$/u.test(w) && englishRank(w) === undefined)) q *= 0.4;
  // Only adjectives: "Global and Ethical", "Conservative and Liberal" (a table header).
  if (n >= 2 && words.every((w) => /^(?:and|or|&)$/i.test(w) || /^\p{L}+(?:al|ic|ical|ive|ous|ary|ern|ish)$/iu.test(w.replace(/[^\p{L}]/gu, '')))) q *= 0.3;
  if (person === 'name') q *= 0.3;
  if (n === 1) {
    const w = words[0].toLowerCase().replace(/[^\p{L}-]/gu, '');
    if (GENERIC_WORDS.has(w) || isCapsWord(words[0]) && w.length <= 4) return 0.08;
    q *= /(?:ism|ity|tion|sion|ment|ship|ness|ance|ence|ology|ics|ing)$/i.test(w) ? 0.5 : 0.25;
  } else if (n === 2 && words.every((w) => GENERIC_WORDS.has(w.toLowerCase()))) q *= 0.3;
  else if (n >= 13) q *= 0.15;
  else if (n >= 10) q *= 0.35;
  else if (n >= 8) q *= 0.65;
  if (IMPERATIVE_RE.test(s)) q *= 0.25;
  if (ACTIVITY_WORD_RE.test(s)) q *= 0.3; // "TED Inspiration", "Blitz Decision 4"
  if (PROGRAMME_RE.test(s) && n <= 5) q *= 0.3; // "Klaipėda University", "Research Project 1"
  // Two table cells read as one line: "Question to examine Issue", "Mechanism Strategic advantage Examples".
  if (/(?:^|\s)(?!(?:of|and|or|the|to|in|for|with|on|at|by|from|vs|a|an|as)\s)\p{Ll}[\p{Ll}-]+\s+\p{Lu}\p{Ll}+/u.test(s.replace(/^.*?:\s+/, ''))) {
    const m = /(?:^|\s)(?!(?:of|and|or|the|to|in|for|with|on|at|by|from|vs|a|an|as)\s)\p{Ll}[\p{Ll}-]+\s+(\p{Lu}\p{Ll}+)/u.exec(s.replace(/^.*?:\s+/, ''));
    if (m && (englishRank(m[1]) ?? Infinity) < 30_000) q *= 0.3;
  }
  if (flags.question === true) q *= /^(?:why|how)\b/i.test(s) && n <= 7 ? 0.45 : 0.3;
  if (flags.activity) q *= 0.45;
  // Assertion ("Decision rights connect responsibility to action", "Topic is a design decision—not a label").
  if (n >= 4 && !/^what\s/i.test(s) && /\s(?:is|are|was|were|does|did|can|cannot|must|should|will|would|needs|helps|connect|connects|starts|becomes|become|depends|creates|requires|outruns|still)\s/i.test(` ${s} `)) q *= 0.35;
  if (/[.!]\s+\p{Lu}/u.test(s) || (/[,;]\s*\p{Ll}+\s*$/u.test(s) && n >= 6 && !/:/.test(s))) q *= 0.4; // two sentences, a clause
  if (/\s\d{1,3}[?!.]?$/.test(s)) q *= 0.5; // a numbered slide label: "Blitz Decision 4"
  if (/[&+]/.test(s) && !/\b\p{Lu}&\p{Lu}\b/u.test(s)) q *= 0.8;
  if (/\bvs\.?\b|\bversus\b/i.test(s)) q *= 0.85;
  return Math.max(0, Math.min(1, q));
};

// ---------------------------------------------------------------------------
// Casing
// ---------------------------------------------------------------------------

const CAPS_STOP = new Set('THE AND FOR NOT ALL ARE YOU OUR ITS CAN HOW WHY WHO ONE TWO NEW USE OR OF TO IN ON AT BY AN IS IT BE AS WE DO NO SO UP IF MY ME HE US A I'.split(' '));

/** Acronyms used in running text of the materials ("SWOT analysis", "the EUA", "P&G"). */
export const collectAcronyms = (texts) => {
  const out = new Set();
  for (const text of texts) {
    for (const line of String(text).split('\n')) {
      const letters = lettersOf(line);
      const upper = line.match(/\p{Lu}/gu)?.length ?? 0;
      if (letters < 12 || upper / letters > 0.5) continue; // headings in capitals do not count
      for (const m of line.matchAll(/(?<![\p{L}\p{N}])(\p{Lu}[\p{Lu}\d&]{1,7})(?:s)?(?![\p{L}\p{N}])/gu)) {
        const a = m[1];
        if (CAPS_STOP.has(a)) continue;
        // A short acronym, or a word the dictionary does not know as a common word: "TED", "SWOT", "PESTEL".
        if (a.length <= 3 || /\d|&/.test(a) || (englishRank(a) ?? Infinity) > 20_000) out.add(a);
      }
    }
  }
  return out;
};

/** A misspelling with one doubled letter: "Bussiness" → "Business". */
const fixDoubledLetter = (w) => {
  if (w.length < 5 || englishRank(w) !== undefined) return w;
  for (let i = 1; i < w.length; i += 1) {
    if (w[i] !== w[i - 1]) continue;
    const fixed = w.slice(0, i) + w.slice(i + 1);
    if ((englishRank(fixed) ?? Infinity) < 5000) return fixed;
  }
  return w;
};

const ROMAN_RE = /^(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)$/;

/** ALL CAPS words to normal case, keeping acronyms. */
const decapitalise = (s, acronyms) =>
  s.replace(/[\p{Lu}\d][\p{Lu}\d&'’]*/gu, (w) => {
    if (!isCapsWord(w)) return w;
    const bare = w.replace(/['’]S$/u, '');
    if (acronyms.has(bare) || ROMAN_RE.test(bare) || /\d|&/.test(bare)) return w.replace(/['’]S$/u, (x) => x.toLowerCase());
    if (bare.length <= 4 && (englishRank(bare) ?? Infinity) > 20_000) return w; // "EUA", "HRM", "SWOT"
    if (bare.length <= 3 && (englishRank(bare) ?? Infinity) > 3000) return w; // "TED", "CEO"
    return w.toLowerCase();
  });

/**
 * Casing of a title for the course. style 'title': Title Case (English); 'sentence': first letter
 * capital, the rest as written (student notes, other languages). ALL CAPS is always fixed.
 */
export const formatTitle = (text, { style = 'title', acronyms = new Set(), lang = 'en' } = {}) => {
  let s = squash(text);
  if (!s) return s;
  s = decapitalise(s, acronyms);
  if (lang === 'en') s = s.replace(/\p{L}+/gu, fixDoubledLetter);
  s = s.replace(/(\p{L}{2})\s+&\s+(\p{L}{2})/gu, '$1 and $2').replace(/(\p{L}{2})&\s+/gu, '$1 and ');
  if (style === 'title' && lang === 'en') {
    s = titleCase(s, 'en');
    // "Decision-making" → "Decision-Making", "(behavioral)" → "(Behavioral)".
    s = s.replace(/(\p{Lu}\p{Ll}*-)(\p{Ll})(?=\p{Ll}{2})/gu, (_, a, c) => a + c.toUpperCase()).replace(/\((\p{Ll})/gu, (_, c) => `(${c.toUpperCase()}`);
    s = s.replace(/\bEt Al\b/g, 'et al');
    // After a colon a new title starts: "The Algorithm: Stop Optimizing …".
    s = s.replace(/([:–—]\s+)(\p{Ll})/gu, (_, p, c) => p + c.toUpperCase());
    s = s.replace(/(\s)(A|An|The|And|Or|Of|In|On|To|For|With|At|By|From|As|Vs)(?=\s)/gu, (m, sp, w, offset) => (/[:–—]\s*$/.test(s.slice(0, offset)) ? m : sp + w.toLowerCase()));
  }
  return s.charAt(0).toLocaleUpperCase() + s.slice(1);
};

// ---------------------------------------------------------------------------
// Choice per topic
// ---------------------------------------------------------------------------

const stemsOf = (s, lang) => tokenize(s).filter((t) => t.length > 2).map((t) => stem(t, lang));

/** Two concepts written side by side as a table header ("Capitalism Socialism") → "Capitalism and Socialism". */
const pairUp = (text, topicText) => {
  const words = wordsOf(text);
  // "Global leadership Ethical leadership" → "Global and Ethical Leadership".
  if (words.length === 4 && words[1].toLowerCase() === words[3].toLowerCase() && /^\p{Lu}/u.test(words[2])) return joinSiblings([`${words[0]} ${words[1]}`, `${words[2]} ${words[3]}`]);
  if (words.length !== 2 || !words.every((w) => /^\p{Lu}\p{Ll}{3,}$/u.test(w))) return text;
  if (words.some((w) => /(?:al|ic|ive|ous|ary|ern)$/i.test(w))) return text; // "Global Mickey" is a name
  const [a, b] = words.map((w) => w.toLowerCase());
  const lower = topicText.toLowerCase();
  if (lower.includes(`${a} ${b}`)) return text; // a real phrase: "Digital Marketing"
  const count = (w) => (lower.match(new RegExp(`\\b${w}`, 'g')) ?? []).length;
  return count(a) >= 2 && count(b) >= 2 ? `${words[0]} and ${words[1]}` : text;
};

const COUNTABLE_HEADS = /^(?:theory|model|approach|factor|type|style|school|function|principle|stage|step|level|dimension|element|component|strategy|method|tool|role|form|need|test|perspective|view|condition|base|source|force|pillar|value|right)$/i;
const plural = (w) => (/y$/i.test(w) && !/[aeiou]y$/i.test(w) ? `${w.slice(0, -1)}ies` : /(?:s|x|ch|sh)$/i.test(w) ? `${w}es` : `${w}s`);

/** "A", "B", "C" → "A, B and C"; a shared head word is written once ("X theory", "Y theory" → "X and Y Theories"). */
export const joinSiblings = (items) => {
  const list = items.map((t) => squash(t));
  const heads = list.map((t) => t.split(' ').at(-1).toLowerCase());
  const sameHead = list.length >= 2 && heads.every((h) => h === heads[0]) && list.every((t) => t.split(' ').length >= 2);
  const mods = sameHead ? list.map((t) => t.split(' ').slice(0, -1).join(' ')) : list;
  const joined = mods.length === 2 ? `${mods[0]} and ${mods[1]}` : `${mods.slice(0, -1).join(', ')} and ${mods.at(-1)}`;
  if (!sameHead) return joined;
  const head = list[0].split(' ').at(-1);
  return `${joined} ${COUNTABLE_HEADS.test(head) ? plural(head) : head}`;
};

/** Title from the topic's strongest key phrases: "Political Risk and Country Risk". */
const phraseTitle = (topic) => {
  const pool = (topic.phrases ?? [])
    .filter((p) => p.entry.termy && p.entry.display.length <= 45 && !/['’]s$/.test(p.entry.display) && lettersOf(p.entry.display) >= 4)
    .filter((p) => !GENERIC_WORDS.has(p.entry.display.toLowerCase()) && headingQuality(capitalise(p.entry.display)) >= 0.4)
    .map((p) => ({ p, s: p.score * (p.entry.words >= 2 ? 1.4 : 1) * (p.entry.acronymOf ? 1.2 : 1) * (p.entry.headingTopics?.has(topic.index) ? 1.3 : 1) }))
    .sort((a, b) => b.s - a.s);
  if (!pool.length) return null;
  const first = pool[0];
  const firstStems = new Set(first.p.entry.key.split(' '));
  // A second phrase only when both are short and nearly as strong ("Capitalism and Socialism").
  const second = first.p.entry.words <= 2 ? pool.find((x) => x !== first && x.s >= first.s * 0.75 && x.p.entry.words <= 2 && !x.p.entry.key.split(' ').some((k) => firstStems.has(k))) : null;
  const show = (x) => (/^\p{Ll}/u.test(x.p.entry.display) || isCapsWord(x.p.entry.display) && x.p.entry.display.length > 5 ? x.p.entry.display.toLowerCase() : x.p.entry.display);
  return second ? `${show(first)} and ${show(second)}` : show(first);
};

/**
 * Chooses the final title of every topic (see the module comment). Mutates topic.title.
 * @param {Array<object>} topics analysed topics (parts, records, phrases)
 * @param {{ parsed: Array<object>, materials: Array<object>, lang: string, style: string, acronyms: Set<string> }} ctx
 */
export const chooseTopicTitles = (topics, { parsed, materials, lang, style, acronyms }) => {
  const english = lang === 'en';
  const fmt = (s) => formatTitle(s, { style, acronyms, lang });
  // Words of every material, and how they are spread over the topics.
  const materialWords = new Map();
  const firstTopicOf = new Map();
  topics.forEach((t, ti) => {
    for (const r of t.records) {
      materialWords.set(r.material, (materialWords.get(r.material) || 0) + r.words);
      if (!firstTopicOf.has(r.material)) firstTopicOf.set(r.material, t.index ?? ti);
    }
  });

  const prefix = commonNamePrefix(materials.map((m) => m?.originalName));
  const firstWithDocTitle = new Map();
  parsed.forEach((p, i) => {
    const k = p?.docTitle?.toLowerCase();
    if (k && !firstWithDocTitle.has(k)) firstWithDocTitle.set(k, i);
  });
  const materialTitle = (mi) => {
    const p = parsed[mi];
    const options = [];
    const doc = cleanHeading(p?.docTitle);
    if (doc) {
      let q = headingQuality(capitalise(doc.text), { flags: doc.flags, english });
      if (PROGRAMME_RE.test(doc.text)) q *= 0.3; // "The Advanced Leadership Studies for Master's Degree"
      if (firstWithDocTitle.get(p.docTitle.toLowerCase()) !== mi) q *= 0.4; // the course name repeated on a later file
      options.push({ text: doc.text, q });
    }
    const name = cleanMaterialName(materials[mi]?.originalName, { prefix });
    if (name) {
      let q = headingQuality(name, { english, fileName: true }) * 0.97;
      if (PROGRAMME_RE.test(name)) q *= 0.3;
      if (ANNOUNCE_RE.test(name)) q = 0.45; // a question bank: "Questions for Test Preparation"
      options.push({ text: capitalise(name), q });
    }
    return options.sort((a, b) => b.q - a.q)[0] ?? null;
  };

  const chosen = topics.map((topic) => {
    const total = Math.max(1, topic.records.reduce((n, r) => n + r.words, 0));
    const text = topic.records.map((r) => r.text).join(' ');
    const counts = new Map();
    for (const st of stemsOf(text, lang)) counts.set(st, (counts.get(st) || 0) + 1);
    const top = new Set((topic.phrases ?? []).slice(0, 15).flatMap((p) => p.entry.key.split(' ')));
    // Words of the file name ("sociotechn_wellbeing") hint at what the topic is about.
    const hints = tokenize(materials[topic.materialIndex]?.originalName?.replace(/\.[a-z0-9]+$/i, '') ?? '').filter((w) => w.length >= 4 && !/^\d+$/.test(w));
    const salience = (title) => {
      const st = stemsOf(title, lang);
      if (!st.length) return 0;
      const base = st.filter((x) => top.has(x) || (counts.get(x) || 0) >= 2).length / st.length;
      const hinted = tokenize(title).some((w) => w.length >= 4 && hints.some((h) => (w.startsWith(h) || h.startsWith(w)) && Math.min(w.length, h.length) >= 4));
      return Math.min(1.6, base + (hinted ? 0.6 : 0));
    };
    const candidates = [];
    const add = (raw, cov, source, prior = 1, order = 0) => {
      const c = cleanHeading(raw);
      if (!c) return;
      const textOut = pairUp(c.text, text);
      const q = headingQuality(textOut, { flags: c.flags, english });
      const score = q * (0.2 + 0.8 * Math.min(1, cov)) * (0.7 + 0.3 * salience(textOut)) * prior;
      candidates.push({ text: textOut, q, cov, source, score, order });
    };

    // Section headings inside the topic, weighted by the share of the topic they cover.
    const partWords = topic.parts.map((p, pi) => topic.records.filter((r) => r.part === pi).reduce((n, r) => n + r.words, 0));
    let current = null;
    const coverage = new Map();
    const rawOf = new Map();
    topic.parts.forEach((p, pi) => {
      if (p.kind === 'summary') return;
      if (p.rawTitle ?? p.title) current = p.rawTitle ?? p.title;
      // Headings that clean to the same text ("HIERARCHYHIERARCHY", "HIERARCHY") count together.
      const key = current ? (cleanHeading(current)?.text.toLowerCase() ?? '') : '';
      if (key && !rawOf.has(key)) rawOf.set(key, current);
      coverage.set(key, (coverage.get(key) || 0) + partWords[pi]);
    });
    let order = 0;
    for (const [key, words] of coverage) {
      if (!key) continue;
      add(rawOf.get(key), words / total, 'section', order === 0 ? 1.08 : 1, order); // the first heading opens the topic
      order += 1;
    }
    if (topic.title && !topic.merged) add(topic.title, 1, 'own', 1.05);
    // Merged siblings under one heading take that heading ("Content Theories").
    if (topic.parentTitle) add(topic.parentTitle, topic.merged ? 1 : 0.75, 'parent', topic.merged ? 1.06 : 0.95);

    // The material's title, when the topic is (most of) one material or its beginning.
    const byMaterial = new Map();
    for (const r of topic.records) byMaterial.set(r.material, (byMaterial.get(r.material) || 0) + r.words);
    const [mainMaterial, mainWords] = [...byMaterial.entries()].sort((a, b) => b[1] - a[1])[0] ?? [topic.materialIndex, 0];
    const share = mainWords / total;
    const materialCov = mainWords / Math.max(1, materialWords.get(mainMaterial) || 1);
    const mt = materialTitle(mainMaterial);
    if (mt) {
      const opensMaterial = firstTopicOf.get(mainMaterial) === topic.index;
      const introText = /^\p{Lu}\p{Ll}+ing\b|^introduction\b/iu.test(mt.text) ? mt.text : `Introduction to ${mt.text.replace(/^(?:The|A|An)\s+/u, (m) => m.toLowerCase())}`;
      if (materialCov >= 0.75 && share >= 0.6) candidates.push({ text: mt.text, q: mt.q, cov: 1, source: 'material', score: mt.q * 1.02 * (0.7 + 0.3 * salience(mt.text)) });
      else if (topic.generic === 'introduction' && mt.q >= 0.5) candidates.push({ text: introText, q: mt.q * 0.9, cov: 1, source: 'intro', score: mt.q * 0.85 });
      else {
        if (materialCov >= 0.45 && share >= 0.8) candidates.push({ text: mt.text, q: mt.q, cov: materialCov, source: 'material', score: mt.q * (0.2 + 0.8 * materialCov) * 0.9 });
        if (opensMaterial && mt.q >= 0.5) candidates.push({ text: introText, q: mt.q * 0.9, cov: 1, source: 'intro', score: mt.q * 0.5 });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    let best = candidates[0];
    const phrases = phraseTitle(topic);
    if (phrases) {
      const q = Math.min(0.55, headingQuality(phrases, { english }));
      const score = q * 0.5;
      if (!best || best.score < score) best = { text: phrases, q, cov: 1, source: 'phrases', score };
    }
    // Nothing good in the topic itself: the lecture's own title ("Employee Wellbeing Management").
    if (mt && mt.q >= 0.6 && (!best || (best.q <= 0.35 && best.score < 0.2))) {
      const core = mt.text.replace(/^introduction to\s+/i, '');
      best = { text: capitalise(core), q: mt.q * 0.8, cov: materialCov, source: 'material-fallback', score: 0.2 };
    }
    // Short sibling headings that together make the topic: "Organizing, Leading and Controlling",
    // "“X”, “Y” and “Z” Theories", "Capitalism and Socialism".
    const siblings = candidates
      .filter((c) => c.source === 'section' && c.cov >= 0.05 && c.q >= 0.2 && wordsOf(c.text).length <= 3 && !/[:&]|\band\b/i.test(c.text) && !looksLikePerson(c.text))
      .sort((a, b) => a.order - b.order);
    const unique = [];
    for (const c of siblings) if (!unique.some((u) => u.text.toLowerCase() === c.text.toLowerCase())) unique.push(c);
    const listCov = unique.reduce((n, c) => n + c.cov, 0);
    const head = (c) => wordsOf(c.text).at(-1).toLowerCase();
    const alike = unique.every((c) => wordsOf(c.text).length === 1) || unique.every((c) => wordsOf(c.text).length >= 2 && head(c) === head(unique[0]));
    if (alike && unique.length >= 2 && unique.length <= 4 && listCov >= 0.5 && (!best || best.score < 0.55 || (unique.includes(best) && best.cov < 0.6))) {
      best = { text: joinSiblings(unique.map((c) => c.text)), q: 0.8, cov: listCov, source: 'siblings', score: 0.6 };
    }
    topic.titleCandidates = candidates.slice(0, 5);
    topic.titleSource = best?.source ?? null;
    return best?.text ?? phrases ?? null;
  });

  // "X" next to "Introduction to X" from the same lecture: take the topic's own best heading.
  const introCores = new Set(chosen.filter((t, i) => t && topics[i].titleSource === 'intro').map((t) => t.replace(/^introduction to\s+/i, '').toLowerCase()));
  topics.forEach((topic, i) => {
    if (!chosen[i] || !/^material/.test(topic.titleSource ?? '') || !introCores.has(chosen[i].toLowerCase())) return;
    const alt = (topic.titleCandidates ?? []).find((c) => (c.source === 'section' || c.source === 'own') && c.q >= 0.5);
    if (alt) chosen[i] = alt.text;
  });

  // Unique titles within the course.
  const seen = new Map();
  topics.forEach((topic, i) => {
    let title = chosen[i] ?? cleanMaterialName(materials[topic.materialIndex]?.originalName) ?? 'Topic';
    if (topic.partNo) title = `${title} (${topic.partNo})`;
    title = fmt(title).replace(/[:.,;]+$/, '');
    let key = title.toLowerCase();
    if (seen.has(key)) {
      const used = new Set(stemsOf(title, lang));
      const extra = (topic.phrases ?? []).find((p) => p.entry.termy && p.entry.display.length <= 40 && !p.entry.key.split(' ').some((k) => used.has(k)));
      title = extra ? `${title}: ${fmt(extra.entry.display)}` : `${title} (${seen.get(key) + 1})`;
      key = title.toLowerCase();
    }
    seen.set(key, (seen.get(key) || 0) + 1);
    topic.title = title.length > 120 ? `${title.slice(0, 119)}…` : title;
  });
};

/** Display form of a section heading (used as a sub-heading in the notes), or null when it is noise. */
export const displayHeading = (raw, { style = 'title', acronyms = new Set(), lang = 'en' } = {}) => {
  const c = cleanHeading(raw);
  if (!c) return null;
  const q = headingQuality(c.text, { flags: c.flags, english: lang === 'en' });
  if (q < 0.04) return null;
  return formatTitle(c.text, { style, acronyms, lang });
};
