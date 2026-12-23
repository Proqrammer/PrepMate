/**
 * Which picture a subject shows. `subject.cover` is '' (nobody chose: a picture that fits the name), the name of a picture
 * (components/SubjectCover/Motif.jsx) or 'own-…' (a picture the student uploaded).
 */

/** Beginnings of words, without accents, in the languages of the interface. The first picture that fits is taken. */
const WORDS = {
  research: 'research thesis dissertat methods arasdirma tadqiqat tedqiqat dissertasiya arastirma tez tyrim disertac moksl',
  law: 'law legal contract rights justice huquq hukuk teis',
  marketing: 'marketing brand advertis sales reklam satis pazarlama rinkodar rekla',
  money: 'financ account bank tax invest econom money maliyy muhasib iqtisad vergi finans muhasebe ekonom ekonomi apskait finans',
  code: 'program software comput code coding data informat web algorithm artificial proqram komput yazilim bilgisayar informac',
  maths: 'math algebra calculus geometr riyaz matemat cebir',
  chart: 'statist analytic econometr forecast analiz istatist analit',
  science: 'chemi physic biolog scien laborat kimya fizik elm bilim chemij gamt',
  wellbeing: 'wellbeing well-being health psycholog medic nurs saglam saglik psixolog psikoloj tibb sveikat',
  globe: 'international global world trade geograph beynelxalq dunya cografi uluslararas dunya cograf tarptaut pasaul geograf',
  team: 'team people human employee organi group sociolog insan emekdas teskilat calisan orgut zmogisk komand darbuotoj',
  summit: 'leader strateg entrepreneur success lider rehber girisim sahibkar lyderyst vadov',
  ideas: 'design innovat creativ idea dizayn innovas yaradici tasarim yenilik inovac kurybis dizain',
  gears: 'engineer operation process logist supply mechan product system muhendis logistik mexanik inzinier gamyb',
  languages: 'language english german french linguist translat dil ingilis alman ingiliz kalb vertim anglu',
  art: 'art arts music architect photo film incesenet musiqi memar sanat muzik mimar menas muzik architekt',
  books: 'histor literat philosoph read tarix edebiyyat felsefe tarih edebiyat istorij literatur filosof',
};
const RULES = Object.entries(WORDS).map(([name, words]) => [name, words.split(' ')]);
const SHORT = 3; // "art", "law", "dil": only as a whole word

/** For names that say nothing, and when a picture is taken already. */
const OTHERS = ['slides', 'books', 'ideas', 'chart', 'summit', 'research', 'globe', 'team', 'gears', 'languages', 'maths', 'science', 'art', 'code', 'wellbeing', 'money', 'marketing', 'law'];

export const OTHER_COVER = OTHERS[0];

/** Every picture, in the order of the choice. */
export const COVER_NAMES = ['slides', 'ideas', 'summit', 'globe', 'team', 'wellbeing', 'research', 'chart', 'code', 'science', 'maths', 'books', 'languages', 'law', 'art', 'gears', 'money', 'marketing'];

export const isOwnCover = (cover) => Boolean(cover?.startsWith('own-'));

const wordsOf = (name) =>
  name
    .toLowerCase()
    .replaceAll('ə', 'e')
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^\p{L}-]+/u)
    .filter(Boolean);

/** Pictures that fit the name of a subject, the word that comes first in the name first. */
export function fittingCovers(name = '') {
  const found = [];
  for (const word of wordsOf(name)) {
    for (const [cover, starts] of RULES) {
      if (!found.includes(cover) && starts.some((start) => (start.length <= SHORT ? word === start : word.startsWith(start)))) found.push(cover);
    }
  }
  return found;
}

/** Subject id → picture. Subjects without a choice get different pictures, the older ones first, so that theirs stay. */
export function subjectCovers(subjects = []) {
  const chosen = (subject) => COVER_NAMES.includes(subject.cover) || isOwnCover(subject.cover);
  const covers = new Map(subjects.filter(chosen).map((subject) => [subject.id, subject.cover]));
  const used = [];
  for (const subject of [...subjects].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    // A chosen picture does not count: choosing one must not change those of the other subjects.
    const free = [...fittingCovers(subject.name), ...OTHERS].find((cover) => !used.includes(cover)) ?? OTHERS[used.length % OTHERS.length];
    used.push(free);
    if (!covers.has(subject.id)) covers.set(subject.id, free);
  }
  return covers;
}
