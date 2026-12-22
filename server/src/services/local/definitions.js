/**
 * Finds definitional sentences ("X is a …", "X refers to …", "X means …", "X is defined as …",
 * "X (Y) is …", "… is called X", "X: …", "X – …", "X stands for …") and turns them into
 * glossary entries { term, definition, strength }.
 */
import { EN_PHRASE_BREAKERS, GENERIC_TERMS } from './stopwords.js';
import { capitalize, clipWords, isStopword, squash, wordCount } from './text.js';

const PRONOUN_START =
  /^(?:this|that|these|those|it|they|he|she|we|you|there|here|such|another|one|each|every|both|all|some|many|most|several|other|others|which|who|what|when|where|why|how|if|because|although|however|therefore|thus|also|in|on|at|for|by|with|from|as|so|but|and|or|then|first|second|third|finally|remember|note|according|while|unlike|like|after|before)\b/i;

const ADJ_START =
  /^(?:surprising|interesting|important|main|key|major|common|simple|useful|typical|first|second|third|final|central|basic|general|recent|good|best|big|biggest|great|greatest|most|main|primary|obvious|clear|real|true|whole|only|same|other|further|following|previous|next|last|usual|best-known|well-known|famous)\b/i;

const GENERIC_HEADS = new Set(
  'theory model framework approach concept idea process method view study author company firm organisation organization result way thing term research article paper lecture case example first second'.split(' '),
);

