/**
 * Porter stemmer (M. F. Porter, 1980) for English, plus a light prefix stemmer for other
 * languages. Stems are only used for matching (similarity, deduplication, grading), never shown.
 */

const isConsonant = (w, i) => {
  const c = w[i];
  if ('aeiou'.includes(c)) return false;
  if (c === 'y') return i === 0 ? true : !isConsonant(w, i - 1);
  return true;
};

/** m() — number of VC sequences in w[0..j]. */
const measure = (w, j) => {
  let n = 0;
  let i = 0;
  while (i <= j && isConsonant(w, i)) i += 1;
  while (i <= j) {
    while (i <= j && !isConsonant(w, i)) i += 1;
    if (i > j) break;
    while (i <= j && isConsonant(w, i)) i += 1;
    n += 1;
  }
  return n;
};

const hasVowel = (w, j) => {
  for (let i = 0; i <= j; i += 1) if (!isConsonant(w, i)) return true;
  return false;
};

const doubleConsonant = (w, j) => j >= 1 && w[j] === w[j - 1] && isConsonant(w, j);

const cvc = (w, j) => {
  if (j < 2 || !isConsonant(w, j) || isConsonant(w, j - 1) || !isConsonant(w, j - 2)) return false;
  return !'wxy'.includes(w[j]);
};

const endsWith = (w, s) => w.length >= s.length && w.endsWith(s);

/** Replaces suffix s with r when m(stem) > minM. */
const replaceIf = (w, s, r, minM) => {
  if (!endsWith(w, s)) return null;
  const stem = w.slice(0, w.length - s.length);
  if (measure(stem, stem.length - 1) > minM) return stem + r;
  return w;
};

const STEP2 = [
  ['ational', 'ate'], ['tional', 'tion'], ['enci', 'ence'], ['anci', 'ance'], ['izer', 'ize'], ['bli', 'ble'],
  ['alli', 'al'], ['entli', 'ent'], ['eli', 'e'], ['ousli', 'ous'], ['ization', 'ize'], ['isation', 'ise'],
  ['ation', 'ate'], ['ator', 'ate'], ['alism', 'al'], ['iveness', 'ive'], ['fulness', 'ful'], ['ousness', 'ous'],
  ['aliti', 'al'], ['iviti', 'ive'], ['biliti', 'ble'], ['logi', 'log'],
];
const STEP3 = [['icate', 'ic'], ['ative', ''], ['alize', 'al'], ['alise', 'al'], ['iciti', 'ic'], ['ical', 'ic'], ['ful', ''], ['ness', '']];
const STEP4 = ['al', 'ance', 'ence', 'er', 'ic', 'able', 'ible', 'ant', 'ement', 'ment', 'ent', 'ou', 'ism', 'ate', 'iti', 'ous', 'ive', 'ize', 'ise'];

export const porterStem = (input) => {
  let w = input;
  if (w.length <= 2) return w;
  const startsY = w[0] === 'y';
  if (startsY) w = `Y${w.slice(1)}`;

  // Step 1a
  if (endsWith(w, 'sses')) w = w.slice(0, -2);
  else if (endsWith(w, 'ies')) w = w.slice(0, -2);
  else if (endsWith(w, 'ss')) { /* keep */ } else if (endsWith(w, 's') && w.length > 3) w = w.slice(0, -1);

  // Step 1b
  let step1bExtra = false;
  if (endsWith(w, 'eed')) {
    const stem = w.slice(0, -3);
    if (measure(stem, stem.length - 1) > 0) w = w.slice(0, -1);
  } else if (endsWith(w, 'ed') && hasVowel(w, w.length - 3)) {
    w = w.slice(0, -2);
    step1bExtra = true;
  } else if (endsWith(w, 'ing') && hasVowel(w, w.length - 4)) {
    w = w.slice(0, -3);
    step1bExtra = true;
  }
  if (step1bExtra) {
    if (endsWith(w, 'at') || endsWith(w, 'bl') || endsWith(w, 'iz') || endsWith(w, 'is')) w += 'e';
    else if (doubleConsonant(w, w.length - 1) && !'lsz'.includes(w.at(-1))) w = w.slice(0, -1);
    else if (measure(w, w.length - 1) === 1 && cvc(w, w.length - 1)) w += 'e';
  }

  // Step 1c
  if (endsWith(w, 'y') && hasVowel(w, w.length - 2)) w = `${w.slice(0, -1)}i`;

  // Step 2
  for (const [s, r] of STEP2) {
    if (endsWith(w, s)) {
      w = replaceIf(w, s, r, 0);
      break;
    }
  }
  // Step 3
  for (const [s, r] of STEP3) {
    if (endsWith(w, s)) {
      w = replaceIf(w, s, r, 0);
      break;
    }
  }
  // Step 4
  for (const s of STEP4) {
    if (endsWith(w, s)) {
      const stem = w.slice(0, w.length - s.length);
      if (measure(stem, stem.length - 1) > 1) w = stem;
      break;
    }
  }
  if (endsWith(w, 'ion')) {
    const stem = w.slice(0, -3);
    if (measure(stem, stem.length - 1) > 1 && /[st]$/.test(stem)) w = stem;
  }
  // Step 5
  if (endsWith(w, 'e')) {
    const stem = w.slice(0, -1);
    const m = measure(stem, stem.length - 1);
    if (m > 1 || (m === 1 && !cvc(stem, stem.length - 1))) w = stem;
  }
  if (endsWith(w, 'll') && measure(w, w.length - 1) > 1) w = w.slice(0, -1);
  if (startsY) w = `y${w.slice(1)}`;
  return w;
};

/** Lithuanian noun/adjective endings, longest first. */
const LT_ENDINGS = 'iuose iams ioms uose iems ėse ose ams oms ims ims ais iai ių ios iui ius oje ėje yje uje mis ių ai as is ys us os ės ų ą ę į ų ė a e i o u y'
  .split(' ')
  .sort((a, b) => b.length - a.length);

const cache = new Map();
const CACHE_MAX = 50_000;

/**
 * Stems a lower-case token. English: Porter (British -ise/-isation spellings are folded to
 * -ize first, so "organisation" and "organization" match). Other languages: the first six
 * letters, which is crude but works well enough for matching inflected forms in Lithuanian,
 * Turkish, Azerbaijani, Russian and similar languages.
 */
export const stem = (token, lang = 'en') => {
  const key = `${lang}:${token}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let out;
  if (lang === 'en' || !lang) {
    const word = token.replace(/[’']s$/, '').replace(/[’']/g, '');
    if (!/^[a-z]+$/.test(word)) out = word;
    else out = porterStem(
      word
        .replace(/isation/g, 'ization')
        .replace(/is(e|es|ed|ing|er|ers)$/, 'iz$1')
        .replace(/ys(e|es|ed|ing)$/, 'yz$1')
        .replace(/our$/, 'or'),
    );
  } else {
    let word = token;
    if (lang === 'lt') {
      // Lithuanian case endings first, so short words match too ("normų" / "normos" / "norma").
      const ending = LT_ENDINGS.find((e) => word.length - e.length >= 3 && word.endsWith(e));
      if (ending) word = word.slice(0, -ending.length);
    }
    const chars = [...word];
    out = chars.length > 6 ? chars.slice(0, 6).join('') : word;
  }
  if (cache.size > CACHE_MAX) cache.clear();
  cache.set(key, out);
  return out;
};
