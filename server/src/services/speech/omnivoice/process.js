/** The OmniVoice helper process (worker.py) with the interface of a worker thread: postMessage, terminate, events. */
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { finishAudio } from '../audio.js';
import { plainText } from '../text.js';

const SCRIPT = fileURLToPath(new URL('./worker.py', import.meta.url));

export const omniPaths = (voicesDir) => {
  const home = path.join(voicesDir, 'omnivoice');
  return { python: path.join(home, 'env', 'Scripts', 'python.exe'), model: path.join(home, 'model') };
};

export const fromPcm = (base64) => {
  const bytes = Buffer.from(base64, 'base64');
  return Float32Array.from({ length: bytes.length >> 1 }, (_, i) => bytes.readInt16LE(i * 2) / 32768);
};

export class OmniVoiceProcess extends EventEmitter {
  constructor(voicesDir) {
    super();
    const { python, model } = omniPaths(voicesDir);
    let trouble = '';
    // Not the app's own environment: it holds secrets the helper does not need.
    const { SystemRoot, PATH, TEMP, TMP, USERPROFILE, LOCALAPPDATA, APPDATA } = process.env;
    this.child = spawn(python, ['-W', 'ignore', SCRIPT, model], {
      env: { SystemRoot, PATH, TEMP, TMP, USERPROFILE, LOCALAPPDATA, APPDATA, PYTHONUTF8: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child.stderr.on('data', (data) => {
      trouble = (trouble + data).slice(-600);
    });
    this.child.stdin.on('error', () => {}); // 'exit' reports it
    this.child.on('error', (error) => this.emit('error', error));
    this.child.on('exit', (code) => {
      this.rl?.close();
      this.emit('exit', `${code}: ${trouble}`);
    });
    this.rl = createInterface({ input: this.child.stdout });
    this.rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch (err) {
        this.emit('error', new Error(`Invalid OmniVoice worker output: ${err.message}`));
        return;
      }
      const { id, rate, pcm, error } = msg;
      if (id === undefined) {
        this.emit('ready');
        return;
      }
      if (error) {
        this.emit('message', { id, error });
        return;
      }
      try {
        this.emit('message', { id, wav: finishAudio(fromPcm(pcm), rate) });
      } catch (err) {
        this.emit('message', { id, error: err?.message || 'Audio decoding failed' });
      }
    });
  }

  postMessage({ id, text, voice }) {
    this.child.stdin.write(`${JSON.stringify({ id, text: plainText(text), voice: voice.model, lang: voice.lang.slice(0, 2) })}\n`);
  }

  async terminate() {
    this.rl?.close();
    this.child.stdin.destroy(); // env\Scripts\python.exe only starts the real Python, which ends when its input closes
    this.child.kill();
  }
}
