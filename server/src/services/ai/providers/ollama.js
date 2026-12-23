import http from 'node:http';
import https from 'node:https';
import { env } from '../../../config/env.js';

/**
 * Ollama (https://ollama.com): free AI models running on the user's own computer, no API key, no
 * cost. REST API (default http://127.0.0.1:11434):
 *   GET  /api/version → { version }
 *   GET  /api/tags    → { models: [{ name, model, size, details: { parameter_size, quantization_level, family } }] }
 *   POST /api/chat    { model, messages, stream: false, format: 'json' | <JSON schema>, options, keep_alive }
 *                     → { message: { role, content, thinking? }, done, eval_count, total_duration, … }
 *   errors            → HTTP 4xx/5xx with { error: "…" } (e.g. 404 'model "x" not found, try pulling it first')
 *
 * Plain node:http instead of fetch: CPU inference can take minutes and fetch (undici) cuts responses
 * off after its own 300 s header timeout. Requests run one at a time (OLLAMA_CONCURRENCY) through a
 * small priority queue so an interactive grading request goes before queued background translations.
 */

export const name = 'ollama';

/** generateJSON uses this per-attempt timeout when the caller does not pass one. */
export const defaultTimeoutMs = env.OLLAMA_TIMEOUT_MS;

export const modelFor = (tier) => (tier === 'fast' ? env.OLLAMA_MODEL_FAST : env.OLLAMA_MODEL_SMART);

let baseUrlOverride = null;
/** Test hook: point the provider at another server (null restores OLLAMA_URL). */
export const __setBaseUrlForTests = (url) => {
  baseUrlOverride = url ? String(url).replace(/\/+$/, '') : null;
};
export const baseUrl = () => baseUrlOverride || env.OLLAMA_URL;

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

/**
 * Minimal JSON request. Rejects with an Error carrying `status` (HTTP errors, message from Ollama's
 * `{ error }`) or `code` (network errors such as ECONNREFUSED). Honours `signal` and `timeoutMs`.
 */
export const requestJSON = (method, path, { body, signal, timeoutMs = 10_000 } = {}) =>
  new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(path, `${baseUrl()}/`);
    } catch (err) {
      reject(Object.assign(new Error(`Invalid OLLAMA_URL: ${err.message}`), { code: 'EINVALIDURL' }));
      return;
    }
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const transport = url.protocol === 'https:' ? https : http;
    let settled = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      fn(value);
    };
    const req = transport.request(
      url,
      {
        method,
        headers: {
          accept: 'application/json',
          ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}),
        },
      },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_RESPONSE_BYTES) {
            req.destroy(Object.assign(new Error('Ollama response is too large'), { code: 'ERESPONSETOOLARGE' }));
            return;
          }
          chunks.push(chunk);
        });
        res.on('error', (err) => done(reject, err));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let data;
          try {
            data = text ? JSON.parse(text) : null;
          } catch {
            data = null;
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            if (data === null) {
              done(reject, Object.assign(new Error('Ollama returned a response that is not JSON'), { status: 502 }));
            } else done(resolve, data);
            return;
          }
          const message = (data && typeof data.error === 'string' && data.error) || text.slice(0, 300) || `HTTP ${res.statusCode}`;
          done(reject, Object.assign(new Error(`Ollama: ${message}`), { status: res.statusCode, ollamaError: message }));
        });
      },
    );
    const timer = setTimeout(() => {
      const err = Object.assign(new Error(`Ollama did not answer within ${Math.round(timeoutMs / 1000)} s`), {
        code: 'ETIMEDOUT',
        retryable: true,
      });
      req.destroy(err);
      done(reject, err);
    }, timeoutMs);
    const onAbort = () => {
      const reason = signal.reason instanceof Error ? signal.reason : Object.assign(new Error('Request aborted'), { name: 'AbortError' });
      req.destroy(reason);
      done(reject, reason);
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener?.('abort', onAbort, { once: true });
    req.on('error', (err) => done(reject, err));
    if (payload) req.write(payload);
    req.end();
  });

// ---------------------------------------------------------------------------
// One request at a time, interactive requests first
// ---------------------------------------------------------------------------

const slots = { active: 0, waiting: [] };

const nextWaiting = () => {
  if (slots.active >= env.OLLAMA_CONCURRENCY || !slots.waiting.length) return;
  // Highest priority first, then FIFO.
  slots.waiting.sort((a, b) => b.priority - a.priority || a.seq - b.seq);
  const entry = slots.waiting.shift();
  clearTimeout(entry.timer);
  entry.cleanup?.();
  slots.active += 1;
  entry.resolve();
};

let seq = 0;
const acquire = ({ priority = 0, maxWaitMs = Infinity, signal } = {}) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? Object.assign(new Error('aborted'), { name: 'AbortError' }));
      return;
    }
    if (slots.active < env.OLLAMA_CONCURRENCY && !slots.waiting.length) {
      slots.active += 1;
      resolve();
      return;
    }
    const entry = { priority, seq: (seq += 1), resolve, timer: null, cleanup: null };
    const leave = (err) => {
      const i = slots.waiting.indexOf(entry);
      if (i !== -1) slots.waiting.splice(i, 1);
      clearTimeout(entry.timer);
      entry.cleanup?.();
      reject(err);
    };
    if (Number.isFinite(maxWaitMs)) {
      entry.timer = setTimeout(
        () => leave(Object.assign(new Error('The local AI is busy with another task'), { code: 'OLLAMA_BUSY', retryable: false })),
        Math.max(0, maxWaitMs),
      );
    }
    const onAbort = () => leave(signal.reason ?? new Error('aborted'));
    entry.cleanup = () => signal?.removeEventListener?.('abort', onAbort);
    signal?.addEventListener?.('abort', onAbort, { once: true });
    slots.waiting.push(entry);
  });

