import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';
import { buildDocx, buildPptx } from '../helpers/documents.js';

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');
const MD = path.join(FIXTURES_DIR, 'strategy-notes.md');

describe('subjects and materials API', { skip }, () => {
  let app;
  let request;
  let models;
  let alice;
  let bob;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    patch: (url) => request(app).patch(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });

  const createSubject = async (user, body = { name: 'Organizational Behaviour' }) =>
    (await api(user).post('/subjects').send(body).expect(201)).body.subject;

  const uploadedFilesLeft = async () => {
    const { env } = await import('../../src/config/env.js');
    try {
      return (await fs.readdir(env.UPLOAD_DIR)).length;
    } catch {
      return 0;
    }
  };

  before(async () => {
    ({ app, request, models } = await startTestApp());
    alice = await registerUser(request, app, { preferredLanguage: 'az' });
    bob = await registerUser(request, app);
  });
  after(stopTestApp);

  it('requires authentication', async () => {
    const res = await request(app).get('/api/v1/subjects').expect(401);
    assert.equal(res.body.error.code, 'UNAUTHORIZED');
  });

  it('creates a subject defaulting the language to the user preference', async () => {
    const subject = await createSubject(alice, { name: 'Business Design', description: 'BDM', examDate: '2027-01-20' });
    assert.equal(subject.language, 'az');
    assert.equal(subject.name, 'Business Design');
    assert.equal(subject.examDate, '2027-01-20T00:00:00.000Z');
    assert.ok(subject.id);
    assert.equal(subject.owner, alice.user.id);
    assert.equal(subject._id, undefined);
    assert.equal(subject.__v, undefined);

    const explicit = await createSubject(alice, { name: 'Banking', language: 'en' });
    assert.equal(explicit.language, 'en');
  });

  it('validates subject input', async () => {
    const res = await api(alice).post('/subjects').send({ name: 'X', language: 'xx', examDate: '20-01-2027' }).expect(400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    const paths = res.body.error.details.map((d) => d.path).sort();
    assert.deepEqual(paths, ['examDate', 'language', 'name']);
    await api(alice).get('/subjects/not-an-id').expect(400);
  });

  it('updates a subject and clears the exam date with null', async () => {
    const subject = await createSubject(alice, { name: 'Leadership', examDate: '2027-01-10' });
    const res = await api(alice).patch(`/subjects/${subject.id}`).send({ examDate: null, language: 'tr' }).expect(200);
    assert.equal(res.body.subject.examDate, null);
    assert.equal(res.body.subject.language, 'tr');
    assert.equal(res.body.subject.name, 'Leadership');
    await api(alice).patch(`/subjects/${subject.id}`).send({}).expect(400);
  });

  it('stores examDate as UTC midnight of the calendar date the client wrote', async () => {
    const fromDateTime = await createSubject(alice, { name: 'Late Evening', examDate: '2027-01-20T23:30:00+04:00' });
    assert.equal(fromDateTime.examDate, '2027-01-20T00:00:00.000Z');
    const fromUtc = await createSubject(alice, { name: 'Early Morning', examDate: '2027-01-20T01:00:00Z' });
    assert.equal(fromUtc.examDate, '2027-01-20T00:00:00.000Z');
  });

  it('isolates users: another user gets 404 on every subject route', async () => {
    const subject = await createSubject(alice, { name: 'Private Subject' });
    const id = subject.id;
    for (const res of await Promise.all([
      api(bob).get(`/subjects/${id}`),
      api(bob).patch(`/subjects/${id}`).send({ name: 'Hacked' }),
      api(bob).delete(`/subjects/${id}`),
      api(bob).get(`/subjects/${id}/materials`),
      api(bob).get(`/subjects/${id}/topics`),
      api(bob).get(`/subjects/${id}/questions`),
      api(bob).get(`/subjects/${id}/plan`),
      api(bob).get(`/subjects/${id}/mock-exams`),
      api(bob).post(`/subjects/${id}/mock-exams`).send({}),
      api(bob).post(`/subjects/${id}/generate`).send({}),
      api(bob).post(`/subjects/${id}/materials`).attach('files', TXT),
    ])) {
      assert.equal(res.status, 404, `${res.req.method} ${res.req.path}`);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    }
    const list = await api(bob).get('/subjects').expect(200);
    assert.ok(!list.body.subjects.some((s) => s.id === id));
    assert.equal((await models.Subject.findById(id)).name, 'Private Subject');
  });

  it('uploads .txt and .md files, stores text but never returns it, deletes temp files', async () => {
    const subject = await createSubject(alice, { name: 'Upload Subject' });
    const res = await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).attach('files', MD).expect(201);
    assert.equal(res.body.materials.length, 2);
    for (const material of res.body.materials) {
      assert.equal(material.status, 'ready');
      assert.equal(material.kind, 'text');
      assert.equal(material.text, undefined);
      assert.ok(material.charCount > 100);
    }
    assert.deepEqual(res.body.materials.map((m) => m.originalName), ['organizational-behaviour.txt', 'strategy-notes.md']);

    const stored = await models.Material.findById(res.body.materials[0].id).select('+text');
    assert.match(stored.text, /Herzberg/);

    const list = await api(alice).get(`/subjects/${subject.id}/materials`).expect(200);
    assert.equal(list.body.materials.length, 2);
    assert.ok(list.body.materials.every((m) => m.text === undefined));
    assert.equal(await uploadedFilesLeft(), 0);
  });

  it('accepts generated .docx and .pptx files and UTF-8 file names', async () => {
    const subject = await createSubject(alice, { name: 'Office Files' });
    const docx = await buildDocx(['Motivasiya nəzəriyyələri', 'Maslow and Herzberg']);
    const pptx = await buildPptx([{ number: 1, lines: ['Slide about RBV'] }, { number: 2, lines: ['VRIO'] }]);
    const res = await api(alice)
      .post(`/subjects/${subject.id}/materials`)
      .attach('files', docx, 'Mühazirə 1.docx')
      .attach('files', pptx, 'slides.PPTX')
      .expect(201);
    const [docxMaterial, pptxMaterial] = res.body.materials;
    assert.equal(docxMaterial.status, 'ready');
    assert.equal(docxMaterial.kind, 'docx');
    assert.equal(docxMaterial.originalName, 'Mühazirə 1.docx');
    assert.equal(pptxMaterial.status, 'ready');
    assert.equal(pptxMaterial.kind, 'pptx');
    assert.equal(pptxMaterial.pageCount, 2);
    assert.equal(await uploadedFilesLeft(), 0);
  });

  it('stores unreadable files as failed without failing the batch', async () => {
    const subject = await createSubject(alice, { name: 'Mixed Batch' });
    const res = await api(alice)
      .post(`/subjects/${subject.id}/materials`)
      .attach('files', Buffer.from('   \n\n  '), 'empty.txt')
      .attach('files', Buffer.from('not really a pdf'), 'broken.pdf')
      .attach('files', TXT)
      .expect(201);
    const [empty, broken, good] = res.body.materials;
    assert.equal(empty.status, 'failed');
    assert.match(empty.error, /No readable text/);
    assert.equal(broken.status, 'failed');
    assert.ok(broken.error);
    assert.equal(good.status, 'ready');
    assert.equal(await uploadedFilesLeft(), 0);
  });

  it('rejects unsupported file types with 415 and missing files with 400', async () => {
    const subject = await createSubject(alice, { name: 'Bad Uploads' });
    const res = await api(alice)
      .post(`/subjects/${subject.id}/materials`)
      .attach('files', Buffer.from('MZ fake binary'), 'setup.exe')
      .expect(415);
    assert.equal(res.body.error.code, 'UNSUPPORTED_FILE_TYPE');
    await api(alice).post(`/subjects/${subject.id}/materials`).field('note', 'no files').expect(400);
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('wrongField', TXT).expect(400);
    assert.equal(await models.Material.countDocuments({ subject: subject.id }), 0);
    assert.equal(await uploadedFilesLeft(), 0);
  });

  it('caps materials per subject with 409 MATERIAL_LIMIT_REACHED', async () => {
    const { env } = await import('../../src/config/env.js');
    const subject = await createSubject(alice, { name: 'Full Subject' });
    const filler = Array.from({ length: env.MAX_MATERIALS_PER_SUBJECT - 1 }, (_, i) => ({
      owner: alice.user.id, subject: subject.id, originalName: `old-${i}.txt`, kind: 'text', status: 'ready', text: 'x',
    }));
    await models.Material.insertMany(filler);

    const tooMany = await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).attach('files', MD).expect(409);
    assert.equal(tooMany.body.error.code, 'MATERIAL_LIMIT_REACHED');
    assert.match(tooMany.body.error.message, new RegExp(`up to ${env.MAX_MATERIALS_PER_SUBJECT} materials`));
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).expect(201);
    // Full: rejected before the upload is even read.
    const full = await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', MD).expect(409);
    assert.equal(full.body.error.code, 'MATERIAL_LIMIT_REACHED');
    assert.equal(await models.Material.countDocuments({ subject: subject.id }), env.MAX_MATERIALS_PER_SUBJECT);
    assert.equal(await uploadedFilesLeft(), 0);
  });

  it('deletes a material (owner only)', async () => {
    const subject = await createSubject(alice, { name: 'Delete Material' });
    const upload = await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).expect(201);
    const materialId = upload.body.materials[0].id;
    await api(bob).delete(`/materials/${materialId}`).expect(404);
    await api(alice).delete(`/materials/${materialId}`).expect(204);
    await api(alice).delete(`/materials/${materialId}`).expect(404);
  });

  it('lists subjects with counts and returns details with stats', async () => {
    const subject = await createSubject(alice, { name: 'Counted Subject' });
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).attach('files', MD).expect(201);
    await models.Topic.create({ owner: alice.user.id, subject: subject.id, order: 0, title: 'Maslow' });
    await models.Question.create([
      { owner: alice.user.id, subject: subject.id, type: 'open', prompt: 'Explain Maslow.' },
      { owner: alice.user.id, subject: subject.id, type: 'mcq', prompt: 'Pick one', options: ['a', 'b', 'c'], correctOptionIndex: 1 },
    ]);
    await models.MockExam.create([
      { owner: alice.user.id, subject: subject.id, status: 'completed', totalScore: 6.5 },
      { owner: alice.user.id, subject: subject.id, status: 'completed', totalScore: 8.2 },
      { owner: alice.user.id, subject: subject.id },
    ]);

    const list = await api(alice).get('/subjects').expect(200);
    const listed = list.body.subjects.find((s) => s.id === subject.id);
    assert.equal(listed.materialCount, 2);
    assert.equal(listed.topicCount, 1);
    assert.equal(listed.questionCount, 2);
    const empty = list.body.subjects.find((s) => s.name === 'Business Design');
    assert.equal(empty.materialCount, 0);

    const details = await api(alice).get(`/subjects/${subject.id}`).expect(200);
    assert.equal(details.body.subject.id, subject.id);
    assert.equal(details.body.materials.length, 2);
    assert.ok(details.body.materials.every((m) => m.text === undefined));
    assert.deepEqual(details.body.stats, { topicCount: 1, questionCount: 2, mockExamCount: 3, bestScore: 8.2 });
    assert.equal(details.body.latestJob, null);
  });

  it('deleting a subject cascades to all of its data', async () => {
    const subject = await createSubject(alice, { name: 'Cascade Subject' });
    const keep = await createSubject(alice, { name: 'Keep Subject' });
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).expect(201);
    await api(alice).post(`/subjects/${keep.id}/materials`).attach('files', TXT).expect(201);
    const scope = { owner: alice.user.id, subject: subject.id };
    await models.Topic.create({ ...scope, order: 0, title: 'T' });
    await models.Question.create({ ...scope, type: 'open', prompt: 'Q?' });
    await models.MockExam.create({ ...scope });
    await models.StudyPlan.create({ ...scope });
    await models.Job.create({ ...scope, status: 'completed' });

    await api(alice).delete(`/subjects/${subject.id}`).expect(204);
    await api(alice).get(`/subjects/${subject.id}`).expect(404);
    for (const Model of [models.Material, models.Topic, models.Question, models.MockExam, models.StudyPlan, models.Job]) {
      assert.equal(await Model.countDocuments({ subject: subject.id }), 0, Model.modelName);
    }
    assert.equal(await models.Material.countDocuments({ subject: keep.id }), 1);
  });
});
