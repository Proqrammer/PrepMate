import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { after, describe, test } from 'node:test';

// The settings are read once, when env.js is loaded.
const root = mkdtempSync(path.join(os.tmpdir(), 'prepmate-voices-'));
process.env.VOICES_DIR = root;
process.env.UPLOAD_DIR = path.join(root, 'tmp');
const { runHelper, transcribeRecording } = await import('../../src/services/lecture/transcribe.js');
const { kindForFile } = await import('../../src/services/parsers/index.js');
const { omniPaths } = await import('../../src/services/speech/omnivoice/process.js');
const { __mp3ForTests, cancelMp3, getMp3, mp3File, startMp3 } = await import('../../src/services/speech/mp3.service.js');

/** A process that only exists in this test. */
const fakeChild = () => {
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), exitCode: null, killed: false });
  child.kill = () => {
    child.killed = true;
  };
  return child;
};

after(() => rmSync(root, { recursive: true, force: true }));

describe('lecture recordings', () => {
  test('sound files are materials', () => {
    assert.equal(kindForFile('Lecture 3.M4A'), 'audio');
    assert.equal(kindForFile('film.mp4'), null);
  });

  test('reports minutes and returns the text', async () => {
    const child = fakeChild();
    const progress = [];
    const result = runHelper(() => child, { onProgress: (p) => progress.push(p) });
    child.stdout.write('{"total": 600}\n{"done": 300}\n{"text": "Hello", "language": "en"}\n');
    assert.deepEqual(await result, { text: 'Hello', language: 'en' });
    assert.deepEqual(progress, [{ done: 0, total: 10 }, { done: 5, total: 10 }]);
    assert.ok(child.killed);
  });

  test('ends with a crash, an error, silence or a deleted file', async () => {
    const crashed = fakeChild();
    const crash = runHelper(() => crashed);
    crashed.emit('close', 1);
    await assert.rejects(crash, /ended \(1\)/);

    const failing = fakeChild();
    const failure = runHelper(() => failing);
    failing.stdout.write('{"error": "no sound in the file"}\n');
    await assert.rejects(failure, /no sound/);

    await assert.rejects(runHelper(fakeChild, { silenceMs: 5 }), /stopped answering/);

    const abort = new AbortController();
    const child = fakeChild();
    const cancelled = runHelper(() => child, { signal: abort.signal });
    abort.abort(new Error('deleted'));
    await assert.rejects(cancelled, /deleted/);
    assert.ok(child.killed);
  });

  test('says when the speech model is missing', async () => {
    await assert.rejects(transcribeRecording('x.mp3'), { statusCode: 422, message: /not installed/ });
  });
});

describe('MP3 of a text', () => {
  const parts = [{ voiceId: 'a', text: 'One.' }, { voiceId: 'a', text: 'Two.' }];
  const wait = async (user) => __mp3ForTests.finished(user);

  test('needs the Python of the voices', async () => {
    await assert.rejects(startMp3('u', parts), { statusCode: 503 });
    const { python } = omniPaths(root);
    mkdirSync(path.dirname(python), { recursive: true });
    writeFileSync(python, '');
  });

  test('sends the sentences in order; only the owner gets the file', async () => {
    const child = fakeChild();
    const bytes = [];
    child.stdin.on('data', (data) => bytes.push(data));
    child.stdin.on('end', () => child.emit('close', 0));
    __mp3ForTests.setTools({ startEncoder: () => child, speak: async (user, part) => Buffer.from(`${user}${part.text}`) });
    const job = await startMp3('u', parts);
    assert.deepEqual([job.total, job.status], [2, 'running']);
    assert.throws(() => mp3File('u', job.id), { statusCode: 404 });
    await wait('u');
    assert.deepEqual(getMp3('u', job.id), { id: job.id, done: 2, total: 2, status: 'ready' });
    const sent = Buffer.concat(bytes);
    assert.equal(sent.readUInt32LE(0), 'u:mp3One.'.length);
    assert.match(sent.toString(), /One\.[\s\S]*Two\./);
    assert.ok(mp3File('u', job.id).endsWith(`${job.id}.mp3`));
    assert.throws(() => getMp3('other', job.id), { statusCode: 404 });
  });

  test('can be cancelled, and a failed one says so', async () => {
    let release;
    __mp3ForTests.setTools({ startEncoder: fakeChild, speak: () => new Promise((resolve) => (release = () => resolve(Buffer.from('x')))) });
    const job = await startMp3('u', parts);
    const finished = wait('u');
    while (!release) await new Promise((resolve) => setImmediate(resolve));
    await cancelMp3('u', job.id);
    release();
    await finished;
    assert.throws(() => getMp3('u', job.id), { statusCode: 404 });

    __mp3ForTests.setTools({ speak: async () => { throw new Error('no voice'); } });
    const failed = await startMp3('u', parts);
    await wait('u');
    assert.equal(getMp3('u', failed.id).status, 'failed');
  });
});
