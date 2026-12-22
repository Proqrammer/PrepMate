import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chunkSentence, speechChunks, splitSentences, stripMarkdown } from './text.js';
import { detectLanguage } from './language.js';
import { describeVoice, fallbackNote, pickVoice, voicesFor } from './voices.js';
import { buildQueue, glossarySegments, textSegments, topicSegments } from './segments.js';
import { SpeechController } from './controller.js';
import { loadLanguage } from '../i18n/core.js';

await loadLanguage('en'); // the texts checked below

describe('stripMarkdown', () => {
  it('removes Markdown syntax and keeps the words', () => {
    const md = [
      '## Motivation theories',
      '',
      'Maslow’s **hierarchy of needs** has *five* levels ([source](https://example.com/x_(y))).',
      '',
      '- `Physiological` needs',
      '- Safety needs',
      '1. First item',
      '> A quote',
      '| Term | Meaning |',
      '| --- | --- |',
      '| VRIN | valuable, rare |',
      '![diagram](img.png)',
      '<b>html</b> snake_case_word stays',
    ].join('\n');
    const plain = stripMarkdown(md);
    assert.equal(
      plain,
      'Motivation theories. Maslow’s hierarchy of needs has five levels (source). Physiological needs. Safety needs. First item. A quote. Term, Meaning. VRIN, valuable, rare. diagram. html snake_case_word stays.',
    );
  });

  it('handles empty input', () => {
    assert.equal(stripMarkdown(''), '');
    assert.equal(stripMarkdown(null), '');
  });
});

describe('sentences and chunks', () => {
  it('splits sentences but keeps abbreviations, initials and decimals together', () => {
    const text = 'Herzberg (e.g. 1959) studied hygiene factors. J. B. Barney wrote about VRIN in 1991. Growth was 2.5 percent! Is it rare? Yes.';
    assert.deepEqual(splitSentences(text), [
      'Herzberg (e.g. 1959) studied hygiene factors.',
      'J. B. Barney wrote about VRIN in 1991.',
      'Growth was 2.5 percent!',
      'Is it rare?',
      'Yes.',
    ]);
  });

  it('splits long sentences at punctuation, then spaces, below the limit', () => {
    const long = `${'Resources are valuable when they let a firm exploit opportunities, '.repeat(4)}and rare when few competitors have them.`;
    const chunks = chunkSentence(long, 120);
    assert.ok(chunks.length >= 3);
    for (const chunk of chunks) assert.ok(chunk.length <= 120, chunk);
    assert.equal(chunks.join(' ').replace(/\s+/g, ' '), long.replace(/\s+/g, ' '));
    assert.deepEqual(chunkSentence('x'.repeat(250), 100).map((c) => c.length), [100, 100, 50]);
    assert.deepEqual(speechChunks('One. Two.'), ['One.', 'Two.']);
  });
});

describe('detectLanguage', () => {
  it('recognises the five study languages', () => {
    assert.equal(detectLanguage('The resource-based view explains how a firm can gain a competitive advantage from its resources.'), 'en');
    assert.equal(detectLanguage('Motyvacija yra procesas, kuris skatina žmogų siekti tikslų ir išlaikyti pastangas ilgą laiką.'), 'lt');
    assert.equal(detectLanguage('Мотивация — это процесс, который побуждает человека действовать для достижения целей.'), 'ru');
    assert.equal(detectLanguage('Motivasiya insanı məqsədə çatmaq üçün hərəkətə gətirən prosesdir və işçilərin performansına təsir edir.'), 'az');
    assert.equal(detectLanguage('Motivasyon, insanı hedeflerine ulaşmak için harekete geçiren bir süreçtir ve çalışanların performansını etkiler.'), 'tr');
  });

  it('keeps the fallback for short or neutral text', () => {
    assert.equal(detectLanguage('VRIN', { fallback: 'lt' }), 'lt');
    assert.equal(detectLanguage('12345', { fallback: 'az' }), 'az');
    assert.equal(detectLanguage(''), 'en');
  });
});

