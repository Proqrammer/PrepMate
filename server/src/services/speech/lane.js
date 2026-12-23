/**
 * One helper (worker thread or process) that makes speech, one sentence at a time, with its queue. It starts
 * with the first sentence and stops after a while without work, which gives its memory back.
 */
import { logger } from '../../utils/logger.js';

const IDLE_MS = 10 * 60 * 1000;
const JOB_TIMEOUT_MS = 60_000;
const LOAD_TIMEOUT_MS = 4 * 60 * 1000;
const REST_MS = 5 * 60 * 1000;

export class Lane {
  /**
   * start() → { postMessage({ id, text, voice }), terminate(), on('message' | 'error' | 'exit' | 'ready') }
   * patienceMs: the helper says 'ready' when its model is loaded; sentences wait at most this long for it
   * (then another voice reads them) while the loading goes on. Without it, sentences are sent at once.
   */
  constructor(name, start, { patienceMs = null } = {}) {
    this.name = name;
    this.start = start;
    this.patienceMs = patienceMs;
    this.worker = null;
    this.ready = false;
    this.impatient = false;
    this.running = null;
    this.waiting = [];
    this.nextId = 1;
    this.brokenUntil = 0;
  }

  /** It crashed a short time ago or loads slowly: use another voice for now. */
  get resting() {
    return this.impatient || Date.now() < this.brokenUntil;
  }

  /** @returns {Promise<Uint8Array>} the WAV; `signal` takes a waiting sentence out of the queue. */
  add({ userId, text, voice }, signal) {
    return new Promise((resolve, reject) => {
      const job = { id: this.nextId, userId, text, voice, resolve, reject, cleanup: null };
      this.nextId += 1;
      this.waiting.push(job);
      const onAbort = () => {
        const at = this.waiting.indexOf(job);
        if (at === -1) return;
        this.waiting.splice(at, 1);
        job.cleanup?.();
        reject(new Error('cancelled'));
      };
      job.cleanup = () => signal?.removeEventListener('abort', onAbort);
      signal?.addEventListener('abort', onAbort, { once: true });
      this.next();
    });
  }

  /** Loads the model before the first sentence is needed. */
  warm() {
    if (this.worker || this.resting) return;
    try {
      this.ensureWorker();
      this.next();
    } catch (error) {
      this.crashed(error);
    }
  }

  next() {
    if (this.running) return;
    clearTimeout(this.idleTimer);
    if (!this.waiting.length) {
      this.idleTimer = setTimeout(() => this.stop(), IDLE_MS);
      this.idleTimer.unref();
      return;
    }
    try {
      this.ensureWorker();
      if (!this.ready) return; // 'ready' comes back here
      const job = this.waiting.shift();
      job.cleanup?.();
      this.running = job;
      job.timer = setTimeout(() => this.crashed('timeout'), JOB_TIMEOUT_MS);
      this.worker.postMessage({ id: job.id, text: job.text, voice: job.voice });
    } catch (error) {
      this.crashed(error);
    }
  }

  settle(job, error, wav) {
    if (this.running !== job) return;
    this.running = null;
    clearTimeout(job.timer);
    if (error) job.reject(error);
    else job.resolve(wav);
    this.next();
  }

  ensureWorker() {
    if (this.worker) return;
    const worker = this.start();
    this.worker = worker;
    this.ready = this.patienceMs === null;
    if (!this.ready) {
      this.loadTimer = setTimeout(() => this.crashed('loading took too long'), LOAD_TIMEOUT_MS);
      this.loadTimer.unref();
      this.patienceTimer = setTimeout(() => {
        this.impatient = true;
        this.refuseWaiting('still loading');
      }, this.patienceMs);
      worker.on('ready', () => {
        this.endLoading();
        this.ready = true;
        this.next();
      });
    }
    worker.on('message', ({ id, wav, error }) => {
      if (this.running?.id !== id) return;
      if (error) logger.warn('Speech failed', { voice: this.running.voice.id, error });
      this.settle(this.running, error ? new Error(error) : null, wav);
    });
    worker.on('error', (error) => this.crashed(error));
    worker.on('exit', (code) => this.crashed(`exit ${code}`));
    worker.unref?.();
  }

  endLoading() {
    clearTimeout(this.loadTimer);
    clearTimeout(this.patienceTimer);
    this.impatient = false;
  }

  refuseWaiting(reason) {
    for (const job of this.waiting.splice(0)) {
      job.cleanup?.();
      job.reject(new Error(reason));
    }
  }

  crashed(reason) {
    logger.error('Speech helper stopped', { helper: this.name, reason: String(reason?.message ?? reason) });
    this.brokenUntil = Date.now() + REST_MS;
    const loaded = this.ready;
    this.stop();
    if (!loaded) this.refuseWaiting('the speech helper did not start'); // it would not start for them either
    if (this.running) this.settle(this.running, new Error('the speech helper stopped'));
  }

  stop() {
    clearTimeout(this.idleTimer);
    this.endLoading();
    const old = this.worker;
    this.worker = null;
    this.ready = false;
    old?.removeAllListeners();
    old?.on('error', () => {});
    return old?.terminate();
  }
}
