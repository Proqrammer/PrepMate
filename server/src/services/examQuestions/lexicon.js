/**
 * Words that belong to the wording of an exam question and not to its subject matter, per language,
 * and the few pairs of everyday synonyms lecturers and slides use for the same aspect.
 */
import { contentStems, isStopword, tokenize } from '../local/text.js';

const words = (s) => s.trim().split(/\s+/);

/** Instructions and question words: they say nothing about the topic. */
const TASK = {
  en: words(`define definition definitions describe description explain explanation explanations discuss discussion analyse analyze analysis
    compare comparison contrast identify outline illustrate illustrated provide evaluate evaluation assess examine summarise summarize
    distinguish distinguishes distinguishing distinction list name state give justify critically briefly brief main key role concept
    concepts notion least two three four five several major example examples instance way ways importance important typical what how why
    when which who meant mean means difference differ differs differences understanding understand understood use used uses using apply applied
    applying help helps helped can could should would will may might does do did kind kinds type types various different relationship
    relation affect affects influence influences influenced short long essential critical significance particular especially eg etc
    including include includes based term terms question answer consider considering`),
  az: words(`izah izahı edin et təsvir müəyyən tərif verin ver nədir nələrdir hansı hansılar necə niyə nə üçün müqayisə fərq fərqi fərqləri
    fərqlənir fərqləndirin rolu rol əsas nümunə nümunələr misal göstərin sadalayın qiymətləndirin təhlil mahiyyəti anlayışı anlayış
    haqqında arasında arasındakı təsir edir vacibdir mühüm müzakirə növləri`),
  tr: words(`açıklayın açıkla açıklayınız tanımlayın tanımla tanımı nedir nelerdir hangi hangileri nasıl neden niçin karşılaştırın karşılaştır
    fark farkı farkları farklılaşır rolü rol temel örnek örnekler verin ver tartışın değerlendirin analiz edin listeleyin sıralayın kavramı
    kavram arasındaki arasında etkiler etkisi önemlidir önemli türleri`),
  lt: words(`apibrėžkite apibūdinkite paaiškinkite aptarkite išvardinkite išvardykite palyginkite įvertinkite išanalizuokite nurodykite pateikite
    pavyzdį pavyzdžių pavyzdžiai kas kaip kodėl kokie kokios koks kokia kuo skiriasi skirtumas skirtumai vaidmuo vaidmenį svarbu svarbus svarba
    pagrindiniai pagrindinės sąvoka sąvoką reikšmė įtaka tarp rūšys tipai`),
  ru: words(`определите определение опишите объясните обсудите перечислите сравните оцените приведите пример примеры какие какой какая каковы что
    как почему чем отличается отличаются разница различия роль основные основной понятие между влияние виды`),
};

/** General academic vocabulary: weak evidence, never the topic of a question by itself. */
const SOFT = {
  en: words(`achieve achieving achievement aspect aspects challenge challenges characteristic characteristics context contribute contributes
    contribution consequence consequences create creates creation defining determine effect effective effectively effectiveness effects
    ensure essentially explore feature features focus form forms function fundamental general idea ideas implication implications impact
    improve improves improvement improving increase interact interaction introduce involve issue issues level levels
    maintain method methods modern multiple nature necessary need needs new objective objectives outcome outcomes overall part parts perspective
    perspectives practice practices present principle principles problem problems process processes produce purpose reason reasons reduce
    relevant require respond responding response responses result results shape shapes shaping similar specific structure support supports
    task tasks universal universally view views achieve happens happen interconnected successful success shared approach
    approaches theory theories model models framework frameworks both across within certain possible current contemporary order basis
    component components element elements factor factors stage stages phase phases step steps advantage advantages limitation limitations
    benefit benefits strength strengths weakness weaknesses drawback drawbacks disadvantage disadvantages criticism`),
  az: words(`prinsip prinsipləri amillər amilləri xüsusiyyətləri üstünlükləri çatışmazlıqları mərhələləri komponentləri elementləri nəzəriyyəsi
    nəzəriyyə modeli model yanaşma məqsəd nəticə nəticələri proses struktur sistemli`),
  tr: words(`ilke ilkeleri faktörler faktörleri özellikleri avantajları dezavantajları aşamaları bileşenleri unsurları teorisi kuramı teori modeli
    model yaklaşım amaç sonuç sonuçları süreç süreci yapı`),
  lt: words(`principai principus veiksniai veiksnius savybės bruožai privalumai privalumus trūkumai trūkumus etapai etapus sudedamosios dalys
    komponentai elementai teorija teorijos teoriją modelis modelio modelį požiūris tikslas pasekmės rezultatai procesas struktūra`),
  ru: words(`принципы факторы особенности преимущества недостатки этапы компоненты элементы теория теории модель модели подход цель результаты
    процесс структура`),
};

