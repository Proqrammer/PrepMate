/**
 * Finds answers that mix two things up ("mitosis makes four different cells, meiosis two identical ones").
 * A small model misses this when it grades: all the right terms are there, and it trusts what it knows more than
 * what it reads. So the names are taken out of both texts, and the model only says which description means the
 * same as the student's words. Whether it belongs to the right name is decided here.
 */
import { detectLanguage, splitSentences, stopwordsFor } from '../local/text.js';

const MIN_WORDS = 4;
const MAX_THINGS = 4;
const BLANK = '…';

const wordsOf = (text) =>
  [...text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)].map((m) => ({
    word: m[0].toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/ı/g, 'i'),
    start: m.index,
    end: m.index + m[0].length,
  }));

const distance = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row.at(-1);
};

/** 0..1: the same word in another form or language ("managers" ~ "management", "fiskal" ~ "fiscal"). */
export const likeness = (a, b) => {
  const length = Math.min(a.length, b.length);
  if (length < 4 || length < 0.5 * Math.max(a.length, b.length)) return a === b ? 1 : 0;
  return 1 - distance(a.slice(0, length), b.slice(0, length)) / length;
};
const LIKE = 0.75;

/** Which name does this word stand for? The best one, and only when no other fits as well. */
const nameOf = (word, names) => {
  let best = -1;
  let score = 0;
  let second = 0;
  names.forEach((name, i) => {
    const value = likeness(word, name);
    if (value > score) [second, score, best] = [score, value, i];
    else second = Math.max(second, value);
  });
  return score >= LIKE && score > second ? best : -1;
};

const BOUNDARY = /[,;:–—]\s+(?:(?:and|but|while|whereas|və|isə|ve|ise|ama|o|bet|и|а|но)\s)?|\s(?:and|but|while|whereas|və|ve|ama|amma|o|bet|и|а|но)\s/giu;
const CONTINUES = /^(?:it|they|this|these|o|bu|onlar|jis|ji|jie|jos|tai|он|она|они|это)\s/iu;

/** What a text says about each name, with the names blanked. A sentence about two names is cut between them. */
export const saidAbout = (text, names) => {
  const said = names.map(() => []);
  let last = -1;
  for (const sentence of splitSentences(text)) {
    const mentions = wordsOf(sentence).map((w) => ({ ...w, name: nameOf(w.word, names) })).filter((w) => w.name >= 0);
    if (!mentions.length) {
      if (last >= 0 && CONTINUES.test(sentence)) said[last].push(sentence);
      else last = -1;
      continue;
    }
    const groups = [];
    for (const m of mentions) {
      if (groups.at(-1)?.name === m.name) groups.at(-1).end = m.end;
      else groups.push({ name: m.name, start: m.start, end: m.end });
    }
    let from = 0;
    groups.forEach((group, i) => {
      const next = groups[i + 1];
      let to = sentence.length;
      if (next) {
        const cut = [...sentence.slice(group.end, next.start).matchAll(BOUNDARY)].at(-1);
        to = cut ? group.end + cut.index : next.start;
      }
      let piece = sentence.slice(from, to);
      for (const m of mentions.filter((x) => x.start >= from && x.end <= to).reverse()) {
        piece = piece.slice(0, m.start - from) + BLANK + piece.slice(m.end - from);
      }
      said[group.name].push(piece.replace(/^[\s,;:–—]+/u, '').trim());
      from = to;
    });
    last = groups.length === 1 ? groups[0].name : -1;
  }
  return said.map((pieces) => pieces.filter((p) => wordsOf(p).length >= MIN_WORDS).join(' '));
};

/** A short introduction before the subject: "According to Kotter, management is …". */
const withoutIntro = (sentence) => {
  const comma = sentence.indexOf(', ');
  if (comma < 0 || wordsOf(sentence.slice(0, comma)).length > 5) return sentence;
  const rest = sentence.slice(comma + 2);
  // "Interviews, surveys and tests …" is a list, not an introduction.
  return /^(?:according|in|for|after|before|by|with|at|on|unlike|however|first|second|then|finally|therefore)(?=[\s,])/iu.test(sentence) ? rest : sentence;
};

/** The name as the model answer writes it, when it opens a sentence with a word before it: "Hygiene factors". */
const labelOf = (text, name, content) => {
  for (const sentence of splitSentences(text)) {
    const opening = withoutIntro(sentence);
    const words = content(opening);
    const at = words.findIndex((w) => w.word === name);
    if (at === 0 || (at === 1 && opening.slice(words[0].end, words[1].start) === ' ')) return opening.slice(words[0].start, words[at].end);
  }
  return name;
};

/**
 * The things a model answer describes one after the other: words that open a sentence and are named in the
 * question, or else the words that open the sentences. Empty when there are not at least two with a description.
 * @returns {Array<{ name: string, label: string, text: string }>}
 */
export const thingsOf = ({ prompt, modelAnswer }) => {
  const stop = stopwordsFor(detectLanguage(`${modelAnswer} ${prompt}`).lang ?? 'en');
  const content = (text) => wordsOf(text).filter((w) => w.word.length >= 4 && !stop.has(w.word));
  const asked = content(prompt ?? '').map((w) => w.word);
  const openings = splitSentences(String(modelAnswer ?? '')).map((s) => content(withoutIntro(s)).slice(0, 3).map((w) => w.word));
  const count = (word) => openings.filter((o) => o.some((w) => likeness(w, word) >= 0.9)).length;
  const named = openings.map((o) => o.find((w) => count(w) < openings.length && asked.some((a) => likeness(a, w) >= LIKE)));
  const pick = (list) => list.filter(Boolean).filter((w, i, all) => all.findIndex((x) => likeness(x, w) >= 0.9) === i);
  let names = pick(named);
  if (names.length < 2) names = pick(openings.map((o) => o.find((w) => count(w) === 1)));
  names = names.slice(0, MAX_THINGS);
  if (names.length < 2) return [];
  const texts = saidAbout(modelAnswer, names);
  const things = names.map((name, i) => ({ name, label: labelOf(modelAnswer, name, content), text: texts[i] })).filter((t) => t.text);
  return things.length >= 2 ? things : [];
};

/**
 * @param {{ question: { prompt: string, modelAnswer: string }, answer: string,
 *   choose: (statement: string, descriptions: string[]) => Promise<number> }} input
 *   choose: index of the description that means the same as the statement, -1 for none
 * @returns {Promise<string[]|null>} the names that were mixed up, null when none were
 */
export async function findSwap({ question, answer, choose }) {
  const things = thingsOf(question);
  if (!things.length) return null;
  const said = saidAbout(answer, things.map((t) => t.name));
  let right = 0;
  const wrong = [];
  for (const [i, statement] of said.entries()) {
    if (!statement) continue;
    // The right description comes last, and a "wrong" is asked again the other way round: small models like the first one.
    const order = things.map((_, k) => (i + 1 + k) % things.length);
    const ask = async (list) => list[await choose(statement, list.map((k) => things[k].text))] ?? -1;
    const first = await ask(order);
    if (first === i) right += 1;
    else if (first >= 0 && (await ask([...order].reverse())) === first) wrong.push([i, first]);
  }
  if (!wrong.length || wrong.length <= right) return null;
  // Parts of one story (causes, steps) overlap: among more than two things only a real exchange counts.
  const exchanged = things.length === 2 ? wrong : wrong.filter(([a, b]) => wrong.some(([c, d]) => c === b && d === a));
  return exchanged.length ? [...new Set(exchanged.flat())].map((i) => things[i].label) : null;
}