const VOICES = [
  { name: 'Google US English', lang: 'en-US', voiceURI: 'g-en', localService: false, default: true },
  { name: 'Microsoft Zira', lang: 'en-US', voiceURI: 'ms-zira', localService: true, default: false },
  { name: 'Google Türkçe', lang: 'tr-TR', voiceURI: 'g-tr', localService: false, default: false },
  { name: 'Microsoft Irina', lang: 'ru_RU', voiceURI: 'ms-irina', localService: true, default: false },
];

describe('pickVoice', () => {
  it('uses the chosen voice, else the best voice of the language', () => {
    assert.equal(pickVoice(VOICES, 'en', { preferredURI: 'ms-zira' }).voice.voiceURI, 'ms-zira');
    assert.equal(pickVoice(VOICES, 'en').voice.voiceURI, 'g-en');
    assert.equal(pickVoice(VOICES, 'en', { online: false }).voice.voiceURI, 'ms-zira', 'offline prefers on-device voices');
    assert.equal(pickVoice(VOICES, 'ru').voice.voiceURI, 'ms-irina', 'underscore tags work');
    // A chosen voice of another language is ignored.
    assert.equal(pickVoice(VOICES, 'ru', { preferredURI: 'g-en' }).voice.voiceURI, 'ms-irina');
    assert.deepEqual(voicesFor(VOICES, 'en').map((v) => v.voiceURI), ['g-en', 'ms-zira']);
  });

  it('falls back gracefully: Azerbaijani → Turkish, others → default voice, none → null', () => {
    const az = pickVoice(VOICES, 'az');
    assert.equal(az.match, 'fallback');
    assert.equal(az.voice.voiceURI, 'g-tr');
    assert.match(fallbackNote('az', az), /no voice for Azerbaijani.*Turkish/);
    const lt = pickVoice(VOICES, 'lt');
    assert.equal(lt.match, 'default');
    assert.equal(lt.voice.voiceURI, 'g-en');
    assert.match(fallbackNote('lt', lt), /no voice for Lithuanian/);
    const none = pickVoice([], 'en');
    assert.deepEqual(none, { voice: null, lang: 'en', match: 'none' });
    assert.match(fallbackNote('en', none), /No text-to-speech voices/);
    assert.equal(fallbackNote('en', pickVoice(VOICES, 'en')), '');
    assert.equal(describeVoice(VOICES[1]), 'Microsoft Zira (en-US) · on this device');
  });
});

