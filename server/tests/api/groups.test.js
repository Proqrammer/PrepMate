import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

describe('study groups, shared sets and quiz rooms API (W3 #13)', { skip }, () => {
  let app;
  let request;
  let models;
  let alice;
  let bob;
  let carol;
  let dave;
  let group;
  let inviteCode;
  let aliceSubject;
  let bobSubject;
  let questions;
  let examQuestion;
  let set;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    patch: (url) => request(app).patch(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });

  before(async () => {
    ({ app, request, models } = await startTestApp());
    alice = await registerUser(request, app, { name: 'Alice Owner' });
    bob = await registerUser(request, app, { name: 'Bob Member' });
    carol = await registerUser(request, app, { name: 'Carol Member' });
    dave = await registerUser(request, app, { name: 'Dave Outsider' });
    aliceSubject = (await api(alice).post('/subjects').send({ name: 'Strategic Management' }).expect(201)).body.subject;
    bobSubject = (await api(bob).post('/subjects').send({ name: 'My Strategy' }).expect(201)).body.subject;
    const scope = { owner: alice.user.id, subject: aliceSubject.id };
    const [topic] = await models.Topic.insertMany([{ ...scope, order: 0, title: 'Resource-Based View', explanation: 'SECRET NOTES TEXT' }]);
    await models.Topic.create({ owner: bob.user.id, subject: bobSubject.id, order: 0, title: 'resource-based view' });
    questions = await models.Question.insertMany([
      {
        ...scope,
        topic: topic._id,
        type: 'mcq',
        prompt: 'Which resources give a sustained competitive advantage?',
        options: ['Common ones', 'VRIN resources', 'Any cash', 'Debt'],
        correctOptionIndex: 1,
        // Generated explanations cite the source file: file names must not reach the group.
        explanation: 'VRIN: valuable, rare, inimitable, non-substitutable (In your materials: rbv-handout-secret.pdf, slide 4).',
      },
      {
        ...scope,
        topic: topic._id,
        type: 'mcq',
        prompt: 'Who introduced the resource-based view?',
        options: ['Barney', 'Porter', 'Taylor'],
        correctOptionIndex: 0,
      },
      {
        ...scope,
        topic: topic._id,
        type: 'open',
        prompt: 'Explain the VRIN framework.',
        modelAnswer: 'Resources that are valuable, rare, inimitable and non-substitutable create a sustained competitive advantage.',
      },
    ]);
    examQuestion = await models.ExamQuestion.create({
      ...scope,
      order: 0,
      text: 'Discuss the resource-based view of the firm.',
      parts: ['Define resources', 'Give an example'],
      matchedTopics: [{ topic: topic._id, title: 'Resource-Based View', score: 0.9 }],
      matchStrength: 'strong',
      outline: {
        keyTerms: [{ term: 'VRIN', definition: 'valuable, rare, inimitable, non-substitutable' }],
        points: [{ text: 'Firms are bundles of resources.', kind: 'definition', source: 'lecture-secret.pdf, slides 3-4' }],
      },
      userAnswer: 'MY PRIVATE DRAFT ANSWER',
      confidence: 'almost',
    });
    await models.TopicNote.create({ ...scope, topic: topic._id, topicTitle: topic.title, body: 'PRIVATE PERSONAL NOTE' });
    await models.Material.create({ ...scope, originalName: 'rbv-handout-secret.pdf', kind: 'pdf', text: 'MATERIAL TEXT', status: 'ready' });
  });

  after(async () => {
    await stopTestApp();
  });

  describe('groups and invites', () => {
    it('requires auth', async () => {
      await request(app).get('/api/v1/groups').expect(401);
      await request(app).post('/api/v1/invites/ABCD/join').expect(401);
    });

    it('creates a group with an invite code visible to the owner only', async () => {
      await api(alice).post('/groups').send({ name: 'x' }).expect(400);
      await api(alice).post('/groups').send({ name: 'Strategy crew', extra: 1 }).expect(400);
      const res = await api(alice).post('/groups').send({ name: '  Strategy crew ', description: 'Exam in June' }).expect(201);
      group = res.body.group;
      assert.equal(group.name, 'Strategy crew');
      assert.equal(group.me.role, 'owner');
      assert.equal(group.memberCount, 1);
      assert.equal(group.memberLimit, 50);
      assert.match(group.invite.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      inviteCode = group.invite.code;
      const list = await api(alice).get('/groups').expect(200);
      assert.equal(list.body.groups.length, 1);
      assert.equal(list.body.groups[0].role, 'owner');
      // non-members never learn the group exists
      await api(bob).get(`/groups/${group.id}`).expect(404);
      await api(bob).get(`/groups/${group.id}/sets`).expect(404);
      assert.equal((await api(bob).get('/groups').expect(200)).body.groups.length, 0);
    });

    it('previews and joins by code (case and dashes do not matter)', async () => {
      const preview = await api(bob).get(`/invites/${inviteCode.toLowerCase().replace(/-/g, '')}`).expect(200);
      assert.equal(preview.body.group.name, 'Strategy crew');
      assert.equal(preview.body.group.ownerName, 'Alice Owner');
      assert.equal(preview.body.alreadyMember, false);
      assert.equal(preview.body.group.id, undefined);
      assert.equal(preview.body.group.members, undefined);
      const joined = await api(bob).post(`/invites/${inviteCode}/join`).expect(201);
      assert.equal(joined.body.joined, true);
      assert.equal(joined.body.group.me.role, 'member');
      assert.equal(joined.body.group.invite, undefined, 'members do not see the invite');
      assert.equal(joined.body.group.memberCount, 2);
      // members see names, never emails
      assert.ok(!JSON.stringify(joined.body).includes(alice.email));
      const again = await api(bob).post(`/invites/${inviteCode}/join`).expect(200);
      assert.equal(again.body.joined, false);
      await api(carol).post(`/invites/${inviteCode}/join`).expect(201);
    });

    it('lets only the owner rename, manage invites and members', async () => {
      const forbidden = await api(bob).patch(`/groups/${group.id}`).send({ name: 'Hijacked' }).expect(403);
      assert.equal(forbidden.body.error.code, 'NOT_GROUP_OWNER');
      await api(bob).post(`/groups/${group.id}/invite`).send({}).expect(403);
      await api(bob).delete(`/groups/${group.id}/members/${carol.user.id}`).expect(403);
      await api(dave).patch(`/groups/${group.id}`).send({ name: 'Hijacked' }).expect(404);
      const renamed = await api(alice).patch(`/groups/${group.id}`).send({ name: 'Strategy squad' }).expect(200);
      assert.equal(renamed.body.group.name, 'Strategy squad');
      await api(alice).patch(`/groups/${group.id}`).send({}).expect(400);
    });

    it('rejects invalid, revoked and expired codes', async () => {
      const bad = await api(dave).get('/invites/AAAA-BBBB-CCCC').expect(404);
      assert.equal(bad.body.error.code, 'INVITE_INVALID');
      await api(dave).post('/invites/not-a-code/join').expect(404);
      // revoke → old code dead
      await api(alice).delete(`/groups/${group.id}/invite`).expect(204);
      await api(dave).post(`/invites/${inviteCode}/join`).expect(404);
      assert.equal((await api(alice).get(`/groups/${group.id}`).expect(200)).body.group.invite, null);
      // new code with an expiry
      const created = await api(alice).post(`/groups/${group.id}/invite`).send({ expiresInDays: 7 }).expect(201);
      assert.notEqual(created.body.invite.code, inviteCode);
      assert.ok(new Date(created.body.invite.expiresAt) > new Date());
      inviteCode = created.body.invite.code;
      await models.StudyGroup.updateOne({ _id: group.id }, { $set: { 'invite.expiresAt': new Date(Date.now() - 1000) } });
      await api(dave).post(`/invites/${inviteCode}/join`).expect(404);
      inviteCode = (await api(alice).post(`/groups/${group.id}/invite`).send({ expiresInDays: null }).expect(201)).body.invite.code;
    });

    it('rate-limits invite code guessing per user', async () => {
      const mallory = await registerUser(request, app, { name: 'Mallory Guesser' });
      let limited = null;
      for (let i = 0; i < 12 && !limited; i += 1) {
        const res = await api(mallory).get(`/invites/ZZZZ-ZZZZ-ZZZ${i % 9 + 2}`);
        if (res.status === 429) limited = res;
        else assert.equal(res.status, 404);
      }
      assert.ok(limited, 'eventually rate limited');
      assert.equal(limited.body.error.code, 'RATE_LIMITED');
      // even a valid code is refused while limited
      await api(mallory).post(`/invites/${inviteCode}/join`).expect(429);
    });

    it('enforces the member limit', async () => {
      await models.StudyGroup.updateOne({ _id: group.id }, { $set: { memberLimit: 3 } });
      const full = await api(dave).post(`/invites/${inviteCode}/join`).expect(409);
      assert.equal(full.body.error.code, 'GROUP_FULL');
      assert.equal((await api(dave).get(`/invites/${inviteCode}`).expect(200)).body.group.full, true);
      await models.StudyGroup.updateOne({ _id: group.id }, { $set: { memberLimit: 50 } });
    });
  });

  describe('shared question sets', () => {
    it('validates sharing: rights confirmation, own subject and own questions only', async () => {
      const body = {
        subjectId: aliceSubject.id,
        title: 'RBV practice',
        questionIds: questions.map((q) => String(q._id)),
        examQuestionIds: [String(examQuestion._id)],
      };
      const noConfirm = await api(alice).post(`/groups/${group.id}/sets`).send(body).expect(400);
      assert.equal(noConfirm.body.error.code, 'VALIDATION_ERROR');
      await api(alice).post(`/groups/${group.id}/sets`).send({ ...body, questionIds: [], examQuestionIds: [], confirmRights: true }).expect(400);
      // Bob cannot share Alice's subject or her questions through his own subject
      await api(bob).post(`/groups/${group.id}/sets`).send({ ...body, confirmRights: true }).expect(404);
      await api(bob).post(`/groups/${group.id}/sets`).send({ ...body, subjectId: bobSubject.id, confirmRights: true }).expect(400);
      await api(dave).post(`/groups/${group.id}/sets`).send({ ...body, confirmRights: true }).expect(404);
    });

    it('publishes a snapshot without materials, notes, sources or private answers', async () => {
      const res = await api(alice)
        .post(`/groups/${group.id}/sets`)
        .send({
          subjectId: aliceSubject.id,
          title: 'RBV practice',
          description: 'Chapter 3',
          questionIds: questions.map((q) => String(q._id)),
          examQuestionIds: [String(examQuestion._id)],
          confirmRights: true,
        })
        .expect(201);
      set = res.body.set;
      assert.equal(set.items.length, 4);
      assert.deepEqual(set.counts, { mcq: 2, open: 1, outline: 1 });
      assert.equal(set.sharedBy.name, 'Alice Owner');
      assert.equal(set.sourceSubjectName, 'Strategic Management');
      assert.equal(set.items[0].topicTitle, 'Resource-Based View');
      const outline = set.items[3];
      assert.equal(outline.kind, 'outline');
      assert.deepEqual(outline.points, [{ text: 'Firms are bundles of resources.', kind: 'definition' }]);
      const text = JSON.stringify(set);
      assert.equal(set.items[0].explanation, 'VRIN: valuable, rare, inimitable, non-substitutable.');
      for (const secret of ['SECRET NOTES TEXT', 'MY PRIVATE DRAFT ANSWER', 'PRIVATE PERSONAL NOTE', 'lecture-secret.pdf', 'rbv-handout-secret.pdf', 'MATERIAL TEXT', aliceSubject.id]) {
        assert.ok(!text.includes(secret), `set must not contain ${secret}`);
      }
      const stored = await models.SharedSet.findById(set.id).lean();
      assert.ok(!JSON.stringify(stored).includes('lecture-secret.pdf'));
      assert.equal(String(stored.sourceSubject), aliceSubject.id);
    });

    it('lists and reads sets for members only', async () => {
      const list = await api(bob).get(`/groups/${group.id}/sets`).expect(200);
      assert.equal(list.body.sets.length, 1);
      assert.equal(list.body.sets[0].itemCount, 4);
      assert.equal(list.body.sets[0].items, undefined);
      assert.equal(list.body.sets[0].canDelete, false);
      assert.equal((await api(alice).get(`/groups/${group.id}/sets`).expect(200)).body.sets[0].canDelete, true);
      await api(bob).get(`/shared-sets/${set.id}`).expect(200);
      await api(dave).get(`/shared-sets/${set.id}`).expect(404);
      await api(dave).post(`/shared-sets/${set.id}/attempts`).send({}).expect(404);
    });

    it('lets members practise a set (answers hidden until answered, attempts per member)', async () => {
      const start = await api(bob).post(`/shared-sets/${set.id}/attempts`).send({}).expect(201);
      const attempt = start.body.attempt;
      assert.equal(attempt.itemCount, 4);
      for (const item of attempt.items) {
        assert.equal(item.correctOptionIndex, null);
        assert.equal(item.modelAnswer, '');
        assert.deepEqual(item.points, []);
      }
      await api(alice).get(`/set-attempts/${attempt.id}`).expect(404);
      const mcq = await api(bob).post(`/set-attempts/${attempt.id}/answers`).send({ index: 0, selectedOptionIndex: 1 }).expect(200);
      assert.equal(mcq.body.attempt.items[0].score, 10);
      assert.equal(mcq.body.attempt.items[0].correctOptionIndex, 1);
      const dup = await api(bob).post(`/set-attempts/${attempt.id}/answers`).send({ index: 0, selectedOptionIndex: 0 }).expect(409);
      assert.equal(dup.body.error.code, 'ALREADY_ANSWERED');
      const wrong = await api(bob).post(`/set-attempts/${attempt.id}/answers`).send({ index: 1, selectedOptionIndex: 2 }).expect(200);
      assert.equal(wrong.body.attempt.items[1].score, 0);
      const open = await api(bob)
        .post(`/set-attempts/${attempt.id}/answers`)
        .send({ index: 2, answer: 'Valuable, rare, inimitable and non-substitutable resources give a sustained competitive advantage.' })
        .expect(200);
      assert.ok(open.body.attempt.items[2].score >= 5, `open answer graded (${open.body.attempt.items[2].score})`);
      assert.ok(open.body.attempt.items[2].modelAnswer.length > 0);
      await api(bob).post(`/set-attempts/${attempt.id}/answers`).send({ index: 3, answer: 'x' }).expect(400);
      await api(bob).post(`/set-attempts/${attempt.id}/answers`).send({ index: 3, selfAssessment: 'partly', answer: 'x' }).expect(400);
      const outline = await api(bob).post(`/set-attempts/${attempt.id}/answers`).send({ index: 3, selfAssessment: 'partly' }).expect(200);
      assert.equal(outline.body.attempt.items[3].score, 5);
      assert.equal(outline.body.attempt.items[3].points.length, 1);
      const finished = await api(bob).post(`/set-attempts/${attempt.id}/finish`).expect(200);
      assert.equal(finished.body.attempt.status, 'completed');
      assert.ok(finished.body.attempt.totalScore > 0);
      await api(bob).post(`/set-attempts/${attempt.id}/answers`).send({ index: 1, selectedOptionIndex: 0 }).expect(409);
      const mine = await api(bob).get(`/shared-sets/${set.id}/attempts`).expect(200);
      assert.equal(mine.body.attempts.length, 1);
      assert.equal((await api(carol).get(`/shared-sets/${set.id}/attempts`).expect(200)).body.attempts.length, 0);
      const listed = await api(bob).get(`/groups/${group.id}/sets`).expect(200);
      assert.equal(listed.body.sets[0].myAttempts.count, 1);
      // filtered, shuffled subset
      const mcqOnly = await api(carol).post(`/shared-sets/${set.id}/attempts`).send({ kinds: ['mcq'], shuffle: true, questionCount: 1 }).expect(201);
      assert.equal(mcqOnly.body.attempt.itemCount, 1);
      assert.equal(mcqOnly.body.attempt.items[0].kind, 'mcq');
    });

    it('copies a set into an own subject as questions or flashcards', async () => {
      await api(bob).post(`/shared-sets/${set.id}/copy`).send({ subjectId: aliceSubject.id }).expect(404);
      const res = await api(bob).post(`/shared-sets/${set.id}/copy`).send({ subjectId: bobSubject.id, mode: 'questions' }).expect(200);
      assert.deepEqual(res.body.copied, { questions: 3, flashcards: 1, skipped: 0 });
      const copied = await models.Question.find({ owner: bob.user.id, subject: bobSubject.id }).lean();
      assert.equal(copied.length, 3);
      const bobTopic = await models.Topic.findOne({ owner: bob.user.id, subject: bobSubject.id }).lean();
      assert.ok(copied.every((q) => q.origin?.kind === 'shared_set' && String(q.topic) === String(bobTopic._id)), 'linked by title');
      const again = await api(bob).post(`/shared-sets/${set.id}/copy`).send({ subjectId: bobSubject.id, mode: 'questions' }).expect(200);
      assert.deepEqual(again.body.copied, { questions: 0, flashcards: 0, skipped: 4 });
      const cards = await api(bob).post(`/shared-sets/${set.id}/copy`).send({ subjectId: bobSubject.id, mode: 'flashcards', indexes: [0] }).expect(200);
      assert.deepEqual(cards.body.copied, { questions: 0, flashcards: 1, skipped: 0 });
      // copied questions show up in Bob's subject (and only there)
      const bobQuestions = await api(bob).get(`/subjects/${bobSubject.id}/questions`).expect(200);
      assert.equal(bobQuestions.body.questions.length, 3);
    });

    it('keeps the snapshot when the source subject is deleted (back-reference dropped)', async () => {
      const temp = (await api(alice).post('/subjects').send({ name: 'Temp subject' }).expect(201)).body.subject;
      const q = await models.Question.create({ owner: alice.user.id, subject: temp.id, type: 'open', prompt: 'Temp question?', modelAnswer: 'Temp.' });
      const tempSet = (
        await api(alice)
          .post(`/groups/${group.id}/sets`)
          .send({ subjectId: temp.id, title: 'Temp set', questionIds: [String(q._id)], confirmRights: true })
          .expect(201)
      ).body.set;
      await api(alice).delete(`/subjects/${temp.id}`).expect(204);
      const stored = await models.SharedSet.findById(tempSet.id).lean();
      assert.equal(stored.sourceSubject, null);
      assert.equal(stored.items.length, 1);
      const read = await api(bob).get(`/shared-sets/${tempSet.id}`).expect(200);
      assert.equal(read.body.set.sourceSubjectName, 'Temp subject');
      // only the sharer or the group owner may delete a set
      await api(bob).delete(`/shared-sets/${tempSet.id}`).expect(403);
      await api(alice).delete(`/shared-sets/${tempSet.id}`).expect(204);
      await api(bob).get(`/shared-sets/${tempSet.id}`).expect(404);
    });
  });

  describe('quiz rooms', () => {
    let room;
    const state = (user, since) => api(user).get(`/rooms/${room.id}${since === undefined ? '' : `?since=${since}`}`);

    it('creates a room from a set with multiple-choice questions', async () => {
      await api(dave).post(`/groups/${group.id}/rooms`).send({ setId: set.id }).expect(404);
      await api(alice).post(`/groups/${group.id}/rooms`).send({ setId: set.id, timePerQuestionSec: 2 }).expect(400);
      const res = await api(alice).post(`/groups/${group.id}/rooms`).send({ setId: set.id, timePerQuestionSec: 30 }).expect(201);
      room = res.body.room;
      assert.equal(room.status, 'lobby');
      assert.equal(room.questionCount, 2, 'MCQs only');
      assert.equal(room.you.isHost, true);
      assert.equal(room.participantCount, 1);
      const rooms = await api(bob).get(`/groups/${group.id}/rooms`).expect(200);
      assert.equal(rooms.body.open.length, 1);
      await api(dave).get(`/rooms/${room.id}`).expect(404);
    });

    it('lets members join; only the host starts', async () => {
      const joined = await api(bob).post(`/rooms/${room.id}/join`).expect(200);
      assert.equal(joined.body.room.you.joined, true);
      await api(carol).post(`/rooms/${room.id}/join`).expect(200);
      await api(carol).post(`/rooms/${room.id}/join`).expect(200);
      const forbidden = await api(bob).post(`/rooms/${room.id}/start`).expect(403);
      assert.equal(forbidden.body.error.code, 'NOT_ROOM_HOST');
      await api(dave).post(`/rooms/${room.id}/join`).expect(404);
      const started = await api(alice).post(`/rooms/${room.id}/start`).expect(200);
      room = started.body.room;
      assert.equal(room.status, 'question');
      assert.equal(room.participantCount, 3);
      assert.equal(room.question.correctOptionIndex, undefined, 'answer hidden while the question runs');
      assert.ok(new Date(room.question.endsAt) > new Date(room.serverNow));
      await api(alice).post(`/rooms/${room.id}/start`).expect(409);
    });

    it('answers cheaply polled by version; reveals after everyone answered', async () => {
      const unchanged = await state(bob, room.version).expect(200);
      assert.equal(unchanged.body.room.unchanged, true);
      assert.equal(unchanged.body.room.scoreboard, undefined);
      assert.equal(unchanged.headers['cache-control'], 'no-store');
      const correct = room.question.options.length === 4 ? 1 : 0; // RBV questions: 4 options → VRIN, 3 → Barney
      const a = await api(alice).post(`/rooms/${room.id}/answer`).send({ index: 0, optionIndex: correct }).expect(200);
      assert.equal(a.body.room.status, 'question');
      assert.equal(a.body.room.you.answer.optionIndex, correct);
      assert.equal(a.body.room.you.answer.correct, undefined, 'correctness hidden until reveal');
      assert.equal(a.body.room.answeredCount, 1);
      const changed = await state(bob, room.version).expect(200);
      assert.equal(changed.body.room.unchanged, undefined);
      assert.equal(changed.body.room.scoreboard.find((r) => r.name === 'Alice Owner').answeredCurrent, true);
      const dup = await api(alice).post(`/rooms/${room.id}/answer`).send({ index: 0, optionIndex: 0 }).expect(409);
      assert.equal(dup.body.error.code, 'ALREADY_ANSWERED');
      await api(bob).post(`/rooms/${room.id}/answer`).send({ index: 1, optionIndex: 0 }).expect(409);
      await api(bob).post(`/rooms/${room.id}/answer`).send({ index: 0, optionIndex: (correct + 1) % 3 }).expect(200);
      const last = await api(carol).post(`/rooms/${room.id}/answer`).send({ index: 0, optionIndex: correct }).expect(200);
      room = last.body.room;
      assert.equal(room.status, 'reveal');
      assert.equal(room.question.correctOptionIndex, correct);
      assert.equal(room.question.distribution.reduce((s, n) => s + n, 0), 3);
      assert.equal(room.you.answer.correct, true);
      assert.ok(room.you.answer.points >= 500 && room.you.answer.points <= 1000);
      const board = room.scoreboard;
      assert.equal(board.length, 3);
      assert.equal(board.at(-1).name, 'Bob Member');
      assert.equal(board.at(-1).score, 0);
      assert.ok(board[0].score >= board[1].score);
    });

    it('closes a question when its time is up (server clock) and finishes the quiz', async () => {
      await api(bob).post(`/rooms/${room.id}/next`).send({}).expect(403);
      // a stale "next" (host saw an older state) does nothing
      const stale = await api(alice).post(`/rooms/${room.id}/next`).send({ from: { status: 'question', index: 0 } }).expect(200);
      assert.equal(stale.body.room.status, 'reveal');
      const next = await api(alice).post(`/rooms/${room.id}/next`).send({ from: { status: 'reveal', index: 0 } }).expect(200);
      assert.equal(next.body.room.status, 'question');
      assert.equal(next.body.room.currentIndex, 1);
      await api(bob).post(`/rooms/${room.id}/answer`).send({ index: 1, optionIndex: 0 }).expect(200);
      // time runs out on the server
      await models.QuizRoom.updateOne({ _id: room.id }, { $set: { questionEndsAt: new Date(Date.now() - 5000) } });
      const late = await api(carol).post(`/rooms/${room.id}/answer`).send({ index: 1, optionIndex: 0 }).expect(409);
      assert.equal(late.body.error.code, 'QUESTION_CLOSED');
      const revealed = await state(carol).expect(200);
      assert.equal(revealed.body.room.status, 'reveal');
      assert.equal(revealed.body.room.answeredCount, 1);
      const done = await api(alice).post(`/rooms/${room.id}/next`).send({}).expect(200);
      assert.equal(done.body.room.status, 'finished');
      assert.ok(done.body.room.finishedAt);
      await api(dave).post(`/rooms/${room.id}/join`).expect(404);
      const lateJoiner = await registerUser(request, app, { name: 'Late Joiner' });
      await api(lateJoiner).post(`/invites/${inviteCode}/join`).expect(201);
      const refused = await api(lateJoiner).post(`/rooms/${room.id}/join`).expect(409);
      assert.equal(refused.body.error.code, 'ROOM_FINISHED');
      const rooms = await api(bob).get(`/groups/${group.id}/rooms`).expect(200);
      assert.equal(rooms.body.open.length, 0);
      assert.equal(rooms.body.recent.length, 1);
    });

    it('refuses sets without multiple-choice questions and closes rooms early', async () => {
      const q = await models.Question.create({ owner: alice.user.id, subject: aliceSubject.id, type: 'open', prompt: 'Only open?', modelAnswer: 'Yes.' });
      const openSet = (
        await api(alice)
          .post(`/groups/${group.id}/sets`)
          .send({ subjectId: aliceSubject.id, title: 'Open only', questionIds: [String(q._id)], confirmRights: true })
          .expect(201)
      ).body.set;
      const refused = await api(alice).post(`/groups/${group.id}/rooms`).send({ setId: openSet.id }).expect(409);
      assert.equal(refused.body.error.code, 'NO_MCQ_QUESTIONS');
      const r = (await api(bob).post(`/groups/${group.id}/rooms`).send({ setId: set.id }).expect(201)).body.room;
      await api(alice).post(`/rooms/${r.id}/close`).expect(403);
      const closed = await api(bob).post(`/rooms/${r.id}/close`).expect(200);
      assert.equal(closed.body.room.status, 'finished');
    });
  });

  describe('leaderboard, ownership and cascades', () => {
    it('lists only members who opted in (default off)', async () => {
      const empty = await api(alice).get(`/groups/${group.id}/leaderboard`).expect(200);
      assert.equal(empty.body.leaderboard.optedIn, false);
      assert.deepEqual(empty.body.leaderboard.entries, []);
      await api(bob).patch(`/groups/${group.id}/me`).send({ leaderboardOptIn: 'yes' }).expect(400);
      const opted = await api(bob).patch(`/groups/${group.id}/me`).send({ leaderboardOptIn: true }).expect(200);
      assert.equal(opted.body.group.me.leaderboardOptIn, true);
      const board = (await api(carol).get(`/groups/${group.id}/leaderboard`).expect(200)).body.leaderboard;
      assert.equal(board.entries.length, 1);
      const [entry] = board.entries;
      assert.equal(entry.name, 'Bob Member');
      assert.equal(entry.practiced, 4, 'the four answers of his practice run');
      assert.equal(typeof entry.averageScore, 'number');
      assert.equal(entry.rank, 1);
      assert.equal(entry.isYou, false);
      await api(dave).get(`/groups/${group.id}/leaderboard`).expect(404);
    });

    it('transfers ownership, removes members, and only lets the owner leave after a transfer', async () => {
      const ownerLeave = await api(alice).post(`/groups/${group.id}/leave`).expect(409);
      assert.equal(ownerLeave.body.error.code, 'OWNER_CANNOT_LEAVE');
      await api(alice).post(`/groups/${group.id}/transfer`).send({ userId: dave.user.id }).expect(404);
      const moved = await api(alice).post(`/groups/${group.id}/transfer`).send({ userId: bob.user.id }).expect(200);
      assert.equal(moved.body.group.me.role, 'member');
      assert.equal(moved.body.group.owner.name, 'Bob Member');
      const kicked = await api(bob).delete(`/groups/${group.id}/members/${carol.user.id}`).expect(200);
      assert.ok(!kicked.body.group.members.some((m) => m.name === 'Carol Member'));
      await api(carol).get(`/groups/${group.id}`).expect(404);
      assert.equal(await models.SetAttempt.countDocuments({ owner: carol.user.id, group: group.id }), 0);
      const left = await api(alice).post(`/groups/${group.id}/leave`).expect(200);
      assert.equal(left.body.deleted, false);
      await api(alice).get(`/groups/${group.id}`).expect(404);
    });

    it('on account deletion hands owned groups to the oldest member or deletes empty ones', async () => {
      const frank = await registerUser(request, app, { name: 'Frank Founder' });
      const gina = await registerUser(request, app, { name: 'Gina Early' });
      const hank = await registerUser(request, app, { name: 'Hank Later' });
      const shared = (await api(frank).post('/groups').send({ name: 'Frank group' }).expect(201)).body.group;
      const solo = (await api(frank).post('/groups').send({ name: 'Frank alone' }).expect(201)).body.group;
      await api(gina).post(`/invites/${shared.invite.code}/join`).expect(201);
      await api(hank).post(`/invites/${shared.invite.code}/join`).expect(201);
      const fSubject = (await api(frank).post('/subjects').send({ name: 'Frank subject' }).expect(201)).body.subject;
      const fq = await models.Question.create({ owner: frank.user.id, subject: fSubject.id, type: 'mcq', prompt: 'F?', options: ['a', 'b'], correctOptionIndex: 0 });
      const fSet = (await api(frank).post(`/groups/${shared.id}/sets`).send({ subjectId: fSubject.id, title: 'Frank set', questionIds: [String(fq._id)], confirmRights: true }).expect(201)).body.set;
      await api(gina).post(`/shared-sets/${fSet.id}/attempts`).send({}).expect(201);

      await api(frank).delete('/auth/me').send({ password: frank.password }).expect(204);
      const after = await api(gina).get(`/groups/${shared.id}`).expect(200);
      assert.equal(after.body.group.owner.name, 'Gina Early');
      assert.equal(after.body.group.me.role, 'owner');
      assert.equal(after.body.group.memberCount, 2);
      assert.equal(await models.StudyGroup.countDocuments({ _id: solo.id }), 0);
      assert.equal(await models.SharedSet.countDocuments({ sharedBy: frank.user.id }), 0);
      assert.equal(await models.SetAttempt.countDocuments({ set: fSet.id }), 0);

      // a member's deletion removes their membership and attempts
      const ginaSet = (await api(gina).get(`/groups/${shared.id}/sets`).expect(200)).body.sets;
      assert.equal(ginaSet.length, 0);
      await api(hank).delete('/auth/me').send({ password: hank.password }).expect(204);
      assert.equal((await api(gina).get(`/groups/${shared.id}`).expect(200)).body.group.memberCount, 1);
    });

    it('deletes a group with its sets, attempts and rooms', async () => {
      const g = (await api(bob).post('/groups').send({ name: 'Temporary' }).expect(201)).body.group;
      const q = await models.Question.create({ owner: bob.user.id, subject: bobSubject.id, type: 'mcq', prompt: 'T?', options: ['a', 'b'], correctOptionIndex: 1 });
      const s = (await api(bob).post(`/groups/${g.id}/sets`).send({ subjectId: bobSubject.id, title: 'T set', questionIds: [String(q._id)], confirmRights: true }).expect(201)).body.set;
      await api(bob).post(`/shared-sets/${s.id}/attempts`).send({}).expect(201);
      const r = (await api(bob).post(`/groups/${g.id}/rooms`).send({ setId: s.id }).expect(201)).body.room;
      await api(bob).delete(`/groups/${g.id}`).expect(204);
      assert.equal(await models.SharedSet.countDocuments({ group: g.id }), 0);
      assert.equal(await models.SetAttempt.countDocuments({ group: g.id }), 0);
      assert.equal(await models.QuizRoom.countDocuments({ _id: r.id }), 0);
      await api(bob).get(`/rooms/${r.id}`).expect(404);
    });
  });
});
