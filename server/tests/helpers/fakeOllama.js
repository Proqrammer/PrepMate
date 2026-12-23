/**
 * R3-C: a fake Ollama server (node:http) for tests. It speaks the parts of the Ollama REST API the
 * app uses (/api/version, /api/tags, /api/chat with stream:false) and answers each local-AI task
 * with deterministic, plausible JSON: translations are "AZ: <source>", glossary terms get
 * "az-<term>", simple explanations cite source sentence 1, grading returns a fixed score.
 * `behavior` switches on failures: malformed JSON, HTTP errors, slow answers, missing model.
 */
import http from 'node:http';

const between = (text, open, close) => {
  const start = text.indexOf(open);
  const end = text.lastIndexOf(close);
  return start === -1 || end === -1 ? '' : text.slice(start + open.length, end).trim();
};

export const translateText = (text) => `AZ: ${text}`;

/** Builds the JSON answer of the task described by a chat request. */
export const answerFor = (body, behavior = {}) => {
  const system = body.messages?.find((m) => m.role === 'system')?.content ?? '';
  const prompt = body.messages?.find((m) => m.role === 'user')?.content ?? '';
  if (/fair university examiner/.test(system)) {
    return { score: behavior.gradeScore ?? 7, feedback: 'Fake local AI feedback: the main ideas are there; add an example.' };
  }
  if (/means the same as the statement/.test(system)) return { choice: behavior.choose?.(prompt) ?? 0 };
  if (/explain one university topic/.test(system)) {
    const sources = [...prompt.matchAll(/^\[(\d+)\] (.*)$/gm)].map((m) => ({ n: Number(m[1]), text: m[2] }));
    return {
      sentences: [
        { text: `Simple: ${sources[0]?.text ?? 'nothing'}`, sources: [1] },
        { text: sources[1] ? `Also: ${sources[1].text}` : 'Also important.', sources: sources[1] ? [2] : [1] },
        { text: 'It is like a recipe that everyone follows.', sources: [] },
      ],
    };
  }
  const notes = between(prompt, '<notes>', '</notes>');
  if (/glossary entries/.test(prompt)) {
    const terms = JSON.parse(notes);
    return { terms: terms.map((t) => ({ term: t.term, translatedTerm: `az-${t.term}`, definition: translateText(t.definition) })) };
  }
  if (/Translate the title, the summary and each/.test(prompt)) {
    const source = JSON.parse(notes);
    return {
      title: translateText(source.title),
      summary: source.summary ? translateText(source.summary) : '',
      keyPoints: source.keyPoints.map(translateText),
    };
  }
  // translate_markdown (explanation parts and the Account "Test" button)
  return { text: translateText(notes) };
};

/**
 * @param {{ models?: string[], version?: string }} options
 * @returns {Promise<{ url, port, requests, behavior, chats(), close(), reopen() }>}
 */
export async function startFakeOllama({ models = ['gemma3:4b'], version = '0.12.0' } = {}) {
  const state = {
    models: [...models],
    requests: [],
    behavior: {
      malformedTimes: 0, // next N chat answers are not JSON
      chatStatus: null, // e.g. 500: every chat fails with this status
      delayMs: 0, // delay before answering a chat
      gradeScore: 7,
      rejectSchema: false, // behave like Ollama < 0.5: only format "json"
    },
  };
  const sockets = new Set();

  const handler = (req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const body = raw ? JSON.parse(raw) : null;
      state.requests.push({ method: req.method, path: req.url, body });
      const send = (status, data) => {
        if (res.destroyed) return;
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      if (req.method === 'GET' && req.url === '/api/version') return send(200, { version });
      if (req.method === 'GET' && req.url === '/api/tags') {
        return send(200, {
          models: state.models.map((name) => ({
            name,
            model: name,
            size: 3_338_801_804,
            details: { family: 'gemma3', parameter_size: '4.3B', quantization_level: 'Q4_K_M' },
          })),
        });
      }
      if (req.method === 'POST' && req.url === '/api/chat') {
        const b = state.behavior;
        if (b.delayMs) await new Promise((r) => setTimeout(r, b.delayMs));
        if (!state.models.includes(body.model)) return send(404, { error: `model "${body.model}" not found, try pulling it first` });
        if (b.chatStatus) return send(b.chatStatus, { error: 'fake failure' });
        if (b.rejectSchema && body.format && typeof body.format === 'object') {
          return send(400, { error: 'invalid format: expected "json" or a valid JSON schema' });
        }
        let content;
        if (b.malformedTimes > 0) {
          b.malformedTimes -= 1;
          content = 'Sure! Here is the translation: {"title": "unterminated';
        } else {
          content = JSON.stringify(answerFor(body, b));
        }
        return send(200, {
          model: body.model,
          created_at: new Date().toISOString(),
          message: { role: 'assistant', content },
          done: true,
          done_reason: 'stop',
          eval_count: 42,
        });
      }
      return send(404, { error: 'not found' });
    });
  };

  let server = http.createServer(handler);
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  return {
    url: `http://127.0.0.1:${port}`,
    port,
    state,
    get requests() {
      return state.requests;
    },
    behavior: state.behavior,
    chats: () => state.requests.filter((r) => r.path === '/api/chat'),
    /** Stops listening (the app then sees ECONNREFUSED, like Ollama not running). */
    close: () =>
      new Promise((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
    /** Listens again on the same port. */
    reopen: async () => {
      server = http.createServer(handler);
      server.on('connection', (s) => {
        sockets.add(s);
        s.on('close', () => sockets.delete(s));
      });
      await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
    },
  };
}