const release = () => {
  slots.active = Math.max(0, slots.active - 1);
  nextWaiting();
};

/**
 * Runs `fn` when a slot is free. `priority` (higher first) lets grading overtake background work;
 * `maxWaitMs` gives up waiting (error code OLLAMA_BUSY) so an interactive caller can fall back.
 */
export async function withSlot(fn, { priority = 0, maxWaitMs = Infinity, signal } = {}) {
  await acquire({ priority, maxWaitMs, signal });
  try {
    return await fn();
  } finally {
    release();
  }
}

/** For tests and the status page: how busy the local AI is. */
export const queueState = () => ({ active: slots.active, waiting: slots.waiting.length });
export const hasHighPriorityWaiting = () => slots.waiting.some((w) => w.priority > 0);

// ---------------------------------------------------------------------------
// Chat (JSON output)
// ---------------------------------------------------------------------------

/** Removes reasoning blocks some models (e.g. Qwen3, DeepSeek-R1) write before the answer. */
export const stripThinking = (text) =>
  String(text ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^[\s\S]*?<\/think>/i, '')
    .replace(/<think>[\s\S]*$/i, '')
    .trim();

// Ollama < 0.5 only knows format: "json"; remember when a server rejected a JSON schema.
let schemaUnsupported = false;
export const __resetForTests = () => {
  schemaUnsupported = false;
  vision.clear();
  slots.active = 0;
  slots.waiting.length = 0;
};

/**
 * Provider interface used by generateJSON: returns the model's raw text (JSON expected).
 * `schema` (optional JSON schema) is sent as Ollama's structured-output `format`.
 */
export async function complete({ system, prompt, model, maxTokens = 4096, signal, schema, timeoutMs = env.OLLAMA_TIMEOUT_MS }) {
  const send = (format) =>
    requestJSON('POST', '/api/chat', {
      signal,
      timeoutMs,
      body: {
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        stream: false,
        format,
        keep_alive: env.OLLAMA_KEEP_ALIVE,
        options: { temperature: 0.2, num_ctx: env.OLLAMA_NUM_CTX, num_predict: Math.max(256, Math.min(maxTokens, 8192)) },
      },
    });
  const useSchema = Boolean(schema) && !schemaUnsupported;
  let data;
  try {
    data = await send(useSchema ? schema : 'json');
  } catch (err) {
    if (useSchema && err?.status === 400 && /format|schema|json/i.test(err.ollamaError || '')) {
      schemaUnsupported = true;
      data = await send('json');
    } else {
      if (err?.status === 404) err.modelMissing = true;
      throw err;
    }
  }
  return stripThinking(data?.message?.content ?? data?.response ?? '');
}

const vision = new Map(); // model → can it look at pictures

/** Can this model read pictures? Older servers do not say; then the answer is no. */
export async function seesImages(model) {
  if (!vision.has(model)) {
    const info = await requestJSON('POST', '/api/show', { body: { model }, timeoutMs: 5000 });
    vision.set(model, Array.isArray(info?.capabilities) && info.capabilities.includes('vision'));
  }
  return vision.get(model);
}

/** Answer of the model about one picture (Buffer): JSON that follows `schema`. */
export async function readImage({ image, prompt, model, schema, maxTokens = 2000, signal, timeoutMs = env.OLLAMA_TIMEOUT_MS }) {
  const data = await requestJSON('POST', '/api/chat', {
    signal,
    timeoutMs,
    body: {
      model,
      messages: [{ role: 'user', content: prompt, images: [image.toString('base64')] }],
      stream: false,
      format: schema,
      keep_alive: env.OLLAMA_KEEP_ALIVE,
      options: { temperature: 0, num_ctx: env.OLLAMA_NUM_CTX, num_predict: maxTokens },
    },
  });
  return stripThinking(data?.message?.content);
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

/** Model names compare with an implicit ":latest" tag ("gemma3" = "gemma3:latest"). */
export const normalizeModelName = (value) => {
  const nameValue = String(value ?? '').trim().toLowerCase();
  if (!nameValue) return '';
  return nameValue.includes(':') ? nameValue : `${nameValue}:latest`;
};

/**
 * Checks whether Ollama answers and which models are installed (pulled). Never throws.
 * @returns {Promise<{ reachable: boolean, version: string|null, models: Array<{ name, sizeBytes, parameterSize, quantization, family }>, error: string|null, errorCode: string|null }>}
 */
export async function probe({ timeoutMs = 3000 } = {}) {
  try {
    const version = await requestJSON('GET', '/api/version', { timeoutMs }).catch((err) => {
      // Very old servers have no /api/version; /api/tags below still proves Ollama runs.
      if (err?.status === 404) return { version: null };
      throw err;
    });
    const tags = await requestJSON('GET', '/api/tags', { timeoutMs });
    const models = (Array.isArray(tags?.models) ? tags.models : [])
      .map((m) => ({
        name: String(m?.name || m?.model || ''),
        sizeBytes: Number.isFinite(m?.size) ? m.size : null,
        parameterSize: m?.details?.parameter_size ? String(m.details.parameter_size) : null,
        quantization: m?.details?.quantization_level ? String(m.details.quantization_level) : null,
        family: m?.details?.family ? String(m.details.family) : null,
      }))
      .filter((m) => m.name);
    return { reachable: true, version: version?.version ? String(version.version) : null, models, error: null, errorCode: null };
  } catch (err) {
    const code = err?.code || (err?.status ? `HTTP_${err.status}` : 'UNKNOWN');
    return { reachable: false, version: null, models: [], error: String(err?.message || err).slice(0, 300), errorCode: code };
  }
}
