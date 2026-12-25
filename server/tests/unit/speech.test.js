/** Natural read-aloud voices: text, audio, queue and API with a fake worker (no models, no database). */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.VOICES_DIR = path.join(os.tmpdir(), 'prepmate-no-voices');

const { default: jwt } = await import('jsonwebtoken');
const { default: request } = await import('supertest');
const { env } = await import('../../src/config/env.js');
const { app } = await import('../../src/app.js');
const { finishAudio, levelVolume, trimSilence } = await import('../../src/services/speech/audio.js');
const { MODEL_FILES, VOICES } = await import('../../src/services/speech/catalog.js');
const { supertonicText } = await import('../../src/services/speech/text.js');
const { Lane } = await import('../../src/services/speech/lane.js');
const speech = await import('../../src/services/speech/speech.service.js');

const token = (id) => `Bearer ${jwt.sign({ type: 'access', at: Date.now() }, env.JWT_ACCESS_SECRET, { subject: id, algorithm: 'HS256' })}`;
const post = (body, user = 'a'.repeat(24)) => request(app).post('/api/v1/speech').set('Authorization', token(user)).send(body);

class FakeWorker extends EventEmitter {
  jobs = [];
  postMessage(job) {
    this.jobs.push(job);
    this.onJob?.(job);
  }
  answer(job, more = { wav: new Uint8Array([1, 2, 3]) }) {
    setImmediate(() => this.emit('message', { id: job.id, ...more }));
  }
  /** For a helper that announces when its model is loaded. */
  soonReady() {
    setImmediate(() => this.emit('ready'));
    return this;
  }
  async terminate() {
    this.terminated = true;
  }
}

describe('speech text and audio', () => {
  it('prepares the text for the model and respells Azerbaijani for the Turkish voice', () => {
    assert.equal(supertonicText('Vadyba – „procesas“ 🙂 , taip', 'lt'), '<lt>Vadyba - "procesas", taip.</lt>');
    assert.equal(supertonicText('Xəzər və Qax.', 'az').normalize('NFC'), '<tr>Hezer ve Gah.</tr>');
    assert.ok(!supertonicText('a <b> c', 'tr').includes('<b>'));
    assert.equal(supertonicText('Sistem [3] açıkdır [2, 5].', 'tr').normalize('NFC'), '<tr>Sistem açıkdır.</tr>');
  });

  it('cuts silence, levels the volume and writes a valid WAV', () => {
    const rate = 1000;
    const samples = new Float32Array(3000);
    for (let i = 1000; i < 2000; i += 1) samples[i] = 0.02 * (i % 2 ? 1 : -1);
    const trimmed = trimSilence(samples, rate);
    assert.equal(trimmed.length, 50 + 1000 + 280);
    const peak = levelVolume(trimmed).reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    assert.ok(Math.abs(peak - 0.1) < 0.001, String(peak));
    assert.ok(levelVolume(Float32Array.from([1, 0.011, 0.011, 0.011])).every((value) => Math.abs(value) <= 0.951));
    const wav = finishAudio(samples, rate);
    assert.equal(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 12), 'RIFFWAVE');
    assert.equal(wav.readUInt32LE(24), rate);
    assert.equal(wav.length, 44 + trimmed.length * 2);
    assert.equal(finishAudio(new Float32Array(100), rate).length, 44, 'only silence');
  });

  it('every voice has model files, and every language has a voice', () => {
    assert.ok(VOICES.every((voice) => MODEL_FILES[voice.engine] || VOICES.find((other) => other.id === voice.fallback)?.lang === voice.lang));
    assert.deepEqual([...new Set(VOICES.map((voice) => voice.lang.slice(0, 2)))].sort(), ['az', 'en', 'lt', 'ru', 'tr']);
    assert.ok(Object.values(MODEL_FILES).flat().every((file) => /^[a-f\d]{64}$/.test(file.sha256) && file.url.startsWith('https://huggingface.co/')));
  });
});