const COLON_BLACKLIST = new Set(
  'goal goals aim aims benefit benefits limitation limitations advantage advantages disadvantage disadvantages exam tip tips note notes remember important example examples risk risks source sources question questions answer answers definition summary conclusion task tasks step steps stage stages key point points pros cons strengths weaknesses criticism criticisms problem problems solution solutions date time situation goal outcome outcomes literature measures measure insight insights takeaway takeaways definition definitions topic theme challenger leader leaders manager managers employee employees company organisation organization result results context background effect effects cause causes reason reasons action actions activity purpose objective objectives focus role roles idea ideas fact facts finding findings evidence method methods process change scenario case cases team teams group discussion warning rule rules practice challenge challenges option options impact impacts characteristics features benefits'.split(' '),
);
const IMPERATIVE_RE = /^(?:assign|estimate|compare|discuss|generate|define|identify|choose|select|write|read|find|use|build|create|set|take|make|think|look|list|describe|explain|evaluate|analy[sz]e|consider|improve|launch|inform|focus|ask|give|check|review|collect|prepare|present|show|apply|develop|ensure|provide|avoid|keep|start|stop|try|add|remove|delete|simplify|automate|accelerate|question|introduce|position|recogni[sz]e|understand|learn|exploring|users|people|students|employees|managers|leaders)\s+(?!(?:life|diagram|analysis|theory|model|value|line)\b)/i;
/** Labels of slides and exercises ("Key insight:", "Expected learning:", "Fifth rule:"), not terms. */
const LABEL_RE =
  /^(?:(?:key|core|main|central|final|practical|critical)\s+(?:insights?|ideas?|messages?|questions?|points?|takeaways?|lessons?|findings?|conclusions?|principles?|components?|features?|elements?|characteristics?|concepts?)|leadership (?:principle|implications?|question)|expected (?:learning|outcomes?|results?)|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|next)\s+\p{L}+|(?:what|why|how|who|when|where|which)\b.*|.*['’]s (?:job|task|role|goal|question)|(?:possible|suggested|recommended|further|additional|used|main) \p{L}+|(?:for|in|at|on|from|by|to|with|as)\b.*|(?:example|case|task|step|stage|phase|level|day|week|part|type|group|team|slide|topic|figure|table|question)\s+(?:\d+|[a-z]|one|two|three|four|five))$/iu;

const APPOSITIVE_RE =
  /^((?:the|a|an)?\s*[^,]{2,70}?),\s+(?:(?:first\s+)?(?:developed|introduced|proposed|created|invented|popularised|popularized|described|defined|coined|formulated)\s+by|also\s+(?:called|known\s+as)|sometimes\s+(?:called|known\s+as)|often\s+(?:called|known\s+as))\b[^,]{0,90},\s+/i;

/** Verbs that introduce a definition, with strength (higher = more definitional). */
const EN_VERBS = [
  ['is defined as', 3.2], ['are defined as', 3.2], ['can be defined as', 3.2], ['may be defined as', 3.2],
  ['is described as', 2.6], ['can be described as', 2.6], ['refers to', 3], ['refer to', 3], ['means', 3], ['mean', 3],
  ['stands for', 3], ['denotes', 2.8], ['is known as', 2.4], ['represents', 2], ['represent', 2],
  ['exists when', 2.6], ['occurs when', 2.6], ['happens when', 2.4], ['consists of', 2.2], ['consist of', 2.2],
  ['comprises', 2], ['describes', 2], ['describe', 2], ['is', 0], ['are', 0], ['was', 0], ['were', 0],
  ['states that', 1.6], ['argues that', 1.4], ['holds that', 1.4], ['suggests that', 1.4], ['proposes that', 1.4],
  ['claims that', 1.3], ['assumes that', 1.3], ['explains', 1.6], ['explain', 1.6], ['distinguishes between', 1.6],
  ['distinguishes', 1.5], ['focuses on', 1.4], ['analyses', 1.4], ['analyzes', 1.4], ['measures', 1.3],
];
const VERB_RE = new RegExp(`\\s(${EN_VERBS.map(([v]) => v.replace(/ /g, '\\s+')).join('|')})\\s+`, 'i');
const VERB_STRENGTH = new Map(EN_VERBS.map(([v, s]) => [v, s]));

/** Predicate starts that make "X is …" a description rather than a definition. */
const BAD_PREDICATE =
  /^(?:not|also|often|usually|always|sometimes|still|therefore|thus|then|now|very|more|less|most|least|much|so|too|quite|rather|important|essential|crucial|key|vital|central|likely|unlikely|possible|impossible|difficult|easy|hard|clear|true|false|able|unable|based|used|seen|made|given|done|found|shown|needed|required|expected|available|necessary|useful|popular|similar|different|related|due|about|like|one of the most|one of the best|one of the main|the same|the case|the starting point|the opposite|the result|the reason|the answer|the problem|there|here|this|that|these|those|it|its|their|his|her|our|my|your|being|becoming|going|increasing|decreasing|growing|changing|rising|falling|getting|taking|trying|working|looking|doing|having|in|on|at|by|for|with|from|to|as|when|where|because|if|what|how|why|whether|both|either|neither|all|each|every)\b/i;
const EXAMPLE_PREDICATE = /^(?:a|an|the)\s+(?:(?:very|really|particularly|especially)\s+)?(?:useful|good|typical|classic|famous|well-known|interesting|clear|simple|common|popular|frequent|recent|perfect|great|nice)?\s*(?:example|case|illustration|exam question|question|topic)\b/i;

const VAGUE_PREDICATE =
  /^(?:a|an|the)\s+(?:related|similar|different|new|another|other|second|third|first|useful|important|simple|broad|general)\s+(?:idea|concept|term|notion|approach|way|tool|issue|point)\b/i;

const LANG_PATTERNS = {
  lt: [/^(.{2,60}?)\s+[–—-]\s+tai\s+(.+)$/i, /^(.{2,60}?)\s+yra\s+(.+)$/i, /^(.{2,60}?)\s+(?:reiškia|apibrėžiamas(?:a)? kaip|vadinamas(?:a)?)\s+(.+)$/i],
  ru: [/^(.{2,60}?)\s+[–—-]\s+это\s+(.+)$/i, /^(.{2,60}?)\s+(?:является|означает|называется|представляет собой|определяется как)\s+(.+)$/i],
  uk: [/^(.{2,60}?)\s+[–—-]\s+це\s+(.+)$/i, /^(.{2,60}?)\s+(?:є|означає|називається|визначається як)\s+(.+)$/i],
  de: [/^(?:Der|Die|Das)?\s*(.{2,60}?)\s+(?:ist|sind)\s+((?:ein|eine|der|die|das)\b.+)$/i, /^(?:Der|Die|Das)?\s*(.{2,60}?)\s+(?:bezeichnet|bedeutet|beschreibt)\s+(.+)$/i, /^Unter\s+(.{2,60}?)\s+versteht man\s+(.+)$/i],
  fr: [/^(?:Le|La|Les|L')?\s*(.{2,60}?)\s+(?:est|sont)\s+((?:un|une|le|la|les|l')\b.+)$/i, /^(?:Le|La|Les|L')?\s*(.{2,60}?)\s+(?:désigne|signifie|se définit comme|est défini(?:e)? comme)\s+(.+)$/i],
  es: [/^(?:El|La|Los|Las)?\s*(.{2,60}?)\s+(?:es|son)\s+((?:un|una|el|la|los|las)\b.+)$/i, /^(?:El|La|Los|Las)?\s*(.{2,60}?)\s+(?:significa|se define como|se refiere a|consiste en)\s+(.+)$/i],
  pl: [/^(.{2,60}?)\s+[–—-]\s+to\s+(.+)$/i, /^(.{2,60}?)\s+(?:to|jest|oznacza|definiuje się jako)\s+(.+)$/i],
  tr: [/^(.{2,60}?),\s+(.+?)\s+(?:olarak tanımlanır|anlamına gelir|denir)\.$/i, /^(.{2,60}?)\s+(?:ise)\s+(.+)$/i],
  az: [/^(.{2,60}?)\s+[–—-]\s+(.+?)\s+(?:deməkdir|adlanır|başa düşülür)\.$/i, /^(.{2,60}?)\s+(.+?)\s+(?:kimi müəyyən edilir|deməkdir)\.$/i],
};

/** Cleans a candidate term: strips articles and brackets; returns { term, acronym } or null. */
const cleanTerm = (raw, lang) => {
  let term = squash(raw).replace(/^["'“‘]|["'”’]$/g, '');
  let acronym = null;
  const paren = term.match(/^(.+?)\s*\(([^)]{1,60})\)$/);
  if (paren) {
    term = paren[1].trim();
    if (/^\p{Lu}[\p{Lu}\d]{1,7}s?$/u.test(paren[2].trim())) acronym = paren[2].trim();
  }
  term = term.replace(/^(?:the|a|an)\s+/i, '');
  if (!term || term.length < 2 || term.length > 70) return null;
  const words = term.split(/\s+/);
  if (words.length > 6) return null;
  if (PRONOUN_START.test(term)) return null;
  if (/^(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\b/i.test(term)) return null; // "the four dimensions of …" introduces a list
  if (ADJ_START.test(term)) return null; // "surprising finding of …", "main reason for …"
  if (/[.!?;:,"“”()[\]/\\]|https?|www/i.test(term)) return null;
  if (LABEL_RE.test(term) || /(?:^|\s)\d+(?:\s|$)|[-–—]$|^(?:conclus|conlus|question)/i.test(term)) return null;
  if (lang === 'en' && IMPERATIVE_RE.test(term)) return null; // "Estimate costs: …" is a step, not a term
  // "Feasibility remains essential", "Users lack training": a statement.
  if (lang === 'en' && words.length >= 3 && words.slice(1).some((w) => /^(?:remains?|lacks?|complements?|includes?|requires?|makes?|helps?|needs?|leads?|becomes?|allows?|provides?|doesn['’]?t|don['’]?t|can|cannot|should|must|will|is|are|has|have|usually|versus|vs)$/i.test(w) && !/^(?:versus|vs)$/i.test(w))) return null;
  if (/^\p{L}+(?:ing|ed)$/iu.test(term) && lang === 'en' && !/^(?:sensing|seizing|marketing|branding|coaching|mentoring|empowering|outsourcing|offshoring|franchising|licensing|exporting|importing|dumping|hedging|benchmarking|planning|controlling|organi[sz]ing|leading|commanding|coordinating|forecasting|budgeting|staffing|training|nudging|anchoring|framing|networking|storming|norming|performing|forming|adjourning|crafting|prototyping|testing|empathi[sz]ing|ideating|learning|listening|positioning|targeting|pricing|financing|accounting|banking|factoring|leasing|bonding|bridging|multitasking|presenting|presenteeism)$/i.test(term)) return null;
  // Inner words: only small connectors may be stopwords; ends must be content words.
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i].toLowerCase().replace(/[’']s$/, '');
    if (isStopword(w, lang)) {
      if (i === 0 || i === words.length - 1) return null;
      if (!['of', 'and', 'for', 'to', 'in', 'on', '&'].includes(w)) return null;
    }
  }
  if (/\s(?:and|&)\s/.test(term) && words.length <= 4 && words.filter((w) => /^\p{Lu}/u.test(w)).length >= 2) return null; // "Maslow and Herzberg"
  if (/^\p{Ll}/u.test(term) && lang === 'en' && words.length === 1 && GENERIC_TERMS.has(term)) return null;
  const head = words.at(-1).toLowerCase().replace(/s$/, '');
  if (words.length === 1 && GENERIC_HEADS.has(head)) return null;
  if (words.length === 1 && GENERIC_TERMS.has(term.toLowerCase())) return null;
  return { term, acronym };
};

/** Turns a predicate into a stand-alone definition ("the belief that …" → "The belief that …"). */
const predicateDefinition = (verb, predicate) => {
  let p = squash(predicate);
  if (/^(?:stands for|consists? of|comprises|describes?|represents?|denotes)$/i.test(verb)) return capitalize(p);
  if (/^(?:exists|occurs|happens) when$/i.test(verb)) return capitalize(`${verb.split(' ')[1]} ${p}`.replace(/^when/i, 'When'));
  p = p.replace(/^(?:that)\s+/i, '');
  return capitalize(p);
};

/**
 * Finds a definition in one sentence.
 * @returns {{ term, acronym, definition, sentence, strength, kind }|null}
 */
export const matchDefinition = (sentence, lang = 'en', { isBullet = false } = {}) => {
  const text = squash(sentence);
  if (!text || wordCount(text) < 3) return null;

  // "Term: definition" / "Term – definition" (bullets and short lines, any language).
  const colon = text.match(/^([^:–—=]{2,60}?)\s*(?::|\s[–—=-]\s)\s*(.{8,})$/u);
  if (colon) {
    const rawTerm = colon[1].trim();
    const words = rawTerm.split(/\s+/);
    const blacklisted = LABEL_RE.test(rawTerm) || (words.length === 1 ? COLON_BLACKLIST.has(rawTerm.toLowerCase()) : words.length === 2 && COLON_BLACKLIST.has(words[1].toLowerCase()) && COLON_BLACKLIST.has(words[0].toLowerCase()));
    const verbish = lang === 'en' && (EN_PHRASE_BREAKERS.has(words[0].toLowerCase()) || (words.length === 1 && /(?:ive|ous|ful|able|ible|al|ic)$/i.test(rawTerm)));
    if (!blacklisted && !verbish && words.length <= 5 && /^\p{Lu}/u.test(rawTerm) && !/[.!?]/.test(rawTerm) && wordCount(colon[2]) >= 3) {
      const cleaned = cleanTerm(rawTerm, lang) ?? (words.length === 1 && isBullet ? { term: rawTerm, acronym: null } : null);
      if (cleaned) {
        return { ...cleaned, definition: capitalize(colon[2].trim()), sentence: text, strength: isBullet ? 2.4 : 2, kind: 'colon' };
      }
    }
  }

  if (lang !== 'en' && LANG_PATTERNS[lang]) {
    for (const re of LANG_PATTERNS[lang]) {
      const m = text.match(re);
      if (!m) continue;
      const cleaned = cleanTerm(m[1], lang);
      if (!cleaned || wordCount(m[2]) < 3) continue;
      return { ...cleaned, definition: text, sentence: text, strength: 2.2, kind: 'pattern' };
    }
    return null;
  }
  if (lang !== 'en') return null;

  // "… is called X" / "… is known as X" (term at the end).
  const reversed = text.match(/^(.+?)\s+(?:is|are)\s+(?:(?:sometimes|often|usually|also)\s+)?(?:called|known as|referred to as|termed)\s+(?:a|an|the)?\s*([^,.;:]{2,50}?)(?::\s*(.+?))?[.!]$/i);
  if (reversed) {
    const cleaned = cleanTerm(reversed[2], lang);
    if (cleaned) {
      const subject = reversed[1];
      const after = reversed[3];
      if (after && wordCount(after) >= 4) {
        return { ...cleaned, definition: `${capitalize(after).replace(/[.!]$/, '')}.`, sentence: text, strength: 2.6, kind: 'reversed' };
      }
      if (/,\s*(?:who|which|that|whom)$/i.test(subject)) {
        // "… in favour of the exporter, who is called the beneficiary": the subject is a clause,
        // so the whole sentence is the explanation.
        return { ...cleaned, definition: text, sentence: text, strength: 1.8, kind: 'reversed-clause' };
      }
      if (!PRONOUN_START.test(subject) && wordCount(subject) >= 4) {
        return { ...cleaned, definition: `${capitalize(subject)}.`, sentence: text, strength: 2.2, kind: 'reversed' };
      }
      return { ...cleaned, definition: null, sentence: text, strength: 1.5, kind: 'reversed-pronoun' };
    }
  }

  const prepared = text.replace(APPOSITIVE_RE, '$1 ');
  const vm = VERB_RE.exec(prepared);
  if (!vm) return null;
  const subject = prepared.slice(0, vm.index);
  const verb = vm[1].toLowerCase().replace(/\s+/g, ' ');
  const predicate = prepared.slice(vm.index + vm[0].length).replace(/[.!]$/, '');
  if (wordCount(subject) > 8 || wordCount(predicate) < 3) return null;
  const cleaned = cleanTerm(subject, lang);
  if (!cleaned) return null;

  let strength = VERB_STRENGTH.get(verb) ?? 0;
  // "Barney distinguishes …", "Teece argues …": a person, not a concept.
  if (strength < 2 && strength > 0 && /^\p{Lu}\p{Ll}+$/u.test(cleaned.term) && !cleaned.acronym) return null;
  let definition;
  if (['is', 'are', 'was', 'were'].includes(verb)) {
    if (BAD_PREDICATE.test(predicate) || EXAMPLE_PREDICATE.test(predicate)) return null;
    if (/^\p{Ll}+ed\b/u.test(predicate) && !/^(?:called|termed|named|defined)\b/i.test(predicate)) return null; // passive
    if (/^(?:a|an|the)\s/i.test(predicate)) strength = 3;
    else if (/^\p{Ll}+ing\b/u.test(predicate)) strength = 2.2; // "is doing an activity because …"
    else if (/^\p{Ll}+s\b/u.test(predicate) && verb === 'are') strength = 2.2; // "are aspects of …"
    else return null; // "X is intuitive and popular …" describes rather than defines
    if (verb === 'was' || verb === 'were') strength -= 0.8;
    if (VAGUE_PREDICATE.test(predicate)) strength -= 1;
    definition = predicateDefinition(verb, predicate);
  } else if (strength >= 2) {
    definition = predicateDefinition(verb, predicate);
    if (/^(?:means?|refers? to)$/.test(verb)) definition = capitalize(predicate.replace(/^that\s+/i, ''));
  } else {
    definition = text; // weak verbs: the whole sentence reads better
  }
  // Very long definitions are cut at a clause boundary.
  if (definition && definition.length > 300) {
    const cut = definition.slice(0, 300).match(/^(.{80,}?[;,])\s[^;,]*$/);
    definition = cut ? `${cut[1].replace(/[;,]$/, '')}.` : clipWords(definition, 300);
  }
  if (definition && !/[.!?…]$/.test(definition)) definition += '.';
  return { ...cleaned, definition, sentence: text, strength, kind: 'verb', verb, predicateWords: wordCount(predicate) };
};
