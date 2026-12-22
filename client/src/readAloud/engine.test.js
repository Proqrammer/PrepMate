import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SpeechController } from './controller.js';
import { SpeechEngine, SpeechItem } from './engine.js';
import { describeVoice, fallbackNote, naturalVoices, pickVoice, voicesFor } from './voices.js';
import { loadLanguage } from '../i18n/core.js';

await loadLanguage('en');

const NATURAL = naturalVoices([
  { id: 'en-heart', name: 'Heart', lang: 'en-US' },
  { id: 'en-bella', name: 'Bella', lang: 'en-US' },
  { id: 'az-sofia', name: 'Sofia', lang: 'az-AZ', respelled: true },
  { id: 'lt-ruta', name: 'Rūta', lang: 'lt-LT', slowStart: true },
]);
const TOLGA = { name: 'Microsoft Tolga', lang: 'tr-TR', voiceURI: 'tolga', localService: true, default: true };
const settle = () => new Promise((resolve) => setImmediate(resolve));

function setup({ voices = [...NATURAL, TOLGA], load } = {}) {
  const requests = [];
  const warmed = [];
  const native = [];
  const revoked = [];
  const timers = [];
  let clock = 0;
  const audio = {
    played: [],
    paused: true,
    async play() {
      this.paused = false;
      this.played.push({ src: this.src, rate: this.playbackRate });
    },
    pause() {
      this.paused = true;
    },
  };
  const engine = new SpeechEngine({
    synth: { speaking: false, pending: false, paused: false, cancel() {}, resume() {}, speak: (utterance) => native.push(utterance) },
    Utterance: SpeechItem,
    audio,
    load: (voiceId, text, { signal }) => {
      requests.push({ voiceId, text, signal });
      return load ? load(voiceId, text, signal) : Promise.resolve(`${voiceId}:${text}`);
    },
    warm: (voiceIds) => warmed.push(voiceIds),
    createUrl: (blob) => `blob:${blob}`,
    revokeUrl: (url) => revoked.push(url),
    setTimer: (fn, ms) => timers[timers.push({ fn, at: clock + ms }) - 1],
    clearTimer: (timer) => timer && Object.assign(timer, { cleared: true }),
  });
  const controller = new SpeechController({
    synth: engine,
    Utterance: SpeechItem,
    setTimer: engine.setTimer,
    clearTimer: engine.clearTimer,
    now: () => clock,
  });
  controller.configure({ voices, rate: 1 });
  const tick = async (ms = 50) => {
    clock += ms;
    for (const timer of timers.filter((one) => !one.cleared && one.at <= clock)) {
      timer.cleared = true;
      timer.fn();
    }
    await settle();
  };
  const finish = async () => {
    audio.onended();
    await tick();
  };
  return { audio, controller, engine, finish, native, requests, revoked, tick, warmed };
}
const doc = (texts, lang = 'en') => ({ id: 'doc', queue: texts.map((text) => ({ segment: 0, segmentId: 's', label: 'One', text, lang })) });

describe('natural voices in the voice list', () => {
  it('come first, in the order of the server, but only while the server can be reached', () => {
    const windows = { name: 'Aria Natural', lang: 'en-US', voiceURI: 'aria', localService: true, default: true };
    const voices = [windows, ...NATURAL];
    assert.deepEqual(voicesFor(voices, 'en').map((voice) => voice.name), ['Heart', 'Bella', 'Aria Natural']);
    assert.equal(pickVoice(voices, 'en').voice.voiceURI, 'natural:en-heart');
    assert.equal(pickVoice(voices, 'en', { preferredURI: 'aria' }).voice.name, 'Aria Natural');
    assert.equal(pickVoice(voices, 'en', { online: false }).voice.name, 'Aria Natural');
    assert.equal(describeVoice(NATURAL[0]), 'Heart (en-US) · natural');
  });

  it('say when a Turkish voice reads Azerbaijani, but not for a real Azerbaijani voice', () => {
    const aysel = naturalVoices([{ id: 'az-aysel', name: 'Aysel', lang: 'az-AZ', respelled: false }]);
    assert.equal(fallbackNote('az', pickVoice(aysel, 'az')), '');
    assert.match(fallbackNote('az', pickVoice(NATURAL, 'az')), /Turkish/);
    assert.equal(fallbackNote('en', pickVoice(NATURAL, 'en')), '');
  });
});

