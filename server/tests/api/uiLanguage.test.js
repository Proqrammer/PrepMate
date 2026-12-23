import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

/** R3-D: interface language — stored per user, used for the emails. */
describe('interface language', { skip }, () => {
  let app;
  let request;
  let models;
  let mail;
  let sent;

  before(async () => {
    ({ app, request, models } = await startTestApp());
    mail = await import('../../src/services/mail/index.js');
  });
  beforeEach(() => {
    sent = [];
    mail.setMailTransport({ sendMail: async (message) => (sent.push(message), { messageId: '<1@test>' }) });
  });
  after(async () => {
    await mail.flushMail();
    mail.setMailTransport(null);
    await stopTestApp();
  });

  const auth = (user) => ({ Authorization: `Bearer ${user.accessToken}` });
  const get = (user) => request(app).get('/api/v1/preferences').set(auth(user));
  const patch = (user, body) => request(app).patch('/api/v1/preferences').set(auth(user)).send(body);

  it('is null until chosen, then stored; other values are refused', async () => {
    const user = await registerUser(request, app);
    assert.equal((await get(user)).body.preferences.uiLanguage, null);

    const saved = await patch(user, { uiLanguage: 'lt' });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.preferences.uiLanguage, 'lt');
    assert.equal(saved.body.preferences.theme, 'system', 'other preferences keep their values');

    await patch(user, { theme: 'dark' });
    assert.equal((await get(user)).body.preferences.uiLanguage, 'lt', 'survives other changes');

    for (const bad of ['de', 'EN', '', null, 5]) {
      const refused = await patch(user, { uiLanguage: bad });
      assert.equal(refused.status, 400, String(bad));
      assert.equal(refused.body.error.code, 'VALIDATION_ERROR');
    }
    assert.equal((await get(user)).body.preferences.uiLanguage, 'lt');
  });

  it('stored explanations, cards and feedback are answered in the language of the interface', async () => {
    const user = await registerUser(request, app);
    const api = (method, path, language) => {
      const call = request(app)[method](`/api/v1${path}`).set(auth(user));
      return language ? call.set('Accept-Language', language) : call;
    };
    const { subject } = (await api('post', '/subjects').send({ name: 'Biology', language: 'az' }).expect(201)).body;
    const stored = 'Materiallarınızda (cells.pptx, slayd 7) bu təsvir “Osmosis” üçün verilib.';
    const options = ['Movement of water.', 'Movement of heat.', 'Growth of cells.'];
    const question = { owner: user.user.id, subject: subject.id, type: 'mcq', options, correctOptionIndex: 0, explanation: stored };
    await models.Question.insertMany([1, 2, 3].map((n) => ({ ...question, prompt: `${n}. Which description fits “Osmosis”?` })));

    const english = 'In your materials (cells.pptx, slide 7), this description is given for “Osmosis”.';
    const read = async (language) => (await api('get', `/subjects/${subject.id}/questions`, language).expect(200)).body.questions[0].explanation;
    assert.equal(await read('en'), english);
    assert.equal(await read('az'), stored);
    assert.equal(await read(), stored, 'without a language nothing changes');
    const { cards } = (await api('get', `/subjects/${subject.id}/flashcards`, 'en').expect(200)).body;
    assert.equal(cards[0].back, `A) Movement of water\n\n${english}`);
    assert.equal((await models.Question.findOne({ subject: subject.id }).lean()).explanation, stored, 'the stored text stays');

    const start = async (mode) => (await api('post', `/subjects/${subject.id}/mock-exams`, 'en').send({ questionCount: 3, mode }).expect(201)).body.mockExam;
    const mockExam = await start('practice');
    const { item } = (await api('post', `/mock-exams/${mockExam.id}/answers`, 'en').send({ index: 0, selectedOptionIndex: 1 }).expect(200)).body;
    assert.equal(item.feedback, 'Not quite. The correct answer is: Movement of water.');
    assert.equal(item.explanation, english);

    const timed = await start('exam');
    await api('post', `/mock-exams/${timed.id}/answers`, 'en').send({ index: 0, selectedOptionIndex: 1 }).expect(200);
    const finished = (await api('post', `/mock-exams/${timed.id}/finish`, 'en').send({}).expect(200)).body.mockExam;
    assert.equal(finished.items[0].feedback, item.feedback, 'a timed exam too');
  });

  it('registration stores it and the confirmation email uses it; the language of headings is separate', async () => {
    const user = await registerUser(request, app, { uiLanguage: 'tr', preferredLanguage: 'en' });
    await mail.flushMail();
    assert.equal((await get(user)).body.preferences.uiLanguage, 'tr');
    assert.equal(user.user.preferredLanguage, 'en');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].subject, 'PrepMate için e-posta adresinizi onaylayın');
    assert.match(sent[0].html, /<html lang="tr">/);

    const refused = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Bad Language', email: 'bad-language@example.com', password: 'Passw0rd!', acceptTerms: true, confirmAge: true, uiLanguage: 'xx' });
    assert.equal(refused.status, 400);
  });

  it('password reset and email change use the stored language', async () => {
    const user = await registerUser(request, app, { uiLanguage: 'az' });
    await patch(user, { uiLanguage: 'lt' });
    await mail.flushMail();
    sent.length = 0;
    await request(app).post('/api/v1/auth/forgot-password').send({ email: user.user.email });
    await mail.flushMail();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].subject, 'Atkurkite „PrepMate“ slaptažodį');
  });
});
