/**
 * R3-B read-aloud: one speech queue for the whole app (only one thing speaks at a time).
 *
 * Reliability rules for the Web Speech API:
 * - one short utterance per sentence chunk (Chrome cuts long utterances after ~15 s);
 * - pause = cancel + remember the chunk, resume = speak that chunk again (speechSynthesis.pause()
 *   is broken or ignored on Android Chrome and some voices);
 * - the current utterance is kept referenced (otherwise Chrome may garbage-collect it and never
 *   fire `end`), and events of an old utterance are ignored;
 * - a watchdog moves on when an engine never fires `end`.
 * Natural voices come from the server (engine.js); if they fail, the browser voice goes on reading.
 * The synth, the utterance constructor and the timers are injected, so this runs in node:test.
 */
import { pickVoice } from './voices.js';
import { LANG_TAGS } from './language.js';
import { t } from '../i18n/core.js';

const IGNORED_ERRORS = new Set(['interrupted', 'canceled']);
const ERROR_TEXT = {
  get 'synthesis-failed'() { return t('readAloud.problems.failed'); },
  get 'synthesis-unavailable'() { return t('readAloud.problems.unavailable'); },
  get 'audio-busy'() { return t('readAloud.problems.busy'); },
  get 'audio-hardware'() { return t('readAloud.problems.noAudio'); },
  get 'language-unavailable'() { return t('readAloud.problems.noLanguageVoice'); },
  get 'voice-unavailable'() { return t('readAloud.problems.voiceGone'); },
  get 'not-allowed'() { return t('readAloud.problems.blocked'); },
  get 'text-too-long'() { return t('readAloud.problems.tooLong'); },
  get 'natural-unavailable'() { return t('readAloud.problems.unavailable'); },
  get network() { return t('readAloud.problems.network'); },
};

export const IDLE_STATE = Object.freeze({ docId: null, status: 'idle', index: 0, total: 0, item: null, charIndex: 0, charLength: 0, error: null, voice: null, waiting: false });

export class SpeechController {
  constructor({ synth, Utterance, onChange = () => {}, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (timer) => clearTimeout(timer), now = () => Date.now(), startDelayMs = 40 }) {
    this.startDelayMs = startDelayMs;
    this.synth = synth;
    this.Utterance = Utterance;
    this.onChange = onChange;
    // Plain functions (window.setTimeout called as a method of this object throws "Illegal invocation").
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.now = now;
    this.doc = null;
    this.queue = [];
    this.options = { voices: [], rate: 1, voiceFor: () => '', online: true };
    this.current = null;
    this.watchdog = null;
    this.starter = null;
    this.naturalFailed = false;
    this.state = { ...IDLE_STATE };
  }

  /** Sets the state listener; returns a function that removes it. */
  subscribe(listener) {
    this.onChange = listener;
    return () => {
      if (this.onChange === listener) this.onChange = () => {};
    };
  }