describe('SpeechEngine with the SpeechController', () => {
  it('announces a voice that loads slowly when reading starts', async () => {
    const { controller, tick, warmed } = setup();
    controller.play(doc(['One.']));
    const mixed = doc(['One.', 'Two.', 'Trys.', 'Keturi.']);
    mixed.queue[2].lang = 'lt';
    mixed.queue[3].lang = 'lt';
    controller.play(mixed);
    await tick();
    assert.deepEqual(warmed, [['lt-ruta']]);
  });

  it('plays sentence after sentence and prepares the next two', async () => {
    const { audio, controller, finish, requests, tick } = setup();
    controller.configure({ rate: 1.25 });
    controller.play(doc(['One.', 'Two.', 'Three.', 'Four.']));
    await tick();
    assert.deepEqual(requests.map((request) => request.text), ['One.', 'Two.', 'Three.']);
    assert.deepEqual(audio.played, [{ src: 'blob:en-heart:One.', rate: 1.25 }]);
    assert.equal(controller.state.voice.name, 'Heart');
    await finish();
    await finish();
    await finish();
    await finish();
    assert.deepEqual(audio.played.map((sound) => sound.src.split(':').at(-1)), ['One.', 'Two.', 'Three.', 'Four.']);
    assert.equal(requests.length, 4, 'every sentence is made once');
    assert.equal(controller.state.status, 'idle');
  });

  it('shows that the voice is being prepared and does not skip a slow sentence', async () => {
    let answer;
    const { audio, controller, tick } = setup({ load: () => new Promise((resolve) => (answer ??= resolve)) });
    controller.play(doc(['Slow.', 'Next.']));
    await tick();
    assert.equal(controller.state.waiting, false);
    await tick(300);
    assert.equal(controller.state.waiting, true);
    for (let i = 0; i < 30; i += 1) await tick(1000);
    assert.equal(controller.state.index, 0);
    answer('slow');
    await tick();
    assert.deepEqual([controller.state.waiting, audio.played.length], [false, 1]);
  });

  it('pauses, resumes the same sentence without a new request, and stops', async () => {
    const { audio, controller, requests, tick } = setup();
    controller.play(doc(['One.', 'Two.']));
    await tick();
    controller.pause();
    assert.deepEqual([audio.paused, controller.state.status], [true, 'paused']);
    controller.resume();
    await tick();
    assert.deepEqual([audio.played.length, requests.length], [2, 2]);
    controller.stop();
    assert.deepEqual([audio.paused, controller.state.status], [true, 'idle']);
  });

  it('cancels requests nobody needs after skipping or stopping', async () => {
    const { controller, requests, tick } = setup({ load: () => new Promise(() => {}) });
    controller.play(doc(['1.', '2.', '3.', '4.', '5.', '6.']));
    await tick();
    controller.jump(3);
    await tick();
    const waiting = () => requests.filter((request) => !request.signal.aborted).map((request) => request.text);
    assert.deepEqual(waiting(), ['4.', '5.', '6.']);
    controller.stop();
    assert.deepEqual(waiting(), []);
  });

  it('tries twice, then goes on with the browser voice', async () => {
    const { controller, native, requests, tick } = setup({ load: () => Promise.reject(new Error('503')) });
    controller.play(doc(['One.']));
    await tick();
    await tick();
    assert.equal(requests.length, 2);
    assert.deepEqual([native.length, native[0].voice.name, controller.state.status], [1, 'Microsoft Tolga', 'playing']);
  });

  it('reports a problem when there is no other voice, or when the browser blocks the sound', async () => {
    const broken = setup({ voices: NATURAL, load: () => Promise.reject(new Error('503')) });
    broken.controller.play(doc(['One.']));
    await broken.tick();
    await broken.tick();
    assert.equal(broken.controller.state.status, 'idle');
    assert.match(broken.controller.state.error, /not available/);

    const blocked = setup();
    blocked.audio.play = () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    blocked.controller.play(doc(['One.']));
    await blocked.tick();
    assert.match(blocked.controller.state.error, /blocked/);
  });

  it('gives the memory of old sentences back', async () => {
    const { controller, finish, revoked, tick } = setup();
    controller.play(doc(Array.from({ length: 20 }, (_, i) => `${i}.`)));
    await tick();
    for (let i = 0; i < 19; i += 1) await finish();
    assert.ok(revoked.length >= 6, `${revoked.length} released`);
  });
});
