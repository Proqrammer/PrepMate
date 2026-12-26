import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');
const MD = path.join(FIXTURES_DIR, 'strategy-notes.md');
const GROUPS = path.join(FIXTURES_DIR, 'exam-questions', 'topic-groups.txt');
const HEADINGS = path.join(FIXTURES_DIR, 'exam-questions', 'heading-tasks.txt');
const PLAIN = path.join(FIXTURES_DIR, 'exam-questions', 'plain-lines.txt');

describe('exam questions and search API', { skip }, () => {
  let app;
  let request;
  let models;
  let alice;
  let bob;
  let subject;
  let examFile;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    patch: (url) => request(app).patch(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });

  const generate = async () => {
    const { job } = (await api(alice).post(`/subjects/${subject.id}/generate`).send({}).expect(202)).body;
    const deadline = Date.now() + 30_000;
    for (;;) {
      const res = await api(alice).get(`/jobs/${job.id}`).expect(200);
      if (res.body.job.status === 'completed') return res.body.job;
      if (res.body.job.status === 'failed') throw new Error(`Generation failed: ${res.body.job.error}`);
      if (Date.now() > deadline) throw new Error('Generation timed out');
      await sleep(200);
    }
  };

  before(async () => {
    ({ app, request, models } = await startTestApp({ withQueue: true }));
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    subject = (await api(alice).post('/subjects').send({ name: 'Organizational Behaviour' }).expect(201)).body.subject;
  });
  after(stopTestApp);

  it('an exam-question list alone is not study material (generation needs real materials)', async () => {
    const res = await api(alice).post(`/subjects/${subject.id}/exam-questions/upload`).attach('files', HEADINGS).expect(201);
    assert.equal(res.body.materials.length, 1);
    examFile = res.body.materials[0];
    assert.equal(examFile.role, 'exam_questions');
    assert.equal(examFile.text, undefined);
    assert.equal(res.body.examQuestions.length, 4);
    assert.deepEqual(res.body.found, [{ material: examFile.id, count: 4 }]);
    assert.equal(res.body.examQuestions[0].text, 'Motivation theories');
    assert.equal(res.body.examQuestions[0].parts.length, 2);
    // Before any material: nothing to match against.
    assert.ok(res.body.examQuestions.every((q) => q.matchStrength === 'none'));
    const gen = await api(alice).post(`/subjects/${subject.id}/generate`).send({}).expect(400);
    assert.equal(gen.body.error.code, 'NO_MATERIALS');
  });

  it('matches questions to topics after generation, never turning the list into topics', async () => {
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).attach('files', MD).expect(201);
    await generate();
    const topics = (await api(alice).get(`/subjects/${subject.id}/topics`).expect(200)).body.topics;
    assert.ok(topics.length >= 2);
    assert.ok(topics.every((t) => !t.sourceMaterials.includes(examFile.id)));
    assert.ok(topics.every((t) => !/two-factor theory$|equity in the workplace/i.test(t.title) || t.sourceMaterials.length));

    const { body } = await api(alice).get(`/subjects/${subject.id}/exam-questions`).expect(200);
    assert.equal(body.examQuestions.length, 4);
    assert.deepEqual(body.sources, [{ material: examFile.id, name: 'heading-tasks.txt', materialExists: true, count: 4 }]);
    const twoFactor = body.examQuestions.find((q) => q.text === 'Two-factor theory');
    assert.equal(twoFactor.matchStrength, 'strong');
    assert.match(twoFactor.matchedTopics[0].title, /Herzberg/);
    assert.ok(topics.some((t) => t.id === twoFactor.matchedTopics[0].topic));
    assert.ok(twoFactor.outline.points.length >= 3);
    assert.ok(twoFactor.outline.points.every((p) => p.text && p.kind && p.source));
    assert.equal(twoFactor.matchKey, undefined);
  });

  it('adds pasted questions after the existing ones, with a preview first', async () => {
    const text = fs.readFileSync(GROUPS, 'utf8');
    const preview = await api(alice).post(`/subjects/${subject.id}/exam-questions/preview`).send({ text }).expect(200);
    assert.equal(preview.body.questions.length, 6);
    await api(bob).post(`/subjects/${subject.id}/exam-questions/preview`).send({ text }).expect(404);
    assert.equal(await models.ExamQuestion.countDocuments({ subject: subject.id }), 4);

    const res = await api(alice).post(`/subjects/${subject.id}/exam-questions`).send({ text }).expect(201);
    assert.equal(res.body.examQuestions.length, 6);
    assert.deepEqual(res.body.examQuestions.map((q) => q.order), [4, 5, 6, 7, 8, 9]);
    assert.equal(res.body.examQuestions[0].group, 'Topic 1. Content Theories of Motivation');
    assert.ok(res.body.examQuestions.every((q) => q.matchStrength !== 'pending'));
    const servant = res.body.examQuestions.find((q) => /servant/.test(q.text));
    assert.equal(servant.matchStrength, 'none');

    const bad = await api(alice).post(`/subjects/${subject.id}/exam-questions`).send({ text: 'Exam questions\nGood luck!' }).expect(422);
    assert.equal(bad.body.error.code, 'NO_QUESTIONS_FOUND');
    await api(alice).post(`/subjects/${subject.id}/exam-questions`).send({}).expect(400);
  });

  it('makes study material of a lecture that was uploaded as a list', async () => {
    const other = (await api(alice).post('/subjects').send({ name: 'Wrong place' }).expect(201)).body.subject;
    const { body } = await api(alice).post(`/subjects/${other.id}/exam-questions/upload`).attach('files', TXT).expect(201);
    assert.equal(body.materials[0].role, 'material');
    assert.equal(body.materials[0].status, 'ready');
    assert.deepEqual(body.examQuestions, []);
    await api(alice).post(`/subjects/${other.id}/generate`).send({}).expect(202); // there is something to make notes from
    await api(alice).delete(`/subjects/${other.id}`).expect(204);
  });

  it('keeps the questions of a list when notes are made from it too', async () => {
    const other = (await api(alice).post('/subjects').send({ name: 'Only a list' }).expect(201)).body.subject;
    const { body } = await api(alice).post(`/subjects/${other.id}/exam-questions/upload`).attach('files', PLAIN).expect(201);
    const [list] = body.materials;
    assert.equal(list.role, 'exam_questions');
    const { material } = (await api(alice).patch(`/materials/${list.id}/role`).send({ role: 'material', keepQuestions: true }).expect(200)).body;
    assert.equal(material.role, 'material');
    assert.equal(await models.ExamQuestion.countDocuments({ sourceMaterial: list.id }), 4);
    await api(alice).delete(`/subjects/${other.id}`).expect(204);
  });

  it('frees a subject whose job was lost with its server', async () => {
    const other = (await api(alice).post('/subjects').send({ name: 'Lost job' }).expect(201)).body.subject;
    const scope = { owner: alice.user.id, subject: other.id };
    const job = await models.Job.create({ ...scope, status: 'running', active: true });
    const file = await models.Material.create({ ...scope, originalName: 'scan.pdf', kind: 'pdf', status: 'processing' });
    assert.equal((await api(alice).get(`/jobs/${job.id}`).expect(200)).body.job.status, 'running');
    const old = { $set: { updatedAt: new Date(Date.now() - 5 * 60_000) } };
    await models.Job.updateOne({ _id: job._id }, old, { timestamps: false });
    await models.Material.updateOne({ _id: file._id }, old, { timestamps: false });
    const { latestJob } = (await api(alice).get(`/subjects/${other.id}`).expect(200)).body;
    assert.equal(latestJob.status, 'failed');
    assert.equal(latestJob.step, 'Interrupted');
    assert.equal((await api(alice).get(`/subjects/${other.id}/materials`).expect(200)).body.materials[0].status, 'failed');
    await api(alice).delete(`/subjects/${other.id}`).expect(204);
  });

  it('marks an uploaded material as an exam-question list and back', async () => {
    const [material] = (await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', PLAIN).expect(201)).body.materials;
    assert.equal(material.role, 'material');
    const on = await api(alice).patch(`/materials/${material.id}/role`).send({ role: 'exam_questions' }).expect(200);
    assert.equal(on.body.material.role, 'exam_questions');
    assert.equal(on.body.examQuestionCount, 4);
    assert.equal(await models.ExamQuestion.countDocuments({ sourceMaterial: material.id }), 4);

    // Answers survive a re-parse of the same list.
    const q = await models.ExamQuestion.findOne({ sourceMaterial: material.id, text: /VRIO/ });
    await api(alice).patch(`/exam-questions/${q.id}`).send({ userAnswer: 'Valuable, rare, inimitable, organised.', confidence: 'almost' }).expect(200);
    await api(alice).patch(`/materials/${material.id}/role`).send({ role: 'exam_questions' }).expect(200);
    const again = await models.ExamQuestion.findOne({ sourceMaterial: material.id, text: /VRIO/ });
    assert.equal(again.id, q.id);
    assert.equal(again.userAnswer, 'Valuable, rare, inimitable, organised.');
    assert.equal(again.confidence, 'almost');

    // So do the progress and the written answers, also when the same list is uploaded once more.
    await models.ExamQuestion.updateOne({ _id: q._id }, { $set: { recall: { state: 'once', goodDays: 1, lastDay: '2030-01-07', dueOn: '2030-01-11' }, origin: 'own' } });
    await models.RecallAttempt.create({ owner: q.owner, subject: q.subject, question: q._id, day: '2030-01-07', answer: 'All four.', result: 'full' });
    const second = (await api(alice).post(`/subjects/${subject.id}/exam-questions/upload`).attach('files', PLAIN).expect(201)).body.materials[0];
    const moved = await models.ExamQuestion.find({ subject: subject.id, text: /VRIO/ });
    assert.equal(moved.length, 1);
    assert.equal(moved[0].id, q.id);
    assert.equal(String(moved[0].sourceMaterial), second.id);
    assert.equal(moved[0].recall.state, 'once');
    assert.equal(moved[0].origin, 'own');
    assert.equal(await models.RecallAttempt.countDocuments({ question: moved[0]._id }), 1);
    await api(alice).patch(`/materials/${second.id}/role`).send({ role: 'material' }).expect(200);
    assert.equal(await models.ExamQuestion.countDocuments({ sourceMaterial: second.id }), 0);
    await api(alice).delete(`/materials/${second.id}`).expect(204);
    await api(alice).patch(`/materials/${material.id}/role`).send({ role: 'exam_questions' }).expect(200);

    const off = await api(alice).patch(`/materials/${material.id}/role`).send({ role: 'material' }).expect(200);
    assert.equal(off.body.material.role, 'material');
    assert.equal(await models.ExamQuestion.countDocuments({ sourceMaterial: material.id }), 0);

    // A normal lecture text has no question list.
    const [lecture] = (await api(alice).get(`/subjects/${subject.id}/materials`).expect(200)).body.materials;
    await api(alice).patch(`/materials/${lecture.id}/role`).send({ role: 'banana' }).expect(400);
    await api(bob).patch(`/materials/${lecture.id}/role`).send({ role: 'exam_questions' }).expect(404);
  });

  it('saves the student answer and confidence, validates input', async () => {
    const { examQuestions } = (await api(alice).get(`/subjects/${subject.id}/exam-questions`).expect(200)).body;
    const q = examQuestions[0];
    const res = await api(alice).patch(`/exam-questions/${q.id}`).send({ userAnswer: 'My answer', confidence: 'ready' }).expect(200);
    assert.equal(res.body.examQuestion.userAnswer, 'My answer');
    assert.equal(res.body.examQuestion.confidence, 'ready');
    await api(alice).patch(`/exam-questions/${q.id}`).send({ confidence: 'maybe' }).expect(400);
    await api(alice).patch(`/exam-questions/${q.id}`).send({}).expect(400);
    await api(alice).patch(`/exam-questions/${q.id}`).send({ owner: bob.user.id }).expect(400);
    const cleared = await api(alice).patch(`/exam-questions/${q.id}`).send({ confidence: null }).expect(200);
    assert.equal(cleared.body.examQuestion.confidence, null);
  });

  it('grades a self-test answer against the outline with the local grader', async () => {
    const { examQuestions } = (await api(alice).get(`/subjects/${subject.id}/exam-questions`).expect(200)).body;
    const twoFactor = examQuestions.find((q) => q.text === 'Two-factor theory');
    const good = await api(alice)
      .post(`/exam-questions/${twoFactor.id}/grade`)
      .send({
        answer:
          'Herzberg distinguished hygiene factors such as salary, working conditions and supervision from motivators such as achievement, recognition and responsibility. Hygiene factors only prevent dissatisfaction; motivators create satisfaction and drive performance.',
        saveAnswer: true,
      })
      .expect(200);
    assert.ok(good.body.result.score >= 5, `score ${good.body.result.score}`);
    assert.ok(good.body.result.feedback);
    assert.ok(good.body.result.modelAnswer.length > 20);
    assert.equal(good.body.examQuestion.practice.attempts, 1);
    assert.equal(good.body.examQuestion.practice.bestScore, good.body.result.score);
    assert.match(good.body.examQuestion.userAnswer, /^Herzberg/);

    const poor = await api(alice).post(`/exam-questions/${twoFactor.id}/grade`).send({ answer: 'I do not know.' }).expect(200);
    assert.ok(poor.body.result.score < good.body.result.score);
    assert.equal(poor.body.examQuestion.practice.attempts, 2);
    assert.equal(poor.body.examQuestion.practice.bestScore, good.body.result.score);

    const servant = examQuestions.find((q) => /servant/.test(q.text));
    const none = await api(alice).post(`/exam-questions/${servant.id}/grade`).send({ answer: 'Servant leaders serve.' }).expect(422);
    assert.equal(none.body.error.code, 'NO_OUTLINE');
    await api(alice).post(`/exam-questions/${twoFactor.id}/grade`).send({ answer: '   ' }).expect(400);
    await api(bob).post(`/exam-questions/${twoFactor.id}/grade`).send({ answer: 'x y z' }).expect(404);
  });

  it('keeps other users out', async () => {
    const { examQuestions } = (await api(alice).get(`/subjects/${subject.id}/exam-questions`).expect(200)).body;
    await api(bob).get(`/subjects/${subject.id}/exam-questions`).expect(404);
    await api(bob).post(`/subjects/${subject.id}/exam-questions`).send({ text: '1. What is HRM?' }).expect(404);
    // The 404 can arrive while the file is still being sent; supertest then reports EPIPE/ECONNRESET instead.
    await assert.doesNotReject(async () => {
      for (let attempt = 1; ; attempt += 1) {
        try {
          return await api(bob).post(`/subjects/${subject.id}/exam-questions/upload`).attach('files', PLAIN).expect(404);
        } catch (error) {
          if (!['EPIPE', 'ECONNRESET'].includes(error.code) || attempt === 5) throw error;
        }
      }
    });
    await api(bob).get(`/exam-questions/${examQuestions[0].id}`).expect(404);
    await api(bob).patch(`/exam-questions/${examQuestions[0].id}`).send({ userAnswer: 'hacked' }).expect(404);
    await api(bob).delete(`/exam-questions/${examQuestions[0].id}`).expect(404);
    await api(bob).delete(`/subjects/${subject.id}/exam-questions`).expect(404);
    await api(alice).get('/exam-questions/not-an-id').expect(400);
  });

  it('recomputes matches lazily after a new generation replaced the topics', async () => {
    const before = await models.ExamQuestion.findOne({ subject: subject.id, text: 'Two-factor theory' });
    await generate();
    const topicIds = (await models.Topic.find({ subject: subject.id }).select('_id').lean()).map((t) => String(t._id));
    assert.ok(!topicIds.includes(String(before.matchedTopics[0].topic)));
    const { examQuestions } = (await api(alice).get(`/subjects/${subject.id}/exam-questions`).expect(200)).body;
    const after = examQuestions.find((q) => q.text === 'Two-factor theory');
    assert.ok(topicIds.includes(after.matchedTopics[0].topic));
    assert.equal(after.userAnswer, before.userAnswer); // the student's work is kept
    const rematch = await api(alice).post(`/subjects/${subject.id}/exam-questions/rematch`).expect(200);
    assert.equal(rematch.body.examQuestions.length, examQuestions.length);
  });

  it('searches topics, practice questions and exam questions with highlights, owner-scoped', async () => {
    const res = await api(alice).get('/search').query({ q: 'hygiene factors' }).expect(200);
    assert.equal(res.body.query, 'hygiene factors');
    assert.equal(res.body.groups.length, 1);
    assert.equal(res.body.groups[0].subject.id, subject.id);
    const results = res.body.groups[0].results;
    const types = new Set(results.map((r) => r.type));
    assert.ok(types.has('topic') && types.has('exam_question'), [...types].join());
    assert.equal(results[0].type, 'topic');
    for (const r of results) {
      assert.equal(r.subjectId, subject.id);
      for (const [s, e] of [...r.titleHighlights, ...r.snippetHighlights]) assert.ok(s >= 0 && e > s);
    }
    const hit = results.find((r) => r.snippetHighlights.length);
    const [s, e] = hit.snippetHighlights[0];
    assert.match(hit.snippet.slice(s, e), /hygiene|factor/i);
    // Results are sorted by score.
    const scores = results.map((r) => r.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));

    // Stems: "motivating" finds "motivation"/"motivators".
    const stemmed = await api(alice).get('/search').query({ q: 'motivating' }).expect(200);
    assert.ok(stemmed.body.total > 0);

    // Regex characters are escaped, never interpreted.
    for (const q of ['(.*', '.*?', '[a-z]+', 'a|b', '\\\\', '$where', 'x/y-z']) {
      const r = await api(alice).get('/search').query({ q }).expect(200);
      assert.equal(r.body.total, 0, q);
    }
    await api(alice).get('/search').query({ q: 'x' }).expect(400);
    await api(alice).get('/search').expect(400);
    await api(alice).get('/search').query({ q: 'a'.repeat(101) }).expect(400);
    await api(alice).get('/search').query({ q: 'hygiene', subjectId: 'nope' }).expect(400);
    await api(alice).get('/search').query({ q: 'hygiene', limit: 2 }).expect(200).then((r) => assert.equal(r.body.total, 2));

    const bobSubject = (await api(bob).post('/subjects').send({ name: 'Other' }).expect(201)).body.subject;
    const bobRes = await api(bob).get('/search').query({ q: 'hygiene' }).expect(200);
    assert.equal(bobRes.body.total, 0);
    await api(bob).get('/search').query({ q: 'hygiene', subjectId: subject.id }).expect(404);
    const scoped = await api(alice).get('/search').query({ q: 'hygiene', subjectId: subject.id }).expect(200);
    assert.ok(scoped.body.total > 0);
    await api(alice).get('/search').query({ q: 'hygiene', subjectId: bobSubject.id }).expect(404);
    await request(app).get('/api/v1/search').query({ q: 'hygiene' }).expect(401);
  });

  it('deletes one list, single questions, and everything with the subject', async () => {
    const pasted = await models.ExamQuestion.countDocuments({ subject: subject.id, sourceMaterial: null });
    assert.equal(pasted, 6);
    await api(alice).delete(`/subjects/${subject.id}/exam-questions`).query({ source: 'pasted' }).expect(204);
    assert.equal(await models.ExamQuestion.countDocuments({ subject: subject.id, sourceMaterial: null }), 0);
    const one = await models.ExamQuestion.findOne({ subject: subject.id });
    await api(alice).delete(`/exam-questions/${one.id}`).expect(204);
    await api(alice).delete(`/exam-questions/${one.id}`).expect(404);
    assert.ok((await models.ExamQuestion.countDocuments({ subject: subject.id })) > 0);
    await api(alice).delete(`/subjects/${subject.id}`).expect(204);
    assert.equal(await models.ExamQuestion.countDocuments({ subject: subject.id }), 0);
  });
});