  setState(patch) {
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  /** voices, rate, voiceFor(lang) → preferred voiceURI, online */
  configure(options) {
    this.options = { ...this.options, ...options };
  }

  /** Starts reading `doc` ({ id, queue }) from `index`. */
  play(doc, index = 0) {
    if (!doc?.queue?.length) return;
    this.doc = doc;
    this.queue = doc.queue;
    this.naturalFailed = false;
    this.speak(Math.max(0, Math.min(index, this.queue.length - 1)));
    const languages = new Map(this.queue.map((item) => [item.lang, item]));
    this.synth.expect?.([...languages.values()].map((item) => this.pick(item).voice));
  }

  isActive(docId) {
    return this.state.docId === docId && this.state.status !== 'idle';
  }

  pause() {
    if (this.state.status !== 'playing') return;
    this.halt();
    this.setState({ status: 'paused', waiting: false });
  }

  resume() {
    if (this.state.status !== 'paused') return;
    this.speak(this.state.index);
  }

  stop() {
    const wasActive = this.state.status !== 'idle';
    this.halt();
    this.synth.prepare?.([]);
    this.doc = null;
    this.queue = [];
    if (wasActive || this.state.error) this.setState({ ...IDLE_STATE });
  }

  next() {
    if (this.state.status === 'idle') return;
    if (this.state.index + 1 >= this.queue.length) return this.stop();
    return this.jump(this.state.index + 1);
  }

  prev() {
    if (this.state.status === 'idle') return;
    return this.jump(Math.max(0, this.state.index - 1));
  }

  /** Next / previous section (segment), e.g. from the explanation to the key points. */
  nextSection() {
    if (this.state.status === 'idle') return;
    const segment = this.queue[this.state.index]?.segment;
    const target = this.queue.findIndex((item, i) => i > this.state.index && item.segment !== segment);
    if (target === -1) return this.stop();
    return this.jump(target);
  }

  /** New rate: applies at once (the current chunk restarts). */
  setRate(rate) {
    this.options.rate = rate;
    if (this.state.status === 'playing') this.speak(this.state.index);
  }

  /** Voice settings changed: restart the current chunk with the new voice. */
  refreshVoice() {
    if (this.state.status === 'playing') this.speak(this.state.index);
  }

  jump(index) {
    if (this.state.status === 'paused') {
      this.setState({ index, item: this.queue[index], charIndex: 0, charLength: 0 });
      return;
    }
    this.speak(index);
  }

  halt() {
    this.current = null;
    this.clearTimer(this.watchdog);
    this.clearTimer(this.starter);
    this.watchdog = null;
    this.starter = null;
    try {
      this.synth.cancel();
    } catch {
      // ignore
    }
  }

  pick(item) {
    const { voices, voiceFor, online } = this.options;
    return pickVoice(this.naturalFailed ? voices.filter((voice) => !voice.natural) : voices, item.lang, { preferredURI: voiceFor(item.lang), online });
  }

  speak(index) {
    this.halt();
    const item = this.queue[index];
    if (!item) return this.stop();
    const { voice, lang } = this.pick(item);
    const utterance = new this.Utterance(item.text);
    utterance.lang = voice?.lang || LANG_TAGS[lang] || LANG_TAGS[item.lang] || 'en-GB';
    if (voice) utterance.voice = voice;
    utterance.rate = this.options.rate;
    utterance.pitch = 1;
    utterance.volume = 1;
    this.current = utterance;
    const startedAt = this.now();
    let lastEvent = startedAt;

    utterance.onwaiting = () => {
      if (this.current === utterance) this.setState({ waiting: true });
    };
    utterance.onstart = () => {
      lastEvent = this.now();
      if (this.current === utterance && this.state.waiting) this.setState({ waiting: false });
    };
    utterance.onboundary = (event) => {
      if (this.current !== utterance) return;
      lastEvent = this.now();
      if (event.name && event.name !== 'word') return;
      const charIndex = event.charIndex ?? 0;
      const charLength = event.charLength || (item.text.slice(charIndex).match(/^[\p{L}\p{N}'’-]+/u)?.[0].length ?? 0);
      this.setState({ charIndex, charLength });
    };
    utterance.onend = () => {
      if (this.current !== utterance) return;
      this.advance(index);
    };
    utterance.onerror = (event) => {
      if (this.current !== utterance || IGNORED_ERRORS.has(event?.error)) return;
      if (event?.error === 'natural-unavailable' && this.options.voices.some((other) => !other.natural)) {
        this.naturalFailed = true;
        this.speak(index);
        return;
      }
      this.halt();
      this.setState({ status: 'idle', waiting: false, error: ERROR_TEXT[event?.error] ?? t('readAloud.problems.stopped') });
    };

    this.setState({
      docId: this.doc?.id ?? null,
      status: 'playing',
      index,
      total: this.queue.length,
      item,
      charIndex: 0,
      charLength: 0,
      error: null,
      voice: voice ? { name: voice.name, lang: voice.lang } : null,
      waiting: false,
    });
    // Chrome may drop a speak() that comes right after cancel(): start it a moment later.
    this.starter = this.setTimer(() => {
      if (this.current !== utterance) return;
      try {
        if (this.synth.paused) this.synth.resume();
        this.synth.speak(utterance);
        this.synth.prepare?.(this.queue.slice(index + 1, index + 3).map((next) => ({ text: next.text, voice: this.pick(next).voice })));
      } catch {
        this.halt();
        this.setState({ status: 'idle', error: ERROR_TEXT['synthesis-unavailable'] });
      }
    }, this.startDelayMs);

    // Watchdog: some engines never fire `end`. If nothing is speaking or pending for a while, move on.
    const expectedMs = (item.text.length / (14 * (this.options.rate || 1))) * 1000;
    const check = () => {
      if (this.current !== utterance) return;
      if (this.synth.loading) lastEvent = this.now(); // the engine has its own time limit
      const idleFor = this.now() - lastEvent;
      const silent = !this.synth.speaking && !this.synth.pending;
      if ((silent && this.now() - startedAt > 1500) || idleFor > expectedMs * 3 + 10_000) {
        this.advance(index);
        return;
      }
      this.watchdog = this.setTimer(check, 1000);
    };
    this.watchdog = this.setTimer(check, 1000);
  }

  advance(index) {
    if (this.state.status !== 'playing' || this.state.index !== index) return;
    if (index + 1 < this.queue.length) this.speak(index + 1);
    else this.stop();
  }
}