describe('speech API', () => {
  it('without the model files: no voices, 503', async () => {
    const { body } = await request(app).get('/api/v1/speech/voices').set('Authorization', token('u')).expect(200);
    assert.deepEqual(body.voices, []);
    await post({ text: 'Hi', voiceId: 'en-heart' }).expect(503);
  });

  it('needs a login and checks the input', async () => {
    const worker = new FakeWorker();
    worker.onJob = (job) => worker.answer(job);
    await speech.__setWorkerForTests(() => worker);
    await request(app).get('/api/v1/speech/voices').expect(401);
    await request(app).post('/api/v1/speech').send({ text: 'Hi', voiceId: 'en-heart' }).expect(401);
    await post({ text: ' ', voiceId: 'en-heart' }).expect(400);
    await post({ text: 'x'.repeat(601), voiceId: 'en-heart' }).expect(400);
    await post({ text: 'Hi', voiceId: 'nobody' }).expect(404);
    assert.equal(worker.jobs.length, 0);
  });

  it('returns WAV and makes the same sentence only once', async () => {
    const worker = new FakeWorker();
    worker.onJob = (job) => worker.answer(job);
    await speech.__setWorkerForTests(() => worker);
    const { body } = await request(app).get('/api/v1/speech/voices').set('Authorization', token('u')).expect(200);
    assert.equal(body.voices[0].id, 'en-heart');
    assert.deepEqual(Object.keys(body.voices[0]), ['id', 'name', 'lang', 'gender', 'respelled', 'slowStart']);
    const az = body.voices.filter((voice) => voice.lang === 'az-AZ');
    assert.deepEqual(az.map((voice) => voice.id), ['az-aysel', 'az-elvin', 'az-sofia', 'az-daniel']);
    for (const lang of ['tr-TR', 'az-AZ']) {
      assert.equal(body.voices.find((voice) => voice.lang === lang).slowStart, true, 'the studio voice is the default');
    }
    for (let i = 0; i < 2; i += 1) {
      const res = await post({ text: 'Hello.', voiceId: 'en-heart' }).expect(200).expect('Content-Type', /audio\/wav/);
      assert.deepEqual([...res.body], [1, 2, 3]);
    }
    assert.equal(worker.jobs.length, 1);
    assert.equal(worker.jobs[0].voice.model, 'af_heart');
  });

  it('works one sentence at a time, limits the queue and drops cancelled sentences', async () => {
    const worker = new FakeWorker();
    await speech.__setWorkerForTests(() => worker);
    const abort = new AbortController();
    const say = (text, options) => speech.speak('ann', { text, voiceId: 'tr-sofia' }, options);
    const first = say('1');
    const cancelled = say('2', { signal: abort.signal });
    const rest = ['3', '4', '5', '6', '7'].map((text) => say(text));
    await assert.rejects(say('8'), { statusCode: 429 });
    abort.abort();
    await assert.rejects(cancelled, { statusCode: 503 });
    assert.deepEqual(worker.jobs.map((job) => job.text), ['1']);
    worker.onJob = (job) => worker.answer(job);
    worker.answer(worker.jobs[0]);
    await Promise.all([first, ...rest]);
    assert.deepEqual(worker.jobs.map((job) => job.text), ['1', '3', '4', '5', '6', '7']);
  });

  it('a native voice has its own helper; if it fails, the reserve voice reads', async () => {
    const onnx = new FakeWorker();
    const omni = new FakeWorker();
    onnx.onJob = (job) => onnx.answer(job);
    await speech.__setWorkerForTests(() => onnx, () => omni.soonReady());
    const say = (text) => speech.speak('ann', { text, voiceId: 'az-aysel' });
    const good = say('Bir.');
    await new Promise((resolve) => setTimeout(resolve, 10));
    omni.answer(omni.jobs[0], { wav: new Uint8Array([9]) });
    assert.deepEqual([...(await good)], [9]);
    const failed = say('İki.');
    await new Promise((resolve) => setTimeout(resolve, 10));
    omni.answer(omni.jobs[1], { error: 'out of memory' });
    assert.equal((await failed).length, 3);
    const crashed = say('Üç.');
    await new Promise((resolve) => setTimeout(resolve, 10));
    omni.emit('exit', '1: no graphics card');
    assert.equal((await crashed).length, 3);
    assert.equal((await say('Dörd.')).length, 3);
    assert.equal(omni.jobs.length, 3, 'a crashed helper rests for a while');
    assert.deepEqual(onnx.jobs.map((job) => job.voice.id), ['az-sofia', 'az-sofia', 'az-sofia']);
  });

  it('while a model loads: sentences wait a little, then another voice reads and the loading goes on', async () => {
    const worker = new FakeWorker();
    worker.onJob = (job) => worker.answer(job);
    const lane = new Lane('test', () => worker, { patienceMs: 30 });
    const say = (text) => lane.add({ userId: 'ann', text, voice: { id: 'v' } });
    const results = await Promise.allSettled([say('1'), say('2')]);
    assert.deepEqual(results.map((result) => result.reason?.message), ['still loading', 'still loading']);
    assert.equal(lane.resting, true);
    assert.equal(worker.terminated, undefined);
    assert.equal(worker.jobs.length, 0, 'nothing is sent before the model is ready');
    worker.emit('ready');
    assert.equal(lane.resting, false);
    assert.equal((await say('3')).length, 3);
    await lane.stop();
  });

  it('a slow start: the reserve voice has the sentence ready when the waiting ends, and makes it once', async () => {
    const onnx = new FakeWorker();
    onnx.onJob = (job) => onnx.answer(job);
    await speech.__setWorkerForTests(() => onnx, () => new FakeWorker(), { patienceMs: 120, reserveMs: 20 });
    const waiting = speech.speak('ann', { text: 'Salam.', voiceId: 'az-aysel' });
    await new Promise((resolve) => setTimeout(resolve, 70));
    assert.deepEqual(onnx.jobs.map((job) => job.voice.id), ['az-sofia'], 'made before the waiting ends');
    assert.equal((await waiting).length, 3);
    assert.equal(onnx.jobs.length, 1);
    await speech.__setWorkerForTests(() => new FakeWorker());
  });

  it('an MP3 waits for the studio voice; reading aloud does not', async () => {
    const onnx = new FakeWorker();
    onnx.onJob = (job) => onnx.answer(job);
    const studio = new FakeWorker();
    studio.onJob = (job) => studio.answer(job, { wav: new Uint8Array([9]) });
    await speech.__setWorkerForTests(() => onnx, () => studio);
    assert.equal((await speech.speak('ann', { text: 'Salam.', voiceId: 'az-aysel' })).length, 3, 'read by the reserve voice');
    let ready = false;
    const waiting = speech.untilReady(['az-aysel']).then(() => (ready = true));
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(ready, false);
    studio.emit('ready');
    await waiting;
    assert.deepEqual([...(await speech.speak('ann', { text: 'Salam.', voiceId: 'az-aysel' }))], [9]);
    await speech.untilReady(['en-heart', 'nobody']);
    await speech.__setWorkerForTests(() => new FakeWorker());
  });

  it('a helper that cannot start refuses every waiting sentence at once', async () => {
    let started = 0;
    const lane = new Lane('test', () => {
      started += 1;
      const worker = new FakeWorker();
      setImmediate(() => worker.emit('exit', '1: no graphics card'));
      return worker;
    }, { patienceMs: 5000 });
    const results = await Promise.allSettled(['1', '2'].map((text) => lane.add({ userId: 'ann', text, voice: { id: 'v' } })));
    assert.deepEqual(results.map((result) => result.status), ['rejected', 'rejected']);
    assert.equal(started, 1);
    assert.equal(lane.resting, true);
    await lane.stop();
  });

  it('loads a slow model in advance, only for its own voices', async () => {
    let started = 0;
    await speech.__setWorkerForTests(() => new FakeWorker(), () => {
      started += 1;
      return new FakeWorker();
    });
    const warm = (voiceIds) => request(app).post('/api/v1/speech/warm').set('Authorization', token('u')).send({ voiceIds });
    await warm(['en-heart', 'lt-ruta', 'nobody']).expect(204);
    assert.equal(started, 0);
    await warm(['az-aysel', 'tr-elif']).expect(204);
    await warm(['az-aysel']).expect(204);
    assert.equal(started, 1);
    await warm('az-aysel').expect(400);
    await speech.__setWorkerForTests(() => new FakeWorker());
  });

  it('survives an error and a crash: the next sentence gets a new worker', async () => {
    const workers = [];
    await speech.__setWorkerForTests(() => workers[workers.push(new FakeWorker()) - 1]);
    const failed = speech.speak('ann', { text: 'bad', voiceId: 'en-heart' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    workers[0].answer(workers[0].jobs[0], { error: 'model error' });
    await assert.rejects(failed, { statusCode: 503 });
    const crashed = speech.speak('ann', { text: 'crash', voiceId: 'en-heart' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    workers[0].emit('error', new Error('out of memory'));
    await assert.rejects(crashed, { statusCode: 503 });
    assert.equal(workers[0].terminated, true);
    const next = speech.speak('ann', { text: 'fine', voiceId: 'en-heart' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    workers[1].answer(workers[1].jobs[0]);
    assert.equal((await next).length, 3);
  });
});
