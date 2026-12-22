import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');
const SCANNED = path.join(FIXTURES_DIR, 'ocr', 'scanned-motivation.pdf');

describe('notes editing, personal notes, highlights, Markdown export and OCR uploads', { skip }, () => {
  let app;
  let request;
  let models;
  let alice;
  let bob;
  let subject;
  let topics;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    put: (url) => request(app).put(`/api/v1${url}`).set('Authorization', user.auth),
    patch: (url) => request(app).patch(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });

  const waitForJob = async (user, jobId, timeoutMs = 30_000) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const { job } = (await api(user).get(`/jobs/${jobId}`).expect(200)).body;
      if (['completed', 'failed'].includes(job.status)) return job;
      if (Date.now() > deadline) throw new Error(`Job still ${job.status}`);
      await sleep(150);
    }
  };

  const generate = async (body = {}) => {
    const { job } = (await api(alice).post(`/subjects/${subject.id}/generate`).send(body).expect(202)).body;
    const done = await waitForJob(alice, job.id);
    assert.equal(done.status, 'completed', done.error);
    return (await api(alice).get(`/subjects/${subject.id}/topics`).expect(200)).body.topics;
  };

  before(async () => {
    ({ app, request, models } = await startTestApp({ withQueue: true }));
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    subject = (await api(alice).post('/subjects').send({ name: 'Organisational Behaviour' }).expect(201)).body.subject;
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).expect(201);
    topics = await generate({ parts: ['notes', 'questions'] });
    assert.ok(topics.length >= 3, 'the fixture yields several topics');
  });
  after(async () => {
    const { waitForOcrIdle } = await import('../../src/services/ocr.service.js');
    await waitForOcrIdle();
    await stopTestApp();
  });

  it('edits title, summary and explanation, tracks edited fields and bumps updatedAt', async () => {
    const t = topics[0];
    const res = await api(alice)
      .patch(`/topics/${t.id}`)
      .send({ title: 'My renamed topic', summary: 'My summary', explanation: '## Mine\n\nSome **bold** text.', baseUpdatedAt: t.updatedAt })
      .expect(200);
    const edited = res.body.topic;
    assert.equal(edited.title, 'My renamed topic');
    assert.equal(edited.editedByUser, true);
    assert.deepEqual(edited.editedFields.sort(), ['explanation', 'summary', 'title']);
    assert.equal(edited.original.title, t.title);
    assert.ok(new Date(edited.updatedAt) > new Date(t.updatedAt));

    // Stale editor → 409; reset restores the generated text.
    const stale = await api(alice).patch(`/topics/${t.id}`).send({ summary: 'x', baseUpdatedAt: t.updatedAt }).expect(409);
    assert.equal(stale.body.error.code, 'TOPIC_CHANGED');
    const reset = (await api(alice).patch(`/topics/${t.id}`).send({ reset: ['summary'] }).expect(200)).body.topic;
    assert.equal(reset.summary, t.summary);
    assert.deepEqual(reset.editedFields.sort(), ['explanation', 'title']);
    topics[0] = reset;
  });

  it('hides, restores and adds key points / key terms (stored as visible lists + own + hidden)', async () => {
    const t = topics[1];
    const [first, ...rest] = t.keyPoints;
    const res = await api(alice)
      .patch(`/topics/${t.id}`)
      .send({
        keyPoints: [...rest, 'My own key point'],
        keyTerms: [...t.keyTerms, { term: 'Self-made term', definition: 'Written by me' }],
      })
      .expect(200);
    const edited = res.body.topic;
    assert.ok(!edited.keyPoints.includes(first));
    assert.deepEqual(edited.hidden.keyPoints, [first]);
    assert.deepEqual(edited.own.keyPoints, ['My own key point']);
    assert.deepEqual(edited.own.keyTerms, ['Self-made term']);
    assert.ok(edited.editedFields.includes('keyPoints'));
    // The glossary/flashcards read keyTerms: the own term is there.
    assert.ok(edited.keyTerms.some((k) => k.term === 'Self-made term'));
    // Restore.
    const restored = (await api(alice).patch(`/topics/${t.id}`).send({ keyPoints: [first, ...edited.keyPoints] }).expect(200)).body.topic;
    assert.deepEqual(restored.hidden.keyPoints, []);
    topics[1] = restored;
  });

  it('validates edits (size limits, unknown fields) and scopes them to the owner', async () => {
    const t = topics[2];
    await api(alice).patch(`/topics/${t.id}`).send({}).expect(400);
    await api(alice).patch(`/topics/${t.id}`).send({ title: '' }).expect(400);
    await api(alice).patch(`/topics/${t.id}`).send({ title: 'x'.repeat(301) }).expect(400);
    await api(alice).patch(`/topics/${t.id}`).send({ explanation: 'x'.repeat(60_001) }).expect(400);
    await api(alice).patch(`/topics/${t.id}`).send({ keyPoints: Array.from({ length: 61 }, (_, i) => `p${i}`) }).expect(400);
    await api(alice).patch(`/topics/${t.id}`).send({ owner: bob.user.id, title: 'x' }).expect(400);
    await api(bob).patch(`/topics/${t.id}`).send({ title: 'Hacked' }).expect(404);
    await api(bob).put(`/topics/${t.id}/note`).send({ body: 'x' }).expect(404);
    await api(bob).get(`/subjects/${subject.id}/topic-notes`).expect(404);
    await api(bob).get(`/subjects/${subject.id}/export/markdown`).expect(404);
    await api(alice).patch('/topics/not-an-id').send({ title: 'x' }).expect(400);
  });

  it('reorders topics (full list only)', async () => {
    const ids = topics.map((t) => t.id);
    const reversed = [...ids].reverse();
    const res = await api(alice).put(`/subjects/${subject.id}/topics/order`).send({ topicIds: reversed }).expect(200);
    assert.deepEqual(res.body.topics.map((t) => t.id), reversed);
    assert.ok(res.body.topics.every((t) => t.orderedByUser));
    const partial = await api(alice).put(`/subjects/${subject.id}/topics/order`).send({ topicIds: reversed.slice(1) }).expect(409);
    assert.equal(partial.body.error.code, 'TOPICS_CHANGED');
    await api(alice).put(`/subjects/${subject.id}/topics/order`).send({ topicIds: [reversed[0], reversed[0]] }).expect(409);
    await api(alice).put(`/subjects/${subject.id}/topics/order`).send({ topicIds: ids }).expect(200);
  });

  it('saves personal notes and highlights (text-quote anchors), removes them', async () => {
    const t = topics[2];
    await api(alice).put(`/topics/${t.id}/note`).send({ body: 'x'.repeat(20_001) }).expect(400);
    const saved = (await api(alice).put(`/topics/${t.id}/note`).send({ body: 'My **own** note' }).expect(200)).body.note;
    assert.equal(saved.body, 'My **own** note');
    assert.equal(saved.topicTitle, t.title);
    const exact = t.explanation.replace(/[#*_]/g, '').trim().split(/\s+/).slice(0, 3).join(' ');
    const added = await api(alice).post(`/topics/${t.id}/highlights`).send({ exact, prefix: '', suffix: ' x', color: 'green' }).expect(201);
    const highlightId = added.body.highlight.id;
    assert.ok(highlightId);
    await api(alice).post(`/topics/${t.id}/highlights`).send({ exact: '   ' }).expect(400);
    await api(alice).post(`/topics/${t.id}/highlights`).send({ exact, color: 'purple' }).expect(400);
    const recolored = (await api(alice).patch(`/topics/${t.id}/highlights/${highlightId}`).send({ color: 'pink' }).expect(200)).body.note;
    assert.equal(recolored.highlights[0].color, 'pink');
    const list = (await api(alice).get(`/subjects/${subject.id}/topic-notes`).expect(200)).body.notes;
    assert.equal(list.length, 1);
    await api(bob).delete(`/topics/${t.id}/highlights/${highlightId}`).expect(404);

    // A second topic with only a highlight: removing it deletes the (now empty) note.
    const other = topics[0];
    const h = (await api(alice).post(`/topics/${other.id}/highlights`).send({ exact: 'bold' }).expect(201)).body.highlight;
    const removed = await api(alice).delete(`/topics/${other.id}/highlights/${h.id}`).expect(200);
    assert.equal(removed.body.note, null);
  });

  it('exports Markdown (selected topics, glossary, questions with answers, personal notes)', async () => {
    const res = await api(alice)
      .get(`/subjects/${subject.id}/export/markdown?topicIds=${topics[2].id},${topics[1].id},${topics[0].id}&questions=true&glossary=true&personal=true`)
      .expect(200);
    assert.match(res.headers['content-type'], /text\/markdown/);
    assert.match(res.headers['content-disposition'], /attachment; filename="Organisational-Behaviour-notes\.md"/);
    assert.equal(res.headers['x-topic-count'], '3');
    assert.match(res.text, /#### Mine/, 'topic headings are demoted under the topic heading');
    const md = res.text;
    assert.match(md, /^# Organisational Behaviour/);
    assert.ok(md.indexOf('My renamed topic') < md.indexOf(topics[2].title), 'course order');
    assert.match(md, /My \*\*own\*\* note/);
    assert.match(md, /## Glossary/);
    assert.match(md, /Practice questions/);
    await api(alice).get(`/subjects/${subject.id}/export/markdown?topicIds=nope`).expect(400);
  });

  it('"Keep my edits" regeneration preserves edited topics (same ids), notes and highlights', async () => {
    const before = (await api(alice).get(`/subjects/${subject.id}/topics`).expect(200)).body.topics;
    const renamed = before.find((t) => t.title === 'My renamed topic');
    const withOwnItems = before.find((t) => t.id === topics[1].id);
    const annotated = before.find((t) => t.id === topics[2].id);
    // Hide one key point on topic 1 so the hidden list has to survive.
    const hiddenPoint = withOwnItems.keyPoints[0];
    await api(alice).patch(`/topics/${withOwnItems.id}`).send({ keyPoints: withOwnItems.keyPoints.slice(1) }).expect(200);

    const after = await generate({ parts: ['notes'] });
    const keptRenamed = after.find((t) => t.id === renamed.id);
    assert.ok(keptRenamed, 'the renamed topic keeps its id');
    assert.equal(keptRenamed.title, 'My renamed topic');
    assert.equal(keptRenamed.explanation, '## Mine\n\nSome **bold** text.');
    const keptOwn = after.find((t) => t.id === withOwnItems.id);
    assert.ok(keptOwn.keyPoints.includes('My own key point'));
    assert.ok(!keptOwn.keyPoints.includes(hiddenPoint));
    assert.ok(keptOwn.keyTerms.some((k) => k.term === 'Self-made term'));
    assert.ok(after.some((t) => t.id === annotated.id), 'a topic with personal notes keeps its id');
    const notes = (await api(alice).get(`/subjects/${subject.id}/topic-notes`).expect(200)).body.notes;
    assert.equal(notes.length, 1);
    assert.equal(notes[0].topic, annotated.id);
    assert.equal(notes[0].highlights.length, 1);
    assert.deepEqual(after.map((t) => t.order), after.map((_, i) => i));
  });

  it('"Replace everything" regenerates edited topics; personal notes are re-linked by title', async () => {
    const before = (await api(alice).get(`/subjects/${subject.id}/topics`).expect(200)).body.topics;
    const annotatedTitle = before.find((t) => t.id === topics[2].id).title;
    // A renamed topic with a note: the note follows the GENERATED title after "Replace everything".
    const renamed = before.find((t) => t.title === 'My renamed topic');
    await api(alice).put(`/topics/${renamed.id}/note`).send({ body: 'Note on a renamed topic' }).expect(200);
    const after = await generate({ parts: ['notes'], keepEdits: false });
    assert.ok(!after.some((t) => t.title === 'My renamed topic'));
    assert.ok(!after.some((t) => before.some((b) => b.id === t.id)), 'all topics are new');
    assert.ok(after.every((t) => !t.editedByUser));
    const notes = (await api(alice).get(`/subjects/${subject.id}/topic-notes`).expect(200)).body.notes;
    assert.equal(notes.length, 2);
    const annotatedNote = notes.find((n) => n.body === 'My **own** note');
    const target = after.find((t) => t.id === annotatedNote.topic);
    assert.ok(target, 'note re-linked to a new topic');
    assert.equal(target.title, annotatedTitle);
    const renamedNote = notes.find((n) => n.body === 'Note on a renamed topic');
    assert.equal(after.find((t) => t.id === renamedNote.topic)?.title, renamed.original.title);
    const job = (await api(alice).post(`/subjects/${subject.id}/generate`).send({ keepEdits: 'no' }).expect(400)).body;
    assert.equal(job.error.code, 'VALIDATION_ERROR');
  });

  it('runs OCR in the background for a scanned PDF and marks the material', async () => {
    const res = await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', SCANNED).expect(201);
    const [material] = res.body.materials;
    assert.equal(material.status, 'processing');
    assert.equal(material.text, undefined);
    let current = material;
    const deadline = Date.now() + 60_000;
    while (current.status === 'processing') {
      if (Date.now() > deadline) throw new Error('OCR did not finish');
      await sleep(300);
      current = (await api(alice).get(`/subjects/${subject.id}/materials`).expect(200)).body.materials.find((m) => m.id === material.id);
    }
    assert.equal(current.status, 'ready', current.error);
    assert.equal(current.ocr, true);
    assert.equal(current.ocrInfo.ocrPages, 2);
    assert.ok(current.charCount > 300);
    const stored = await models.Material.findById(material.id).select('+text').lean();
    assert.match(stored.text, /hierarchy of needs/i);
  });

  it('OCR that finds nothing keeps the friendly failure; deleting the subject removes notes', async () => {
    const { buildPdf } = await import('../helpers/documents.js');
    const other = (await api(alice).post('/subjects').send({ name: 'Scans' }).expect(201)).body.subject;
    const res = await api(alice).post(`/subjects/${other.id}/materials`).attach('files', buildPdf([[]]), 'blank-scan.pdf').expect(201);
    const { waitForOcrIdle } = await import('../../src/services/ocr.service.js');
    await waitForOcrIdle();
    const failed = (await api(alice).get(`/subjects/${other.id}/materials`).expect(200)).body.materials.find((m) => m.id === res.body.materials[0].id);
    assert.equal(failed.status, 'failed');
    assert.match(failed.error, /No readable text found/);

    await api(alice).delete(`/subjects/${subject.id}`).expect(204);
    assert.equal(await models.TopicNote.countDocuments({ subject: subject.id }), 0);
  });
});
