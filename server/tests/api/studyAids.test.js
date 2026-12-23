import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');

describe('cheat sheet and concept map', { skip }, () => {
  let app;
  let request;
  let alice;
  let bob;
  let subject;
  let topics;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    patch: (url) => request(app).patch(`/api/v1${url}`).set('Authorization', user.auth),
  });

  before(async () => {
    ({ app, request } = await startTestApp({ withQueue: true }));
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    subject = (await api(alice).post('/subjects').send({ name: 'Organisational Behaviour' }).expect(201)).body.subject;
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).expect(201);
    const { job } = (await api(alice).post(`/subjects/${subject.id}/generate`).send({ parts: ['notes', 'questions'] }).expect(202)).body;
    for (let i = 0; i < 300; i += 1) {
      const { status, error } = (await api(alice).get(`/jobs/${job.id}`).expect(200)).body.job;
      if (status === 'completed') break;
      if (status === 'failed') throw new Error(error);
      await sleep(100);
    }
    topics = (await api(alice).get(`/subjects/${subject.id}/topics`).expect(200)).body.topics;
    assert.ok(topics.length >= 3);
  });
  after(stopTestApp);

  it('returns ranked cheat-sheet content that follows the student’s edits', async () => {
    const withTerms = topics.find((t) => t.keyTerms.length >= 2);
    const hiddenTerm = withTerms.keyTerms[0];
    await api(alice)
      .patch(`/topics/${withTerms.id}`)
      .send({ title: 'Renamed by me', keyTerms: withTerms.keyTerms.slice(1) })
      .expect(200);
    await api(alice).post(`/subjects/${subject.id}/exam-questions`).send({ text: `1. Explain ${withTerms.keyTerms[1].term}.` }).expect(201);

    const { cheatSheet } = (await api(alice).get(`/subjects/${subject.id}/cheatsheet`).expect(200)).body;
    assert.equal(cheatSheet.subject.name, 'Organisational Behaviour');
    assert.equal(cheatSheet.topics.length, topics.length);
    const renamed = cheatSheet.topics.find((t) => t.id === withTerms.id);
    assert.equal(renamed.title, 'Renamed by me');
    assert.ok(!renamed.items.some((i) => i.term === hiddenTerm.term), 'hidden key terms are not on the sheet');
    assert.ok(renamed.examQuestionCount >= 1);
    const examTerm = renamed.items.find((i) => i.term === withTerms.keyTerms[1].term);
    assert.ok(examTerm.reasons.includes('exam'));

    const items = cheatSheet.topics.flatMap((t) => t.items);
    assert.ok(items.length >= topics.length, `${items.length} items`);
    const ranks = items.map((i) => i.rank).sort((a, b) => a - b);
    assert.deepEqual(ranks, items.map((_, i) => i + 1));
    for (const item of items) {
      assert.ok(['term', 'framework', 'formula', 'list', 'point'].includes(item.kind));
      assert.equal(typeof item.score, 'number');
      assert.match(item.id, /^[a-z]-[a-f\d]{12}$/);
    }

    await api(bob).get(`/subjects/${subject.id}/cheatsheet`).expect(404);
    await request(app).get(`/api/v1/subjects/${subject.id}/cheatsheet`).expect(401);
    await api(alice).get('/subjects/not-an-id/cheatsheet').expect(400);
  });

  it('returns a concept map of topics and key terms', async () => {
    const { conceptMap } = (await api(alice).get(`/subjects/${subject.id}/concept-map`).expect(200)).body;
    const topicNodes = conceptMap.nodes.filter((n) => n.type === 'topic');
    const termNodes = conceptMap.nodes.filter((n) => n.type === 'term');
    assert.equal(topicNodes.length, topics.length);
    // The key terms that are still on the topics: the hidden one is not on the map.
    const current = (await api(alice).get(`/subjects/${subject.id}/topics`).expect(200)).body.topics;
    const terms = new Set(current.flatMap((t) => t.keyTerms.map((k) => k.term)));
    assert.ok(terms.size >= 1);
    assert.deepEqual(new Set(termNodes.map((n) => n.label)), terms);
    assert.ok(conceptMap.nodes.length <= 300);
    assert.ok(topicNodes.some((n) => n.label === 'Renamed by me'));
    const ids = new Set(conceptMap.nodes.map((n) => n.id));
    assert.ok(conceptMap.edges.length >= termNodes.length);
    for (const e of conceptMap.edges) assert.ok(ids.has(e.source) && ids.has(e.target));
    assert.ok(conceptMap.edges.some((e) => e.kind === 'contains'));
    for (const n of termNodes) assert.ok(n.definition && n.topicIds.length);

    await api(bob).get(`/subjects/${subject.id}/concept-map`).expect(404);
  });
});
