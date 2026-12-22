import './helpers/setEnv.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createCanvas } from '@napi-rs/canvas';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prepmate-answers-'));
process.env.VOICES_DIR = root; // no speech model here
process.env.AI_MODE = 'hybrid';
const { isPicture, isSound, readPhotoAnswer, textOfPhoto, textOfRecording, withoutLoops } = await import('../../src/services/recall/answerInput.js');
const { __resetForTests, __setBaseUrlForTests } = await import('../../src/services/ai/providers/ollama.js');
const { invalidateLocalAiStatus } = await import('../../src/services/localAi/status.js');

/** A page as a photo shows it: uneven light, the lines of the paper and, if wanted, some pen strokes. */
const page = ({ strokes = 0, grid = false } = {}) => {
  const canvas = createCanvas(900, 1200);
  const pen = canvas.getContext('2d');
  const light = pen.createLinearGradient(0, 0, 900, 1200);
  light.addColorStop(0, '#fbf8ee');
  light.addColorStop(1, '#a8a294');
  pen.fillStyle = light;
  pen.fillRect(0, 0, 900, 1200);
  const line = (...points) => {
    pen.beginPath();
    points.forEach(([x, y]) => pen.lineTo(x, y));
    pen.stroke();
  };
  pen.strokeStyle = '#7f97c4';
  pen.lineWidth = 2;
  for (let y = 60; y < 1200; y += 60) line([0, y], [900, y]);
  for (let x = 60; grid && x < 900; x += 60) line([x, 0], [x, 1200]);
  pen.strokeStyle = '#24356f';
  pen.lineWidth = 4;
  for (let n = 0; n < strokes; n += 1) {
    const [x, y] = [90 + (n % 12) * 50, 90 + Math.floor(n / 12) * 60];
    line([x, y], [x + 8, y - 22], [x + 16, y], [x + 24, y - 14]);
  }
  return canvas.toBuffer('image/jpeg', 88);
};
const JPEG = page({ strokes: 30 });
const file = (name, content) => {
  const target = path.join(root, name);
  fs.writeFileSync(target, content);
  return target;
};

/** A small Ollama: `state.words` is what it sees first, `state.text` what it reads. */
const state = { capabilities: ['completion', 'vision'], words: 'many', text: 'Plants make sugar.', asked: 0 };
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (part) => {
    body += part;
  });
  req.on('end', () => {
    const answer = () => {
      if (req.url === '/api/version') return { version: '1' };
      if (req.url === '/api/tags') return { models: [{ name: 'gemma3:4b' }] };
      if (req.url === '/api/show') return { capabilities: state.capabilities };
      const { messages, format } = JSON.parse(body);
      assert.equal(messages[0].images[0], JPEG.toString('base64'));
      state.asked += 1;
      return { message: { content: JSON.stringify(format.properties.words ? { picture: 'A page.', words: state.words } : { text: state.text }) } };
    };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(answer()));
  });
});

describe('answers that are spoken or on paper', () => {
  before(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    __setBaseUrlForTests(`http://127.0.0.1:${server.address().port}`);
  });
  after(() => {
    __setBaseUrlForTests(null);
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const fresh = () => {
    __resetForTests();
    invalidateLocalAiStatus();
    state.asked = 0;
  };

  it('knows recordings and pictures by their content', () => {
    assert.ok(isSound(Buffer.from('1a45dfa3', 'hex')));
    assert.ok(isSound(Buffer.from('OggS....')));
    assert.ok(isSound(Buffer.from('\0\0\0 ftypmp42')));
    assert.ok(isSound(Buffer.from('RIFF....WAVEfmt ')));
    assert.ok(!isSound(Buffer.from('#EXTM3U\nfile:///c:/secret')));
    assert.ok(isPicture(JPEG));
    assert.ok(!isPicture(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">')));
  });

  it('reads the handwriting', async () => {
    fresh();
    assert.equal(await textOfPhoto(file('page.jpg', JPEG)), 'Plants make sugar.');
    assert.equal(state.asked, 2);
  });

  it('does not ask for the text of a picture without words, because it would be invented', async () => {
    fresh();
    state.words = 'none';
    await assert.rejects(textOfPhoto(file('sky.jpg', JPEG)), { code: 'NO_WRITING' });
    assert.equal(state.asked, 1);
    state.words = 'many';
  });

  it('finds an empty sheet without asking the model', async () => {
    fresh();
    for (const empty of [page(), page({ grid: true })]) await assert.rejects(textOfPhoto(file('empty.jpg', empty)), { code: 'NO_WRITING' });
    assert.equal(state.asked, 0);
  });

  it('refuses a picture that is broken or far too big', async () => {
    const big = Buffer.from(JPEG);
    const at = big.indexOf(Buffer.from([0xff, 0xc0]));
    big.writeUInt16BE(60_000, at + 5);
    big.writeUInt16BE(60_000, at + 7);
    assert.ok(!isPicture(big));
    await assert.rejects(textOfPhoto(file('cut.jpg', JPEG.subarray(0, 700))), (error) => ['NOT_A_PICTURE', 'NO_WRITING'].includes(error.code));
  });

  it('says so when the model cannot see, and refuses other files', async () => {
    fresh();
    state.capabilities = ['completion'];
    await assert.rejects(textOfPhoto(file('page.jpg', JPEG)), { code: 'PHOTO_UNAVAILABLE' });
    await assert.rejects(textOfPhoto(file('list.jpg', '#EXTM3U')), { code: 'NOT_A_PICTURE' });
    await assert.rejects(textOfRecording(file('list.webm', '#EXTM3U')), { code: 'NOT_A_RECORDING' });
    await assert.rejects(textOfRecording(file('talk.webm', Buffer.from('1a45dfa3', 'hex'))), { code: 'VOICE_UNAVAILABLE' });
  });

  it('keeps what was read when the answer is cut off, and drops endless repetitions', () => {
    assert.equal(readPhotoAnswer('{"text": "One\\nTwo \\"three'), 'One\nTwo "three');
    assert.equal(readPhotoAnswer('nothing'), '');
    assert.equal(withoutLoops('A line of text\nA line of text\n\n\n\nEnd'), 'A line of text\n\nEnd');
    assert.equal(withoutLoops('Oxygen is released. '.repeat(30)), 'Oxygen is released.');
  });
});
