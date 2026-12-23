import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

describe('product improvements API (search, archive, import, mistakes)', { skip }, () => {
  let app;
  let request;
  let models;
  let alice;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    patch: (url) => request(app).patch(`/api/v1${url}`).set('Authorization', user.auth),
  });

  before(async () => {
    ({ app, request, models } = await startTestApp());
    alice = await registerUser(request, app);
  });
  after(stopTestApp);

  it('imports flashcards in bulk and searches both flashcards and personal notes', async () => {
    const subject = (await api(alice).post('/subjects').send({ name: 'Biology Basics' }).expect(201)).body.subject;
    const topic = await models.Topic.create({
      owner: alice.user.id,
      subject: subject.id,
      title: 'Cell Structure',
      summary: 'Overview of cells',
      explanation: 'Cells contain organelles.',
      order: 1,
    });

    const imported = await api(alice)
      .post(`/subjects/${subject.id}/flashcards/import`)
      .send({
        topicId: String(topic._id),
        cards: [
          { front: 'What is chloroplastyx?', back: 'Synthetic organelle term for search test' },
          { front: 'ATP role', back: 'Energy transfer molecule' },
        ],
      })
      .expect(201);
    assert.equal(imported.body.count, 2);
    assert.equal(imported.body.cards.length, 2);

    await models.TopicNote.create({
      owner: alice.user.id,
      subject: subject.id,
      topic: topic._id,
      topicTitle: topic.title,
      body: 'Remember to review ribosomex pathway before the quiz.',
    });

    const cardSearch = await api(alice).get('/search?q=chloroplastyx').expect(200);
    assert.equal(cardSearch.body.total, 1);
    assert.equal(cardSearch.body.groups[0].results[0].type, 'flashcard');

    const noteSearch = await api(alice).get('/search?q=ribosomex').expect(200);
    assert.equal(noteSearch.body.total, 1);
    assert.equal(noteSearch.body.groups[0].results[0].type, 'note');
    assert.equal(noteSearch.body.groups[0].results[0].topicId, String(topic._id));
  });

  it('archives and restores a subject, hiding archived ones from flashcard overview and recall', async () => {
    const subject = (await api(alice).post('/subjects').send({ name: 'Finished Semester Course' }).expect(201)).body.subject;
    await api(alice)
      .post(`/subjects/${subject.id}/flashcards`)
      .send({ front: 'Term A', back: 'Definition A' })
      .expect(201);

    const archived = await api(alice).patch(`/subjects/${subject.id}`).send({ archived: true }).expect(200);
    assert.equal(archived.body.subject.archived, true);

    const overview = await api(alice).get('/flashcards/overview').expect(200);
    assert.equal(
      overview.body.subjects.some((item) => item.id === subject.id),
      false,
    );

    const recall = await api(alice).get('/recall/today').expect(200);
    assert.equal(
      recall.body.courses.some((course) => course.id === subject.id),
      false,
    );

    const restored = await api(alice).patch(`/subjects/${subject.id}`).send({ archived: false }).expect(200);
    assert.equal(restored.body.subject.archived, false);
  });

  it('tracks unresolved mistakes, launches a mistakes-focused mock, and resolves mastered questions', async () => {
    const subject = (await api(alice).post('/subjects').send({ name: 'Economics 101' }).expect(201)).body.subject;
    const topic = await models.Topic.create({
      owner: alice.user.id,
      subject: subject.id,
      title: 'Supply and Demand',
      summary: 'Markets',
      explanation: 'Price adjusts to clear markets.',
      order: 1,
    });

    const [q1, q2] = await models.Question.insertMany([
      {
        owner: alice.user.id,
        subject: subject.id,
        topic: topic._id,
        type: 'mcq',
        prompt: 'What happens when demand rises with fixed supply?',
        options: ['Price falls', 'Price rises', 'Quantity becomes zero', 'No effect'],
        correctOptionIndex: 1,
        explanation: 'Higher demand pushes equilibrium price upward.',
      },
      {
        owner: alice.user.id,
        subject: subject.id,
        topic: topic._id,
        type: 'mcq',
        prompt: 'What is opportunity cost?',
        options: ['Sunk cost', 'Next best foregone alternative', 'Total revenue', 'Fixed rent'],
        correctOptionIndex: 1,
        explanation: 'Opportunity cost measures the value of the best alternative not chosen.',
      },
    ]);

    // Miss q1, get q2 right via Question Bank self-check.
    await api(alice).post(`/questions/${q1._id}/attempts`).send({ selectedOptionIndex: 0 }).expect(201);
    await api(alice).post(`/questions/${q2._id}/attempts`).send({ selectedOptionIndex: 1 }).expect(201);

    const before = await api(alice).get(`/subjects/${subject.id}/mistakes`).expect(200);
    assert.equal(before.body.total, 1);
    assert.equal(before.body.inBankCount, 1);
    assert.equal(before.body.mistakes[0].questionId, String(q1._id));

    // Launch mistakes-focused mock exam -> only q1 should be picked.
    const drill = await api(alice)
      .post(`/subjects/${subject.id}/mock-exams`)
      .send({ questionCount: 5, focus: 'mistakes' })
      .expect(201);
    assert.equal(drill.body.mockExam.focus, 'mistakes');
    assert.equal(drill.body.mockExam.items.length, 1);
    assert.equal(String(drill.body.mockExam.items[0].question), String(q1._id));

    // Answer q1 correctly and finish the drill -> q1 leaves Mistake Bank.
    await api(alice)
      .post(`/mock-exams/${drill.body.mockExam.id}/answers`)
      .send({ index: 0, selectedOptionIndex: 1 })
      .expect(200);
    await api(alice).post(`/mock-exams/${drill.body.mockExam.id}/finish`).expect(200);

    const after = await api(alice).get(`/subjects/${subject.id}/mistakes`).expect(200);
    assert.equal(after.body.total, 0);

    // Trying to start a mistakes mock with 0 mistakes returns 409 NO_MISTAKES.
    const emptyDrill = await api(alice)
      .post(`/subjects/${subject.id}/mock-exams`)
      .send({ questionCount: 5, focus: 'mistakes' })
      .expect(409);
    assert.equal(emptyDrill.body.error.code, 'NO_MISTAKES');
  });
});