/** Words for the same aspect of a topic; the first one stands for all. */
const SYNONYMS = {
  en: [
    'benefits advantages benefit advantage strengths merits',
    'limitations limitation drawbacks disadvantages disadvantage weaknesses shortcomings criticisms critics',
    'stages stage phases phase steps step',
    'components component elements element',
    'organization organizational firm company enterprise',
    'staff employee personnel workforce',
    'customer consumer client',
  ],
  az: ['üstünlükləri üstünlük faydaları fayda', 'çatışmazlıqları çatışmazlıq məhdudiyyətləri mənfi', 'mərhələləri mərhələ addımları addım', 'komponentləri elementləri'],
  tr: ['avantajları avantaj faydaları fayda', 'dezavantajları dezavantaj sınırlılıkları eksiklikleri', 'aşamaları aşama adımları adım evreleri', 'bileşenleri unsurları öğeleri'],
  lt: ['privalumai privalumas nauda pranašumai', 'trūkumai trūkumas apribojimai ribotumai', 'etapai etapas žingsniai fazės stadijos', 'komponentai elementai'],
};

const cache = new Map();

/** @returns {{ task: Set<string>, soft: Set<string>, synonym: Map<string, string> }} sets of stems */
export const lexicon = (lang) => {
  if (!cache.has(lang)) {
    const stems = (list) => new Set(list.flatMap((w) => contentStems(w, lang)));
    const english = lang === 'en' ? [] : stems(TASK.en);
    const synonym = new Map();
    for (const group of SYNONYMS[lang] ?? []) {
      const [first, ...rest] = group.split(' ').flatMap((w) => contentStems(w, lang));
      for (const s of rest) if (s !== first) synonym.set(s, first);
    }
    const task = new Set([...stems(TASK[lang] ?? []), ...english]);
    const soft = new Set([...stems(SOFT[lang] ?? [])].map((s) => synonym.get(s) ?? s));
    cache.set(lang, { task, soft, synonym });
  }
  return cache.get(lang);
};

const PREFIX_RE = /\b(sub|inter|intra|co|non|pre|multi|macro|micro|re|anti|cross)[-‐‑](?=\p{L}{3})/giu;

const BRITISH_EXCEPTIONS = new Set(
  'promise premise exercise advise rise wise otherwise enterprise expertise franchise compromise merchandise concise precise surprise revise devise televise supervise improvise chastise disguise raise praise noise poise paradise arise sunrise likewise clockwise contour detour'.split(' '),
);

/** British → American spelling for matching (organisation/organization, behaviour/behavior). */
export const canonicalSpelling = (text) =>
  String(text ?? '')
    .replace(/\b([\p{L}]{3,}?)is(e|ed|es|ing|ation|ations|ational|er|ers)\b/giu, (m, a, b) =>
      BRITISH_EXCEPTIONS.has(m.toLowerCase()) ? m : `${a}iz${b}`,
    )
    .replace(/\b([\p{L}]{3,})our(s|al|ed|ing|able)?\b/giu, (m, a, b = '') => (BRITISH_EXCEPTIONS.has(m.toLowerCase()) ? m : `${a}or${b}`));

/** "Theory X", "“Y” theory", "X teorisi": the letter is the name, though single letters are no words. */
const LETTERED = "(?:[Tt]heor(?:y|ies)|THEOR(?:Y|IES)|[Tt]eori\\p{L}*|[Nn]əzəriyyə\\p{L}*|[Tt]ypes?|[Tt]ip\\p{L}*)";
/** "A theory of …" and "I" are words. */
const letterOf = (range) => `["'“”„‘’]?(${range})["'“”‘’]?`;
const LETTER_AFTER_RE = new RegExp(`(?<!\\p{L})(${LETTERED})\\s+${letterOf('[A-HJ-Z]')}(?![\\p{L}\\p{N}.'’])`, 'gu');
const LETTER_BEFORE_RE = new RegExp(`(?<![\\p{L}\\p{N}.'’])${letterOf('[B-HJ-Z]')}\\s+(?=${LETTERED}(?!\\p{L}))`, 'gu');

/** "sub-systems" and "subsystems" are one word; spelling as in American English. */
export const normalizeTerms = (text) =>
  canonicalSpelling(
    String(text ?? '')
      .replace(PREFIX_RE, '$1')
      .replace(LETTER_AFTER_RE, (_, word, letter) => `${word} letter${letter.toLowerCase()}q`)
      .replace(LETTER_BEFORE_RE, (_, letter) => `letter${letter.toLowerCase()}q `),
  );

/** Words the English stemmer would mix up with others (integrity/integrate, authority/author, university/universal). */
const UNMIXED = [
  [/\bintegrity\b/giu, 'integrityx'],
  [/\bauthorit(?:y|ies)\b/giu, 'authorityx'],
  [/\buniversit(?:y|ies)\b/giu, 'universityx'],
];

/** Stems of the content words, with synonyms folded. */
export const matchStems = (text, lang) => {
  const { synonym } = lexicon(lang);
  let source = normalizeTerms(text);
  if (lang === 'en') for (const [re, word] of UNMIXED) source = source.replace(re, word);
  return contentStems(source, lang).map((s) => synonym.get(s) ?? s);
};

/** The stem of one word as it is used for matching; null for words without content. */
export const matchStem = (word, lang) => {
  const [token] = tokenize(word);
  if (!token || token.length < 2 || isStopword(token, lang)) return null;
  return matchStems(token, lang)[0] ?? null;
};