describe('segments', () => {
  const topic = {
    title: 'Resource-based view',
    summary: 'Firms win with **valuable** resources.',
    explanation: '## Idea\n\nA resource is *valuable* when it helps.\n\n- Rare\n- Inimitable',
    keyPoints: ['VRIN framework', 'Sustained advantage.'],
    keyTerms: [{ term: 'VRIN', definition: 'Valuable, rare, inimitable, non-substitutable' }],
    examples: ['not read'],
  };

  it('reads a topic as summary → explanation → key points → key terms without Markdown', () => {
    const segments = topicSegments(topic);
    assert.deepEqual(segments.map((s) => s.id), ['summary', 'explanation', 'keyPoints', 'keyTerms']);
    assert.equal(segments[0].text, 'Resource-based view. Firms win with valuable resources.');
    assert.equal(segments[1].text, 'Idea. A resource is valuable when it helps. Rare. Inimitable.');
    assert.equal(segments[3].text, 'VRIN: Valuable, rare, inimitable, non-substitutable.');
    const { lang, queue } = buildQueue(segments);
    assert.equal(lang, 'en');
    assert.equal(queue[0].label, 'Summary');
    assert.equal(queue.at(-1).segmentId, 'keyTerms');
    assert.ok(queue.every((item) => !/[*#`]/.test(item.text)));
  });

  it('builds glossary and single-text segments, and skips empty ones', () => {
    const groups = [['A', [{ term: 'Agency', definition: 'Acting for another.' }]], ['B', []]];
    assert.deepEqual(glossarySegments(groups), [{ id: 'letter-A', label: 'Letter A', text: 'Agency: Acting for another.' }]);
    assert.deepEqual(textSegments('Front', '  '), []);
    assert.equal(textSegments('Model answer', '**Yes**, because').at(0).text, 'Yes, because.');
    assert.deepEqual(topicSegments(null), []);
  });

  it('detects the language per longer segment', () => {
    const { queue } = buildQueue([
      { id: 'a', label: 'A', text: 'Motyvacija yra procesas, kuris skatina žmogų siekti tikslų ir išlaikyti pastangas ilgą laiką.' },
      { id: 'b', label: 'B', text: 'The resource-based view explains how a firm can gain a competitive advantage from its resources.' },
    ]);
    assert.deepEqual(queue.map((item) => item.lang), ['lt', 'en']);
  });
});

/** Fake speechSynthesis: records spoken texts; the test fires the events. */
function setup({ voices = VOICES } = {}) {
  const spoken = [];
  const timers = [];
  let clock = 0;
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    cancel() {
      this.speaking = false;
      const last = spoken.at(-1);
      if (last && !last.done) {
        last.done = true;
        last.onerror?.({ error: 'interrupted' });
      }
    },
    speak(u) {
      this.speaking = true;
      spoken.push(u);
    },
    resume() {
      this.paused = false;
    },
  };
  class Utterance {
    constructor(text) {
      this.text = text;
    }
  }
  const states = [];
  const controller = new SpeechController({
    synth,
    Utterance,
    onChange: (state) => states.push(state),
    setTimer: (fn, ms) => {
      const timer = { fn, at: clock + ms, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimer: (timer) => {
      if (timer) timer.cleared = true;
    },
    now: () => clock,
  });
  controller.configure({ voices, rate: 1, voiceFor: () => '' });
  /** Advances the fake clock and runs due timers. */
  const tick = (ms = 50) => {
    clock += ms;
    for (const timer of timers.filter((t) => !t.cleared && t.at <= clock)) {
      timer.cleared = true;
      timer.fn();
    }
  };
  const finish = () => {
    const u = spoken.at(-1);
    u.done = true;
    synth.speaking = false;
    u.onend?.();
    tick();
  };
  return { controller, synth, spoken, states, tick, finish };
}

const doc = (texts, id = 'doc') => ({ id, queue: texts.map((text, i) => ({ segment: i < 2 ? 0 : 1, segmentId: 's', label: i < 2 ? 'One' : 'Two', text, lang: 'en' })) });

describe('SpeechController', () => {
  it('reads every chunk in order with the chosen voice and rate, then goes idle', () => {
    const { controller, spoken, finish, tick } = setup();
    controller.configure({ rate: 1.25 });
    controller.play(doc(['First.', 'Second.', 'Third.']));
    assert.equal(controller.state.status, 'playing');
    tick();
    assert.equal(spoken.length, 1);
    assert.equal(spoken[0].text, 'First.');
    assert.equal(spoken[0].rate, 1.25);
    assert.equal(spoken[0].voice.voiceURI, 'g-en');
    assert.equal(spoken[0].lang, 'en-US');
    finish();
    finish();
    assert.deepEqual(spoken.map((u) => u.text), ['First.', 'Second.', 'Third.']);
    finish();
    assert.equal(controller.state.status, 'idle');
  });

  it('tracks word boundaries (with or without charLength)', () => {
    const { controller, spoken, tick } = setup();
    controller.play(doc(['Rare resources matter.']));
    tick();
    spoken[0].onboundary({ name: 'word', charIndex: 5, charLength: 9 });
    assert.deepEqual([controller.state.charIndex, controller.state.charLength], [5, 9]);
    spoken[0].onboundary({ name: 'word', charIndex: 15 });
    assert.deepEqual([controller.state.charIndex, controller.state.charLength], [15, 6]);
    spoken[0].onboundary({ name: 'sentence', charIndex: 0 });
    assert.equal(controller.state.charIndex, 15);
  });

  it('pauses by cancelling and resumes the same chunk; skips and stops', () => {
    const { controller, spoken, tick, finish } = setup();
    controller.play(doc(['A one.', 'A two.', 'B one.', 'B two.']));
    tick();
    controller.pause();
    assert.equal(controller.state.status, 'paused');
    controller.resume();
    tick();
    assert.equal(spoken.at(-1).text, 'A one.');
    controller.next();
    tick();
    assert.equal(spoken.at(-1).text, 'A two.');
    controller.prev();
    tick();
    assert.equal(spoken.at(-1).text, 'A one.');
    controller.nextSection();
    tick();
    assert.equal(spoken.at(-1).text, 'B one.');
    // Skipping while paused moves without speaking.
    controller.pause();
    const count = spoken.length;
    controller.next();
    tick();
    assert.equal(spoken.length, count);
    assert.equal(controller.state.item.text, 'B two.');
    controller.resume();
    tick();
    assert.equal(spoken.at(-1).text, 'B two.');
    // Old utterances' events are ignored.
    spoken[0].onend();
    assert.equal(controller.state.item.text, 'B two.');
    controller.stop();
    assert.equal(controller.state.status, 'idle');
    assert.equal(controller.state.docId, null);
    finish();
    assert.equal(controller.state.status, 'idle');
  });

  it('restarts the current chunk with a new rate', () => {
    const { controller, spoken, tick } = setup();
    controller.play(doc(['Only sentence.']));
    tick();
    controller.setRate(1.5);
    tick();
    assert.equal(spoken.length, 2);
    assert.equal(spoken[1].rate, 1.5);
  });

  it('reports real speech errors and ignores the ones it caused', () => {
    const { controller, spoken, tick } = setup();
    controller.play(doc(['One.', 'Two.']));
    tick();
    spoken[0].onerror({ error: 'interrupted' });
    assert.equal(controller.state.status, 'playing');
    spoken[0].onerror({ error: 'synthesis-failed' });
    assert.equal(controller.state.status, 'idle');
    assert.match(controller.state.error, /could not read/);
  });

  it('moves on when the engine never fires end (watchdog)', () => {
    const { controller, synth, spoken, tick } = setup();
    controller.play(doc(['One.', 'Two.']));
    tick();
    synth.speaking = false; // finished silently, no `end` event
    tick(1000);
    tick(1000);
    tick(100);
    assert.equal(spoken.at(-1).text, 'Two.');
  });

  it('works without any voice (the browser picks by language)', () => {
    const { controller, spoken, tick } = setup({ voices: [] });
    controller.play({ id: 'x', queue: [{ segment: 0, label: 'L', text: 'Labas.', lang: 'lt' }] });
    tick();
    assert.equal(spoken[0].voice, undefined);
    assert.equal(spoken[0].lang, 'lt-LT');
  });
});

describe('mixed languages in one topic', () => {
  it('an Azerbaijani heading does not change the voice of the English text around it', () => {
    const { lang, queue } = buildQueue([
      { id: 'summary', label: 'Summary', text: 'Advanced Leadership System. A system that integrates culture and decisions.' },
      {
        id: 'explanation',
        label: 'Explanation',
        text: 'Ümumi baxış. The control function helps the manager keep the organization on track. Materiallarınızdan siyahılar. Əsas anlayışlar və təriflər. Course Orientation. KLAIPĖDA UNIVERSITY, RESEARCH PROJECT 1. Identify one aspect that requires expert analysis.',
      },
    ]);
    assert.equal(lang, 'en');
    assert.deepEqual(queue.filter((item) => item.lang === 'az').map((item) => item.text), ['Ümumi baxış.', 'Materiallarınızdan siyahılar.', 'Əsas anlayışlar və təriflər.']);
    assert.ok(queue.every((item) => ['en', 'az'].includes(item.lang)));
  });

  it('keeps short sentences in the language of their surroundings', () => {
    const { lang, queue } = buildQueue([{ id: 'a', label: 'A', text: 'Vadyba yra procesas, kuris apima planavimą ir kontrolę. VRIN modelis. Tikslas.' }]);
    assert.equal(lang, 'lt');
    assert.ok(queue.every((item) => item.lang === 'lt'));
  });
});
