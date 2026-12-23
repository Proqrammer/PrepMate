/**
 * Cascade completeness across every collection (QA): a user who used every feature deletes a subject
 * and then the account; afterwards no document may still reference them (except the anonymised admin
 * audit log). The fixture is checked first to touch every model, so a new collection without a cascade
 * makes this test fail.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';

// Must be set before the app (and config/env.js) is imported by startTestApp.
process.env.ADMIN_EMAILS = 'cascade.admin@example.com';

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');

describe('cascade on subject and account deletion (every collection)', { skip }, () => {
  let app;
  let request;
  let models;
  let mongoose;
  let queue;
  let admin;
  let alice;
  let bob;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    put: (url) => request(app).put(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });

  const waitForJob = async (user, jobId) => {
    for (let i = 0; i < 300; i += 1) {
      const { status, error } = (await api(user).get(`/jobs/${jobId}`).expect(200)).body.job;
      if (status === 'completed') return;
      if (status === 'failed') throw new Error(`generation failed: ${error}`);
      await sleep(100);
    }
    throw new Error('generation did not finish');
  };

  /** Every document of every collection that mentions one of the ids (as ObjectId or string). */
  const mentions = async (ids) => {
    const found = {};
    for (const { name } of await mongoose.connection.db.listCollections().toArray()) {
      const docs = await mongoose.connection.db.collection(name).find({}).toArray();
      const hits = docs.filter((doc) => ids.some((id) => JSON.stringify(doc).includes(id)));
      if (hits.length) found[name] = hits;
    }
    return found;
  };

  /** A subject with materials, a generated pack and activity in every subject-scoped feature. */
  const useEveryFeature = async (user, name) => {
    const subject = (await api(user).post('/subjects').send({ name, examDate: new Date(Date.now() + 10 * 864e5).toISOString() }).expect(201)).body.subject;
    await api(user).post(`/subjects/${subject.id}/materials`).attach('files', TXT).expect(201);
    const { job } = (await api(user).post(`/subjects/${subject.id}/generate`).send({}).expect(202)).body;
    await waitForJob(user, job.id);

    const topics = (await api(user).get(`/subjects/${subject.id}/topics`).expect(200)).body.topics;
    const topic = topics[0];
    await api(user).put(`/topics/${topic.id}/note`).send({ body: 'My own note' }).expect(200);
    const questions = (await api(user).get(`/subjects/${subject.id}/questions`).expect(200)).body.questions;
    const mcq = questions.find((q) => q.type === 'mcq');
    await api(user).post(`/questions/${mcq.id}/attempts`).send({ selectedOptionIndex: 0 }).expect(201);
    const plan = (await api(user).get(`/subjects/${subject.id}/plan/progress`).expect(200)).body.progress;
    await api(user).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: plan.planVersion, key: '0:0', done: true }).expect(200);
    await api(user)
      .post(`/subjects/${subject.id}/exam-questions`)
      .send({ text: '1. Explain organisational culture.\n2. Compare Maslow and Herzberg.' })
      .expect(201);
    const [examQuestion] = (await api(user).get(`/subjects/${subject.id}/recall`).expect(200)).body.questions;
    await models.RecallAttempt.create({ owner: user.user.id, subject: subject.id, question: examQuestion.id, day: '2026-01-15', answer: 'From memory', result: 'none' });
    await api(user).post(`/subjects/${subject.id}/share`).send({});
    await api(user).post(`/subjects/${subject.id}/cover`).attach('file', await createCanvas(20, 8).encode('jpeg'), 'cover.jpg').expect(200);
    const queueRes = (await api(user).get(`/subjects/${subject.id}/flashcards/queue`).expect(200)).body;
    const card = queueRes.cards?.[0] ?? queueRes.queue?.[0];
    await api(user).post(`/flashcards/${card.id}/answer`).send({ rating: 3 }).expect(200);
    const mock = (await api(user).post(`/subjects/${subject.id}/mock-exams`).send({ questionCount: 5 }).expect(201)).body.mockExam;
    await api(user).post(`/mock-exams/${mock.id}/finish`).expect(200);
    await api(user)
      .post('/study-sessions')
      .send({ clientId: `session-${name.replace(/\W/g, '')}`, subjectId: subject.id, startedAt: new Date(Date.now() - 30 * 60000).toISOString(), durationMin: 25 })
      .expect(201);
    // R3-A: calendar subscription links (one for the subject, one for all subjects).
    await api(user).post('/calendar/feeds').send({ subjectId: subject.id }).expect(201);
    await api(user).post('/calendar/feeds').send({}).expect(201);
    // R3-C: local AI is off in this run (AI_MODE=local), so its documents are written directly.
    const off = await api(user).post(`/subjects/${subject.id}/local-ai/run`).expect(409);
    assert.equal(off.body.error.code, 'LOCAL_AI_OFF');
    await request(app).patch(`/api/v1/subjects/${subject.id}/local-ai`).set('Authorization', user.auth).send({ translate: false }).expect(200);
    await models.TopicTranslation.create({ owner: user.user.id, subject: subject.id, topic: topic.id, language: 'az', title: 'Tərcümə' });
    await models.AiEnhancement.create({ owner: user.user.id, subject: subject.id, status: 'completed' });
    await models.PushSubscription.create({ owner: user.user.id, endpoint: `https://push.example.com/${name.replace(/\W/g, '')}`, keys: { p256dh: 'key', auth: 'auth' } });
    return { subject, questions };
  };

  before(async () => {
    ({ app, request, models, mongoose, queue } = await startTestApp({ withQueue: true }));
    admin = await registerUser(request, app, { name: 'Ada Admin', email: 'cascade.admin@example.com' });
    alice = await registerUser(request, app, { name: 'Alice Leaver' });
    bob = await registerUser(request, app, { name: 'Bob Stayer' });
  });
  after(stopTestApp);

  it('removes everything of a deleted subject, and everything of a deleted account', { timeout: 120_000 }, async () => {
    assert.ok(queue, 'the generation queue runs');
    const kept = await useEveryFeature(alice, 'Kept subject');
    const doomed = await useEveryFeature(alice, 'Doomed subject');
    const bobs = await useEveryFeature(bob, 'Bob subject');

    // Groups: Alice owns a group Bob joined, shares a set, practises it, hosts a quiz Bob answers.
    const group = (await api(alice).post('/groups').send({ name: 'Cascade crew' }).expect(201)).body.group;
    await api(bob).post(`/invites/${group.invite.code}/join`).expect(201);
    await request(app).patch(`/api/v1/groups/${group.id}/me`).set('Authorization', alice.auth).send({ leaderboardOptIn: true }).expect(200);
    const mcqIds = doomed.questions.filter((q) => q.type === 'mcq').slice(0, 3).map((q) => q.id);
    const shared = (
      await api(alice).post(`/groups/${group.id}/sets`).send({ subjectId: doomed.subject.id, title: 'Doomed subject set', questionIds: mcqIds, confirmRights: true }).expect(201)
    ).body.set;
    const attempt = (await api(alice).post(`/shared-sets/${shared.id}/attempts`).send({}).expect(201)).body.attempt;
    await api(alice).post(`/set-attempts/${attempt.id}/answers`).send({ index: 0, selectedOptionIndex: 0 }).expect(200);
    await api(bob).post(`/shared-sets/${shared.id}/copy`).send({ subjectId: bobs.subject.id }).expect(200);
    const bobAttempt = (await api(bob).post(`/shared-sets/${shared.id}/attempts`).send({}).expect(201)).body.attempt;
    const room = (await api(alice).post(`/groups/${group.id}/rooms`).send({ setId: shared.id }).expect(201)).body.room;
    await api(bob).post(`/rooms/${room.id}/join`).expect(200);
    await api(alice).post(`/rooms/${room.id}/start`).expect(200);
    await api(alice).post(`/rooms/${room.id}/answer`).send({ index: 0, optionIndex: 0 }).expect(200);
    await api(bob).post(`/rooms/${room.id}/answer`).send({ index: 0, optionIndex: 1 }).expect(200);
    // Bob hosts a room too (Alice takes part), and the admin acts on Alice's account.
    const bobRoom = (await api(bob).post(`/groups/${group.id}/rooms`).send({ setId: shared.id }).expect(201)).body.room;
    await api(alice).post(`/rooms/${bobRoom.id}/join`).expect(200);
    await api(admin).post(`/admin/users/${alice.user.id}/disable`).expect(200);
    await api(admin).post(`/admin/users/${alice.user.id}/enable`).expect(200);
    // Disabling revoked Alice's sessions: log in again.
    const relogin = await request(app).post('/api/v1/auth/login').send({ email: alice.email, password: alice.password }).expect(200);
    alice = { ...alice, auth: `Bearer ${relogin.body.accessToken}` };

    // The fixture must touch every collection the app defines (a new model needs a cascade + a line here).
    const mentionsAlice = await mentions([alice.user.id]);
    // DeletedAccount is written by the deletion itself.
    for (const Model of Object.values(models).filter((m) => typeof m?.countDocuments === 'function' && m !== models.DeletedAccount)) {
      assert.ok(mentionsAlice[Model.collection.collectionName], `fixture has no ${Model.modelName} document of Alice`);
    }

    // 1) Subject deletion: nothing references the subject any more; the shared snapshot stays, unlinked.
    await api(alice).delete(`/subjects/${doomed.subject.id}`).expect(204);
    assert.deepEqual(Object.keys(await mentions([doomed.subject.id])), []);
    assert.equal((await models.SharedSet.findById(shared.id).lean()).title, 'Doomed subject set');
    // The other subject is untouched.
    assert.ok((await mentions([kept.subject.id])).topicnotes, 'the kept subject still has its data');

    // 2) Account deletion (with a subject still full of data): nothing mentions Alice but the anonymised audit log and the list of deleted ids.
    await api(alice).delete('/auth/me').send({ password: alice.password }).expect(204);
    const left = await mentions([alice.user.id, alice.email]);
    assert.deepEqual(Object.keys(left).sort(), ['adminauditlogs', 'deletedaccounts']);
    assert.deepEqual(Object.keys(left.deletedaccounts[0]).sort(), ['_id', 'deletedAt'], 'only the id and the day');
    for (const entry of left.adminauditlogs) {
      assert.ok(!JSON.stringify(entry).includes(alice.email), 'audit entries lose the email');
    }

    // Bob keeps his data; the group (owned by Alice) passed to Bob; Alice's sets, rooms and answers are gone.
    const groupNow = await models.StudyGroup.findById(group.id).lean();
    assert.equal(String(groupNow.owner), bob.user.id);
    assert.equal(groupNow.members.length, 1);
    assert.equal(await models.SharedSet.countDocuments({}), 0);
    assert.equal(await models.SetAttempt.countDocuments({ _id: bobAttempt.id }), 0, 'attempts of a deleted set go too');
    assert.equal(await models.QuizRoom.countDocuments({ host: alice.user.id }), 0);
    const bobRoomNow = await models.QuizRoom.findById(bobRoom.id).lean();
    assert.deepEqual(bobRoomNow.participants.map((p) => String(p.user)), [bob.user.id]);
    assert.equal(await models.QuizAnswer.countDocuments({}), 0);
    assert.ok(await models.Subject.exists({ _id: bobs.subject.id }));
    assert.ok((await models.Question.countDocuments({ owner: bob.user.id, 'origin.kind': 'shared_set' })) > 0, 'copies stay with Bob');
  });
});
