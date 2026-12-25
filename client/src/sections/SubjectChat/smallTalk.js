/** Greetings, thanks and the like in a chat about a subject: answered at once, without a request to an AI. Pure. */

/** Phrases in the four languages of the interface, written as `fold` leaves them. */
const PHRASES = {
  help: [
    'sen kimsen', 'siz kimsiniz', 'kimsen', 'sen nesen', 'ne ede bilirsen', 'ne ede bilersen', 'ne bacarirsan', 'nece isleyirsen', 'komek',
    'who are you', 'what are you', 'what can you do', 'how do you work', 'help',
    'sen kimsin', 'kimsin', 'sen nesin', 'ne yapabilirsin', 'neler yapabilirsin', 'nasil calisiyorsun', 'yardim',
    'kas tu', 'kas tu esi', 'ka gali', 'ka tu gali', 'ka moki', 'pagalba',
  ],
  howAreYou: [
    'necesen', 'necesiz', 'nece sen', 'ne var ne yox', 'netersen', 'isler necedi', 'isler necedir',
    'how are you', 'how are you doing', 'how is it going', 'hows it going', 'whats up', 'what is up', 'sup',
    'nasilsin', 'nasilsiniz', 'naber', 'ne haber', 'kaip sekasi', 'kaip tu', 'kaip einasi',
  ],
  thanks: [
    'sag ol', 'sagol', 'sag olun', 'cox sag ol', 'cox sagol', 'cox sag olun', 'tesekkur', 'tesekkurler', 'tesekkur edirem', 'minnetdaram',
    'thanks', 'thank you', 'thank you very much', 'thanks a lot', 'thx', 'ty', 'tesekkur ederim', 'cok tesekkurler', 'aciu', 'labai aciu', 'dekui',
  ],
  bye: [
    'sagolun hele', 'helelik', 'gorusenedek', 'gorusuruk', 'gecen xeyre', 'geceniz xeyre', 'bye', 'bye bye', 'goodbye', 'see you', 'good night',
    'gorusuruz', 'hosca kal', 'hoscakal', 'iyi geceler', 'iki', 'viso gero', 'ate', 'labanakt',
  ],
  hello: [
    'salam', 'selam', 'slm', 'salam eleykum', 'salam aleykum', 'eleykum salam', 'sabahin xeyir', 'sabahiniz xeyir', 'gunortan xeyir', 'gunortaniz xeyir',
    'axsamin xeyir', 'axsaminiz xeyir', 'her vaxtin xeyir', 'hi', 'hello', 'hey', 'hey there', 'hi there', 'hello there', 'good morning',
    'good afternoon', 'good evening', 'merhaba', 'merhabalar', 'selamlar', 'gunaydin', 'iyi gunler', 'iyi aksamlar', 'labas', 'sveiki', 'sveikas',
    'sveika', 'labas rytas', 'laba diena', 'labas vakaras',
  ],
};
/** Words that change nothing: "salam qardaş". */
const FILLERS = ['qardas', 'brat', 'dostum', 'muellim', 'hocam', 'kanka', 'bro', 'friend', 'ok', 'okay', 'oldu', 'e', 'a', 'de', 'ya'];

/** Small letters without marks, signs or doubled letters: "Saalam, Necəsən?" → "salam necesen". */
const fold = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ə/g, 'e')
    .replace(/ı/g, 'i')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/(\p{L})\1+/gu, '$1')
    .trim();

const KINDS = Object.keys(PHRASES);
const known = [...KINDS.flatMap((kind) => PHRASES[kind].map((phrase) => ({ kind, phrase: fold(phrase) }))), ...FILLERS.map((phrase) => ({ kind: null, phrase }))].sort(
  (a, b) => b.phrase.length - a.phrase.length,
);

/**
 * What a message without a question is: 'help' | 'howAreYou' | 'thanks' | 'bye' | 'hello', or null when anything else
 * stands in it ("salam, marketinq nədir?" is a question). "Salam, necəsən?" is the first of its kinds in this order.
 */
export const smallTalkIn = (text) => {
  let rest = fold(String(text ?? ''));
  const found = new Set();
  while (rest) {
    const hit = known.find(({ phrase }) => rest === phrase || rest.startsWith(`${phrase} `));
    if (!hit) return null;
    if (hit.kind) found.add(hit.kind);
    rest = rest.slice(hit.phrase.length).trim();
  }
  return KINDS.find((kind) => found.has(kind)) ?? null;
};
