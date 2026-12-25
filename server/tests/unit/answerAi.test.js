/** The online AI for the chat and grading, against a fake Google server: nothing leaves this computer. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, test } from 'node:test';

let reply = { status: 200, data: { score: 8, feedback: 'Good.' } };
const requests = [];
const server = createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    requests.push({ url: req.url, body: JSON.parse(body) });
    res.writeHead(reply.status, { 'content-type': 'application/json' });
    const text = JSON.stringify(reply.data);
    res.end(JSON.stringify(reply.status === 200 ? { candidates: [{ content: { parts: [{ text }] } }] } : { error: { code: reply.status, message: 'fake' } }));
  });
});

const input = {
  question: { prompt: 'What is a reinforcing loop?', modelAnswer: 'A reinforcing loop amplifies change in the system.' },
  answer: 'It makes every movement stronger, so growth leads to more growth.',
  language: 'en',
};

describe('online AI for answers', () => {
  let ai;
  let grade;
  before(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    Object.assign(process.env, {
      ANSWER_AI: 'gemini',
      ANSWER_AI_MODEL: '',
      ANSWER_AI_DAILY_LIMIT: '2',
      GEMINI_API_KEY: 'fake-key',
      AI_PROVIDER: 'local',
      AI_MODE: 'local',
      GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${server.address().port}`,
    });
    ai = await import('../../src/services/answerAi/index.js');
    ({ gradeOpenAnswerFree: grade } = await import('../../src/services/generation/grading.js'));
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });
  beforeEach(() => {
    ai.resetAnswerAi();
    requests.length = 0;
    reply = { status: 200, data: { score: 8, feedback: 'Good.' } };
  });

  test('grades with the chosen model and says who graded', async () => {
    const result = await grade(input);
    assert.equal(result.score, 8);
    assert.equal(result.gradedBy, 'online_ai');
    assert.match(result.feedback, /^Good\.\nGraded by an online AI \(gemini-3\.5-flash\)/);
    assert.match(requests[0].url, /gemini-3\.5-flash/);
    assert.equal(requests[0].body.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
  });

  test('after the daily limit nothing is sent and the answer is still graded', async () => {
    await grade(input);
    await grade(input);
    const third = await grade(input);
    assert.equal(requests.length, 2);
    assert.notEqual(third.gradedBy, 'online_ai');
    assert.ok(Number.isInteger(third.score));
  });

  test('"too many requests" gives a pause instead of more requests', async () => {
    reply = { status: 429 };
    assert.notEqual((await grade(input)).gradedBy, 'online_ai');
    await grade(input);
    assert.equal(requests.length, 1);
  });

  test('no time left: nothing is sent', async () => {
    await grade({ ...input, timeoutMs: 0 });
    assert.equal(requests.length, 0);
  });

  test('the privacy page names the company', async () => {
    const { getSiteInfo } = await import('../../src/services/siteInfo.service.js');
    assert.deepEqual(getSiteInfo().ai.answers, { name: 'Google (Gemini)', location: 'USA', freePlan: true });
  });
});
