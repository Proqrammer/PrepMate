import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';
import { noonToday, startClockAt } from '../helpers/clock.js';

startClockAt(noonToday()); // "today" must not end while the tests run

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');
const DAY = 86_400_000;

describe('flashcards API (spaced repetition + export)', { skip }, () => {
  let app;
  let request;
  let models;
  let alice;
  let bob;
  let subject;
  let topicA;
  let topicB;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    patch: (url) => request(app).patch(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });

  /** Simulates a (re)generation: replaces the subject's topics and questions with new documents. */
  const writePack = async (owner, subjectId, { terms, questions }) => {
    await models.Topic.deleteMany({ subject: subjectId });
    await models.Question.deleteMany({ subject: subjectId });
    const [a, b] = await models.Topic.insertMany([
      { owner, subject: subjectId, order: 0, title: 'Organisational culture', keyTerms: terms.slice(0, 2) },
      { owner, subject: subjectId, order: 1, title: 'Motivation', keyTerms: terms.slice(2) },
    ]);
    await models.Question.insertMany(
      questions.map((q, i) => ({ owner, subject: subjectId, topic: i % 2 ? b._id : a._id, ...q })),
    );
    return [a, b];
  };

  const TERMS = [
    { term: 'Culture', definition: 'Shared values, beliefs and norms of an organisation.' },
    { term: 'Artefacts', definition: 'Visible elements of culture such as dress and rituals.' },
    { term: 'Hygiene factors', definition: 'Conditions that prevent dissatisfaction (Herzberg).' },
  ];
  const QUESTIONS = [
    {
      type: 'mcq',
      prompt: 'Which term describes shared values and norms?',
      options: ['Culture', 'Structure', 'Strategy', 'Power'],
      correctOptionIndex: 0,
      explanation: 'Culture is the shared values and norms.',
    },
    { type: 'open', prompt: 'Explain the two-factor theory.', modelAnswer: 'Hygiene factors and motivators…' },
  ];

  before(async () => {
    ({ app, request, models } = await startTestApp());
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    subject = (await api(alice).post('/subjects').send({ name: 'Organizational Behaviour' }).expect(201)).body.subject;
    [topicA, topicB] = await writePack(alice.user.id, subject.id, { terms: TERMS, questions: QUESTIONS });
  });
  after(stopTestApp);

  it('requires authentication and ownership', async () => {
    await request(app).get(`/api/v1/subjects/${subject.id}/flashcards`).expect(401);
    await request(app).get('/api/v1/flashcards/queue').expect(401);
    const res = await api(bob).get(`/subjects/${subject.id}/flashcards`).expect(404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
    await api(bob).get(`/subjects/${subject.id}/flashcards/queue`).expect(404);
    await api(bob).get(`/subjects/${subject.id}/flashcards/export`).expect(404);
    await api(alice).get('/subjects/nope/flashcards').expect(400);
  });

  it('derives cards from key terms and questions on first read', async () => {
    const res = await api(alice).get(`/subjects/${subject.id}/flashcards`).expect(200);
    assert.equal(res.body.total, 5);
    const fronts = res.body.cards.map((c) => c.front.split('\n')[0]);
    assert.deepEqual(fronts, [
      'Culture',
      'Artefacts',
      'Which term describes shared values and norms?',
      'Hygiene factors',
      'Explain the two-factor theory.',
    ]);
    const term = res.body.cards[0];
    assert.equal(term.back, TERMS[0].definition);
    assert.equal(term.topic, String(topicA._id));
    assert.equal(term.topicTitle, 'Organisational culture');
    assert.equal(term.source.kind, 'term');
    assert.equal(term.state, 'new');
    assert.equal(term.bucket, 'new');
    assert.equal(term.editable, false);
    assert.equal(term.owner, alice.user.id);
    assert.equal(term.source.key, undefined, 'internal key is not exposed');
    const mcq = res.body.cards[2];
    assert.equal(mcq.questionType, 'mcq');
    assert.match(mcq.front, /A\) Culture\nB\) Structure/);
    assert.match(mcq.back, /^A\) Culture\n\nCulture is the shared values/);
    const open = res.body.cards[4];
    assert.equal(open.back, 'Hygiene factors and motivators…');
    assert.equal(open.topic, String(topicB._id));
  });

  it('filters the card list', async () => {
    const url = `/subjects/${subject.id}/flashcards`;
    assert.equal((await api(alice).get(`${url}?kind=term`).expect(200)).body.cards.length, 3);
    assert.equal((await api(alice).get(`${url}?kind=question`).expect(200)).body.cards.length, 2);
    assert.equal((await api(alice).get(`${url}?topicId=${topicB._id}`).expect(200)).body.cards.length, 2);
    assert.equal((await api(alice).get(`${url}?q=herzberg`).expect(200)).body.cards.length, 1);
    assert.equal((await api(alice).get(`${url}?q=${encodeURIComponent('(.*')}`).expect(200)).body.cards.length, 0);
    assert.equal((await api(alice).get(`${url}?state=new`).expect(200)).body.cards.length, 5);
    assert.equal((await api(alice).get(`${url}?state=mature`).expect(200)).body.cards.length, 0);
    await api(alice).get(`${url}?state=weird`).expect(400);
  });

  it('serves a queue of new cards with answer previews', async () => {
    const res = await api(alice).get(`/subjects/${subject.id}/flashcards/queue?tzOffset=-240`).expect(200);
    assert.deepEqual(res.body.counts, { new: 5, learning: 0, review: 0, total: 5 });
    assert.equal(res.body.cards.length, 5);
    const [first] = res.body.cards;
    assert.equal(first.front, 'Culture');
    assert.equal(first.subjectName, 'Organizational Behaviour');
    assert.deepEqual(
      Object.fromEntries(Object.entries(first.preview).map(([k, v]) => [k, v.label])),
      { again: '1m', hard: '6m', good: '10m', easy: '4d' },
    );
    await api(alice).get(`/subjects/${subject.id}/flashcards/queue?tzOffset=5000`).expect(400);
  });

  it('answers cards; the server schedules them and logs the review', async () => {
    const { cards } = (await api(alice).get(`/subjects/${subject.id}/flashcards/queue`).expect(200)).body;
    const culture = cards[0];

    let res = await api(alice).post(`/flashcards/${culture.id}/answer`).send({ rating: 'good', durationMs: 4200 }).expect(200);
    assert.equal(res.body.card.state, 'learning');
    assert.equal(res.body.card.step, 1);
    const dueIn = new Date(res.body.card.due) - Date.now();
    assert.ok(dueIn > 9 * 60_000 && dueIn <= 10 * 60_000, `due in ${dueIn} ms`);

    // Learning card due within the learn-ahead window (20 min): counted, but the other cards come first.
    let queue = (await api(alice).get(`/subjects/${subject.id}/flashcards/queue`).expect(200)).body;
    assert.deepEqual(queue.counts, { new: 4, learning: 1, review: 0, total: 5 });
    assert.equal(queue.cards.length, 4);
    assert.ok(!queue.cards.some((c) => c.id === culture.id));
    assert.equal(queue.laterToday, 0);
    assert.equal(new Date(queue.nextDueAt).getTime(), new Date(res.body.card.due).getTime());

    // Easy graduates a new card straight to review.
    res = await api(alice).post(`/flashcards/${cards[1].id}/answer`).send({ rating: 4 }).expect(200);
    assert.equal(res.body.card.state, 'review');
    assert.ok(res.body.card.intervalDays >= 3 && res.body.card.intervalDays <= 5);

    const logs = await models.FlashcardReview.find({ owner: alice.user.id }).lean();
    assert.equal(logs.length, 2);
    assert.equal(logs.find((l) => String(l.card) === culture.id).durationMs, 4200);
    assert.ok(logs.every((l) => l.kind === 'new'));

    // Make the learning card due now: it is served first.
    await models.Flashcard.updateOne({ _id: culture.id }, { $set: { due: new Date(Date.now() - 1000) } });
    queue = (await api(alice).get(`/subjects/${subject.id}/flashcards/queue`).expect(200)).body;
    assert.equal(queue.cards[0].id, culture.id);
    assert.equal(queue.counts.learning, 1);
    res = await api(alice).post(`/flashcards/${culture.id}/answer`).send({ rating: 3 }).expect(200);
    assert.equal(res.body.card.state, 'review');
    assert.equal(res.body.card.intervalDays, 1);

    await api(alice).post(`/flashcards/${culture.id}/answer`).send({ rating: 5 }).expect(400);
    await api(alice).post(`/flashcards/${culture.id}/answer`).send({ rating: 'meh' }).expect(400);
    await api(bob).post(`/flashcards/${culture.id}/answer`).send({ rating: 3 }).expect(404);
  });

  it('undoes the latest answer of a card', async () => {
    const [card] = (await api(alice).get(`/subjects/${subject.id}/flashcards/queue`).expect(200)).body.cards;
    const before = await models.Flashcard.findById(card.id).lean();
    await api(alice).post(`/flashcards/${card.id}/answer`).send({ rating: 1 }).expect(200);
    const res = await api(alice).post(`/flashcards/${card.id}/undo`).expect(200);
    assert.equal(res.body.card.state, before.state);
    assert.equal(res.body.card.reviewCount, before.reviewCount);
    assert.ok(res.body.card.preview.good);
    assert.equal(await models.FlashcardReview.countDocuments({ card: card.id }), 0);
    const second = await api(alice).post(`/flashcards/${card.id}/undo`).expect(409);
    assert.equal(second.body.error.code, 'NOTHING_TO_UNDO');
    await api(bob).post(`/flashcards/${card.id}/undo`).expect(404);
  });

  it('serves due review cards and respects the daily limits', async () => {
    // Make every studied card due now.
    await models.Flashcard.updateMany(
      { subject: subject.id, state: 'review' },
      { $set: { due: new Date(Date.now() - DAY) } },
    );
    let queue = (await api(alice).get(`/subjects/${subject.id}/flashcards/queue`).expect(200)).body;
    assert.equal(queue.counts.review, 2);
    assert.equal(queue.counts.new, 3);
    assert.equal(queue.doneToday.new, 2);

    await api(alice).patch(`/subjects/${subject.id}/flashcards/settings`).send({ newPerDay: 3, reviewsPerDay: 1 }).expect(200);
    queue = (await api(alice).get(`/subjects/${subject.id}/flashcards/queue`).expect(200)).body;
    assert.equal(queue.counts.new, 1, '3 per day, 2 already studied today');
    assert.equal(queue.counts.review, 1);
    assert.deepEqual(queue.overLimit, { new: 2, review: 1 });

    const review = queue.cards.find((c) => c.state === 'review');
    const res = await api(alice).post(`/flashcards/${review.id}/answer`).send({ rating: 'good' }).expect(200);
    assert.ok(res.body.card.intervalDays >= 2);
    queue = (await api(alice).get(`/subjects/${subject.id}/flashcards/queue`).expect(200)).body;
    assert.equal(queue.counts.review, 0, 'review limit reached');

    await api(alice).patch(`/subjects/${subject.id}/flashcards/settings`).send({ newPerDay: 20, reviewsPerDay: 200 }).expect(200);
  });

  it('validates and stores deck settings', async () => {
    const url = `/subjects/${subject.id}/flashcards/settings`;
    let res = await api(alice).get(url).expect(200);
    assert.deepEqual(res.body.defaults.learningSteps, [1, 10]);
    assert.equal(res.body.settings.newPerDay, 20);
    res = await api(alice).patch(url).send({ learningSteps: [2, 15, 60], graduatingInterval: 2 }).expect(200);
    assert.deepEqual(res.body.settings.learningSteps, [2, 15, 60]);
    assert.equal((await api(alice).get(url).expect(200)).body.settings.graduatingInterval, 2);
    await api(alice).patch(url).send({}).expect(400);
    await api(alice).patch(url).send({ newPerDay: -1 }).expect(400);
    await api(alice).patch(url).send({ hacker: 1 }).expect(400);
    const bad = await api(alice).patch(url).send({ easyInterval: 1, graduatingInterval: 3 }).expect(400);
    assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
    await api(bob).patch(url).send({ newPerDay: 1 }).expect(404);
    await api(alice).patch(url).send({ learningSteps: [1, 10], graduatingInterval: 1 }).expect(200);
  });

  it('creates, edits, suspends and deletes custom cards; derived cards are read-only', async () => {
    const url = `/subjects/${subject.id}/flashcards`;
    let res = await api(alice).post(url).send({ front: 'Schein’s three levels?', back: 'Artefacts, values, assumptions', topicId: String(topicA._id) }).expect(201);
    const custom = res.body.card;
    assert.equal(custom.source.kind, 'custom');
    assert.equal(custom.editable, true);
    assert.equal(custom.topicTitle, 'Organisational culture');
    await api(alice).post(url).send({ front: ' ', back: 'x' }).expect(400);
    await api(alice).post(url).send({ front: 'x', back: 'y', topicId: String(new models.Topic()._id) }).expect(400);
    await api(bob).post(url).send({ front: 'x', back: 'y' }).expect(404);

    res = await api(alice).patch(`/flashcards/${custom.id}`).send({ back: 'Artefacts, espoused values, basic assumptions', topicId: null }).expect(200);
    assert.equal(res.body.card.back, 'Artefacts, espoused values, basic assumptions');
    assert.equal(res.body.card.topic, null);
    await api(alice).patch(`/flashcards/${custom.id}`).send({ topicId: String(topicA._id) }).expect(200);
    await api(alice).patch(`/flashcards/${custom.id}`).send({}).expect(400);
    await api(bob).patch(`/flashcards/${custom.id}`).send({ front: 'pwned' }).expect(404);

    const derived = (await api(alice).get(`${url}?kind=term`).expect(200)).body.cards[2];
    const denied = await api(alice).patch(`/flashcards/${derived.id}`).send({ front: 'Changed' }).expect(409);
    assert.equal(denied.body.error.code, 'CARD_NOT_EDITABLE');
    await api(alice).delete(`/flashcards/${derived.id}`).expect(409);

    res = await api(alice).patch(`/flashcards/${derived.id}`).send({ suspended: true }).expect(200);
    assert.equal(res.body.card.suspended, true);
    const queue = (await api(alice).get(`/subjects/${subject.id}/flashcards/queue`).expect(200)).body;
    assert.ok(!queue.cards.some((c) => c.id === derived.id), 'suspended cards are not studied');
    const blocked = await api(alice).post(`/flashcards/${derived.id}/answer`).send({ rating: 3 }).expect(409);
    assert.equal(blocked.body.error.code, 'CARD_SUSPENDED');
    assert.equal((await api(alice).get(`${url}?state=suspended`).expect(200)).body.cards.length, 1);
    await api(alice).patch(`/flashcards/${derived.id}`).send({ suspended: false }).expect(200);

    await api(alice).post(`/flashcards/${custom.id}/answer`).send({ rating: 3 }).expect(200);
    res = await api(alice).patch(`/flashcards/${custom.id}`).send({ reset: true }).expect(200);
    assert.equal(res.body.card.state, 'new');
    assert.equal(res.body.card.reviewCount, 0);

    await api(bob).delete(`/flashcards/${custom.id}`).expect(404);
    await api(alice).delete(`/flashcards/${custom.id}`).expect(204);
    await api(alice).delete(`/flashcards/${custom.id}`).expect(404);
    assert.equal(await models.FlashcardReview.countDocuments({ card: custom.id }), 0);
  });

  it('keeps review history across regeneration and hides cards whose source disappeared', async () => {
    const custom = (await api(alice).post(`/subjects/${subject.id}/flashcards`).send({ front: 'Own card', back: 'Mine', topicId: String(topicB._id) }).expect(201)).body.card;
    await models.Question.create({
      owner: alice.user.id, subject: subject.id, topic: topicA._id, type: 'open', prompt: 'Explain why culture matters.', modelAnswer: 'It guides behaviour.',
    });
    const before = (await api(alice).get(`/subjects/${subject.id}/flashcards`).expect(200)).body.cards;
    const culture = before.find((c) => c.front === 'Culture');
    const artefacts = before.find((c) => c.front === 'Artefacts');
    assert.ok(culture.reviewCount > 0);
    assert.ok(artefacts.reviewCount > 0);
    const neverStudied = before.find((c) => c.front === 'Explain why culture matters.');
    assert.equal(neverStudied.reviewCount, 0);
    const studiedMcq = before.find((c) => c.questionType === 'mcq');
    await api(alice).post(`/flashcards/${studiedMcq.id}/answer`).send({ rating: 3 }).expect(200);

    // Regenerate: same "Culture" term (new wording of the definition), "Artefacts" gone, a new term,
    // the MCQ removed and the open question kept; all documents get new ids.
    const [newA, newB] = await writePack(alice.user.id, subject.id, {
      terms: [
        { term: 'culture', definition: 'The shared values and norms of an organisation.' },
        { term: 'Espoused values', definition: 'What an organisation says it values.' },
        TERMS[2],
      ],
      questions: [QUESTIONS[1]],
    });
    // Rename topic B so the custom card cannot be re-linked by title.
    await models.Topic.updateOne({ _id: newB._id }, { $set: { title: 'Motivation theories' } });

    const after = (await api(alice).get(`/subjects/${subject.id}/flashcards`).expect(200)).body.cards;
    const fronts = after.map((c) => c.front.split('\n')[0]).sort();
    assert.deepEqual(fronts, ['Espoused values', 'Explain the two-factor theory.', 'Hygiene factors', 'Own card', 'culture'].sort());
    const cultureAfter = after.find((c) => c.front === 'culture');
    assert.equal(cultureAfter.id, culture.id, 'same card, history preserved');
    assert.equal(cultureAfter.reviewCount, culture.reviewCount);
    assert.equal(cultureAfter.state, culture.state);
    assert.equal(cultureAfter.back, 'The shared values and norms of an organisation.');
    assert.equal(cultureAfter.topic, String(newA._id));
    assert.equal(after.find((c) => c.id === custom.id).topic, null);

    // Studied card without a source is kept but hidden; never-studied ones are deleted.
    const orphan = await models.Flashcard.findById(studiedMcq.id).lean();
    assert.equal(orphan.orphaned, true);
    assert.equal((await models.Flashcard.findById(artefacts.id).lean()).orphaned, true);
    assert.equal(await models.Flashcard.findById(neverStudied.id).lean(), null);
    await api(alice).post(`/flashcards/${studiedMcq.id}/answer`).send({ rating: 3 }).expect(404);

    // The question comes back in a later generation: the card returns with its history.
    await models.Question.create({ owner: alice.user.id, subject: subject.id, topic: newA._id, ...QUESTIONS[0] });
    const back = (await api(alice).get(`/subjects/${subject.id}/flashcards?kind=question`).expect(200)).body.cards;
    const mcqBack = back.find((c) => c.questionType === 'mcq');
    assert.equal(mcqBack.id, studiedMcq.id);
    assert.equal(mcqBack.reviewCount, 1);

    const sync = (await api(alice).post(`/subjects/${subject.id}/flashcards/sync`).expect(200)).body.sync;
    assert.equal(sync.added, 0);
    assert.equal(sync.removed, 0);
  });

  it('re-links 100+ cards after a regeneration (batched writes; one big update froze FerretDB)', { timeout: 30_000 }, async () => {
    const big = (await api(alice).post('/subjects').send({ name: 'Big deck' }).expect(201)).body.subject;
    const terms = Array.from({ length: 130 }, (_, i) => ({ term: `Term ${i + 1}`, definition: `Definition number ${i + 1}.` }));
    await writePack(alice.user.id, big.id, { terms, questions: QUESTIONS });
    assert.equal((await api(alice).get(`/subjects/${big.id}/flashcards`).expect(200)).body.total, 132);
    // Regeneration: same content, new topic and question ids → every card is updated.
    const [newA, newB] = await writePack(alice.user.id, big.id, { terms, questions: QUESTIONS });
    const sync = (await api(alice).post(`/subjects/${big.id}/flashcards/sync`).expect(200)).body.sync;
    assert.equal(sync.updated, 132);
    const cards = (await api(alice).get(`/subjects/${big.id}/flashcards?kind=term`).expect(200)).body.cards;
    assert.equal(cards.length, 130);
    assert.ok(cards.every((c) => [String(newA._id), String(newB._id)].includes(c.topic)));
    await api(alice).delete(`/subjects/${big.id}`).expect(204);
  });

  it('reports statistics', async () => {
    const { stats } = (await api(alice).get(`/subjects/${subject.id}/flashcards/stats?tzOffset=-240`).expect(200)).body;
    assert.equal(stats.counts.total, 6);
    assert.equal(stats.counts.new + stats.counts.learning + stats.counts.young + stats.counts.mature + stats.counts.suspended, 6);
    assert.equal(stats.byKind.custom, 1);
    assert.ok(stats.today.reviewed >= 5);
    assert.ok(stats.today.timeMs >= 4200);
    assert.equal(stats.streak, 1);
    assert.equal(stats.forecast.length, 7);
    assert.equal(stats.retention.days, 30);
    assert.ok(stats.retention.reviews >= 1);
    assert.ok(stats.retention.rate > 0 && stats.retention.rate <= 1);
    assert.equal(typeof stats.due.new, 'number');
    assert.equal(stats.settings.newPerDay, 20);
    await api(bob).get(`/subjects/${subject.id}/flashcards/stats`).expect(404);
  });

  it('exports Anki and CSV files', async () => {
    let res = await api(alice).get(`/subjects/${subject.id}/flashcards/export`).expect(200);
    assert.match(res.headers['content-type'], /^text\/plain; charset=utf-8/);
    assert.match(res.headers['content-disposition'], /attachment; filename="Organizational-Behaviour-anki.txt"/);
    const lines = res.text.trimEnd().split('\n');
    assert.deepEqual(lines.slice(0, 5), [
      '#separator:tab',
      '#html:true',
      '#columns:Front\tBack\tTags',
      '#tags column:3',
      '#deck:PrepMate::Organizational Behaviour',
    ]);
    assert.equal(lines.length - 5, Number(res.headers['x-card-count']));
    assert.ok(lines.slice(5).every((line) => line.split('\t').length === 3));
    assert.ok(lines.some((line) => line.includes('PrepMate::Organizational_Behaviour::Organisational_culture')));

    res = await api(alice).get(`/subjects/${subject.id}/flashcards/export?format=csv&includeSuspended=false`).expect(200);
    assert.match(res.headers['content-type'], /^text\/csv/);
    assert.ok(res.text.startsWith('\uFEFFfront,back,subject,topic,type,state'));

    res = await api(alice).get('/flashcards/export').expect(200);
    assert.match(res.text, /#deck column:4/);
    await api(alice).get(`/subjects/${subject.id}/flashcards/export?format=pdf`).expect(400);
  });

  it('mixes all subjects in one queue and an overview for the dashboard', async () => {
    const second = (await api(alice).post('/subjects').send({ name: 'Banking' }).expect(201)).body.subject;
    await models.Topic.create({
      owner: alice.user.id,
      subject: second.id,
      order: 0,
      title: 'Letters of credit',
      keyTerms: [{ term: 'Letter of credit', definition: 'A bank’s promise to pay the seller.' }],
    });
    const queue = (await api(alice).get('/flashcards/queue?limit=200').expect(200)).body;
    const subjects = new Set(queue.cards.map((c) => c.subjectName));
    assert.ok(subjects.has('Banking') && subjects.has('Organizational Behaviour'));
    const overview = (await api(alice).get('/flashcards/overview').expect(200)).body;
    assert.equal(overview.subjects.length, 2);
    assert.equal(overview.totals.total, overview.subjects.reduce((n, s) => n + s.due.total, 0));
    assert.equal(overview.cardCount, 7);
    const bobView = (await api(bob).get('/flashcards/overview').expect(200)).body;
    assert.deepEqual(bobView.totals, { new: 0, learning: 0, review: 0, total: 0 });
  });

  it('builds cards from a real generation and deletes them with the subject', async () => {
    const queueModule = await import('../../src/jobs/queue.js');
    await queueModule.initQueue();
    try {
      const real = (await api(alice).post('/subjects').send({ name: 'Real generation' }).expect(201)).body.subject;
      await api(alice).post(`/subjects/${real.id}/materials`).attach('files', TXT).expect(201);
      const { job } = (await api(alice).post(`/subjects/${real.id}/generate`).send({}).expect(202)).body;
      const deadline = Date.now() + 30_000;
      for (;;) {
        const { status } = (await api(alice).get(`/jobs/${job.id}`).expect(200)).body.job;
        if (status === 'completed') break;
        assert.notEqual(status, 'failed');
        assert.ok(Date.now() < deadline, 'generation timed out');
        await sleep(200);
      }
      const { cards, total } = (await api(alice).get(`/subjects/${real.id}/flashcards`).expect(200)).body;
      const [terms, questions] = await Promise.all([
        models.Topic.find({ subject: real.id }).lean(),
        models.Question.countDocuments({ subject: real.id }),
      ]);
      assert.ok(total > 0);
      assert.ok(cards.some((c) => c.source.kind === 'term'));
      assert.ok(cards.some((c) => c.source.kind === 'question'));
      assert.ok(total <= terms.reduce((n, t) => n + t.keyTerms.length, 0) + questions);

      await api(alice).post(`/flashcards/${cards[0].id}/answer`).send({ rating: 3 }).expect(200);
      await api(alice).delete(`/subjects/${real.id}`).expect(204);
      assert.equal(await models.Flashcard.countDocuments({ subject: real.id }), 0);
      assert.equal(await models.FlashcardReview.countDocuments({ subject: real.id }), 0);
      assert.equal(await models.FlashcardDeck.countDocuments({ subject: real.id }), 0);
    } finally {
      await queueModule.stopQueue();
    }
  });

  it('deletes all flashcard data with the account', async () => {
    await api(alice).delete('/auth/me').send({ password: alice.password }).expect(204);
    for (const Model of [models.Flashcard, models.FlashcardReview, models.FlashcardDeck]) {
      assert.equal(await Model.countDocuments({ owner: alice.user.id }), 0);
    }
  });
});
