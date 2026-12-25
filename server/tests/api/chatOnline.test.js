/** The chat with the online AI (ANSWER_AI) against a fake Google server; Ollama is off. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

let status = 200;
let received = '';
let answer = { found: true, answer: 'It amplifies change.', sources: [1] };
const google = createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    received = body;
    res.writeHead(status, { 'content-type': 'application/json' });
    const text = JSON.stringify(answer);
    res.end(JSON.stringify(status === 200 ? { candidates: [{ content: { parts: [{ text }] } }] } : { error: { code: status, message: 'fake' } }));
  });
});

describe('chat with the online AI', { skip }, () => {
  let app;
  let request;
  let user;
  let subject;
  const ask = async (question = 'What does a reinforcing loop amplify?') =>
    (
      await request(app)
        .post(`/api/v1/subjects/${subject}/chat`)
        .set('Authorization', user.auth)
        .send({ question, answerIn: 'materials', language: 'en' })
        .expect(200)
    ).body.reply;

  before(async () => {
    await new Promise((resolve) => google.listen(0, '127.0.0.1', resolve));
    Object.assign(process.env, {
      ANSWER_AI: 'gemini',
      ANSWER_AI_MODEL: '',
      GEMINI_API_KEY: 'fake-key',
      AI_MODE: 'local',
      GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${google.address().port}`,
    });
    let models;
    ({ app, request, models } = await startTestApp());
    user = await registerUser(request, app);
    const made = await request(app).post('/api/v1/subjects').set('Authorization', user.auth).send({ name: 'Systems' }).expect(201);
    subject = made.body.subject.id;
    const { owner } = await models.Subject.findById(subject).lean();
    await models.Material.create({
      owner,
      subject,
      originalName: 'Systems.pdf',
      kind: 'pdf',
      mimeType: 'application/pdf',
      size: 10,
      status: 'ready',
      text: '--- Slide 1 ---\n# Feedback loops\nA reinforcing loop amplifies change in the system.\nA balancing loop counteracts deviation and pushes the system toward a goal.',
    });
  });
  after(async () => {
    google.closeAllConnections();
    google.close();
    await stopTestApp();
  });

  it('answers from the materials, with its source, and sends no name or email', async () => {
    const reply = await ask();
    assert.equal(reply.mode, 'ai');
    assert.equal(reply.online, true);
    assert.equal(reply.answer, 'It amplifies change.');
    assert.equal(reply.sources[0].number, 1);
    assert.match(received, /reinforcing loop amplifies/);
    assert.ok(!received.includes('@'));
  });

  it('small talk gets an answer although no place in the materials fits, and never claims to come from them', async () => {
    const before = answer;
    answer = { found: true, answer: 'Of course, one more joke!', sources: [1] };
    const reply = await ask('Tell me another joke please');
    answer = before;
    assert.equal(reply.answer, 'Of course, one more joke!');
    assert.equal(reply.found, false);
    assert.deepEqual(reply.sources, []);
    assert.match(received, /no sources for this message/);
  });

  it('shows the places in the materials when the limit of the company is reached', async () => {
    status = 429;
    const reply = await ask();
    assert.equal(reply.mode, 'passages');
    assert.equal(reply.online, false);
    assert.ok(reply.sources.length > 0);
    const nothing = await ask('Tell me another joke please');
    assert.deepEqual([nothing.found, nothing.answer, nothing.sources], [false, null, []]);
  });
});
