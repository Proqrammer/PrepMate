/**
 * Speech output for the SpeechController, with the interface of `speechSynthesis` (speak, cancel, speaking …).
 * Natural voices (`voice.natural`) are made by the PrepMate server, sentence by sentence, and played with one
 * <audio> element; every other voice goes to the browser's own speech. Dependencies are injected (node:test).
 */

/** What the controller fills in; the browser's own utterance is only made for browser voices. */
export class SpeechItem {
  constructor(text) {
    this.text = text;
  }
}

const KEEP_READY = 12;
const WAITING_AFTER_MS = 250;
const WORD_TICK_MS = 50;

export class SpeechEngine {
  /** load(voiceId, text, { signal }) → Promise<Blob>; timeWords(blob, text) → [{ charIndex, charLength, start }]; warm(voiceIds): these voices will be needed */
  constructor({ synth = null, Utterance = null, audio, load, timeWords = async () => [], warm = () => {}, createUrl, revokeUrl, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (timer) => clearTimeout(timer) }) {
    Object.assign(this, { synth, Utterance, audio, load, timeWords, warm, createUrl, revokeUrl, setTimer, clearTimer });
    this.active = null; // the natural sentence that is loading or playing
    this.native = null; // referenced, or Chrome may garbage-collect it
    this.sounds = new Map(); // key → { ready, url, abort, promise }, oldest first
  }

  /** The server is still making the sentence that should be heard now. */
  get loading() {
    return Boolean(this.active?.loading);
  }

  get speaking() {
    return this.active ? true : Boolean(this.synth?.speaking);
  }

  get pending() {
    return this.active ? false : Boolean(this.synth?.pending);
  }

  get paused() {
    return this.active ? false : Boolean(this.synth?.paused);
  }

  resume() {
    this.synth?.resume();
  }

  cancel() {
    if (this.active) {
      this.clearTimer(this.active.timer);
      this.active = null;
      this.audio.pause();
    }
    this.native = null;
    this.synth?.cancel();
  }

  speak(item) {
    if (item.voice?.natural) this.speakNatural(item);
    else this.speakNative(item);
  }

  speakNative(item) {
    if (!this.synth || !this.Utterance) {
      item.onerror?.({ error: 'synthesis-unavailable' });
      return;
    }
    const native = new this.Utterance(item.text);
    native.lang = item.lang;
    if (item.voice) native.voice = item.voice;
    native.rate = item.rate;
    for (const name of ['onstart', 'onboundary', 'onend', 'onerror']) native[name] = (event) => item[name]?.(event);
    this.native = native;
    this.synth.speak(native);
  }

  async speakNatural(item) {
    const turn = { key: keyOf(item), loading: true };
    this.active = turn;
    turn.timer = this.setTimer(() => {
      if (this.active === turn && turn.loading) item.onwaiting?.();
    }, WAITING_AFTER_MS);
    const finish = (name, event) => {
      if (this.active !== turn) return;
      this.clearTimer(turn.timer);
      this.active = null;
      item[name]?.(event);
    };
    try {
      const url = await this.soundOf(item);
      if (this.active !== turn) return;
      const { audio } = this;
      audio.onended = () => finish('onend');
      audio.onerror = () => finish('onerror', { error: 'natural-unavailable' });
      audio.src = url;
      // The pitch stays the same (preservesPitch is on by default). A new src resets playbackRate to the default.
      audio.defaultPlaybackRate = item.rate;
      audio.playbackRate = item.rate;
      await audio.play();
      if (this.active !== turn) return;
      turn.loading = false;
      item.onstart?.();
      this.followWords(item, turn);
    } catch (error) {
      finish('onerror', { error: error?.name === 'NotAllowedError' ? 'not-allowed' : 'natural-unavailable' });
    }
  }

  /** Tells the controller which word is heard; the times are those of the sound, whatever the speed. */
  followWords(item, turn) {
    const words = this.sounds.get(turn.key)?.words ?? [];
    let shown = -1;
    const tick = () => {
      if (this.active !== turn) return;
      const at = this.audio.currentTime;
      const index = words.findLastIndex((word) => word.start <= at + WORD_TICK_MS / 2000);
      if (index !== shown && index >= 0) {
        shown = index;
        item.onboundary?.({ name: 'word', charIndex: words[index].charIndex, charLength: words[index].charLength });
      }
      turn.timer = this.setTimer(tick, WORD_TICK_MS);
    };
    if (words.length) tick();
  }

  /** Voices whose model loads slowly get ready while earlier sentences are read. */
  expect(voices) {
    const slow = [...new Set(voices.filter((voice) => voice?.slowStart).map((voice) => voice.id))];
    if (slow.length) this.warm(slow);
  }

  /** Makes the next sentences in advance, so there is no gap; drops requests nobody needs any more. */
  prepare(items) {
    const natural = items.filter((item) => item.voice?.natural);
    const wanted = new Set([this.active?.key, ...natural.map(keyOf)]);
    for (const [key, sound] of this.sounds) {
      if (sound.ready || wanted.has(key)) continue;
      this.sounds.delete(key);
      sound.abort.abort();
    }
    for (const item of natural) this.soundOf(item).catch(() => {});
  }

  soundOf(item) {
    const key = keyOf(item);
    const known = this.sounds.get(key);
    if (known) {
      this.sounds.delete(key); // back to the end: used most recently
      this.sounds.set(key, known);
      return known.promise;
    }
    const abort = new AbortController();
    const request = () => this.load(item.voice.id, item.text, { signal: abort.signal });
    const sound = { ready: false, url: null, abort };
    sound.promise = request()
      .catch((error) => {
        if (abort.signal.aborted) throw error;
        return request(); // one more try
      })
      .then(async (blob) => {
        sound.words = await this.timeWords(blob, item.text).catch(() => []);
        sound.url = this.createUrl(blob);
        sound.ready = true;
        this.tidy();
        return sound.url;
      })
      .catch((error) => {
        if (this.sounds.get(key) === sound) this.sounds.delete(key);
        throw error;
      });
    this.sounds.set(key, sound);
    return sound.promise;
  }

  tidy() {
    const ready = [...this.sounds].filter(([key, sound]) => sound.ready && key !== this.active?.key);
    for (const [key, sound] of ready.slice(0, Math.max(0, ready.length - KEEP_READY))) {
      this.sounds.delete(key);
      this.revokeUrl(sound.url);
    }
  }
}

function keyOf(item) {
  return `${item.voice.id}|${item.text}`;
}
