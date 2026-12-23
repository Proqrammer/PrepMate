import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

// Must be set before the app (and config/env.js) is imported by startTestApp.
process.env.ADMIN_EMAILS = ' Boss@Example.com ,second.admin@example.com';

const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('refreshToken='))?.split(';')[0];

describe('admin panel API (W3 #14)', { skip }, () => {
  let app;
  let request;
  let models;
  let boss;
  let second;
  let student;
  let other;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
  });

  before(async () => {
    ({ app, request, models } = await startTestApp());
    boss = await registerUser(request, app, { name: 'Boss Admin', email: 'boss@example.com' });
    second = await registerUser(request, app, { name: 'Second Admin', email: 'second.admin@example.com' });
    student = await registerUser(request, app, { name: 'Sara Student' });
    other = await registerUser(request, app, { name: 'Omar Other' });
  });

  after(async () => {
    await stopTestApp();
  });

  it('derives the admin role from ADMIN_EMAILS (no self-promotion)', async () => {
    assert.equal(boss.user.role, 'admin');
    assert.equal(student.user.role, 'user');
    await request(app).patch('/api/v1/auth/me').set('Authorization', student.auth).send({ role: 'admin' }).expect(400);
    const me = await api(student).get('/auth/me').expect(200);
    assert.equal(me.body.user.role, 'user');
  });

  it('answers 401 without a session and 403 FORBIDDEN to non-admins', async () => {
    await request(app).get('/api/v1/admin/overview').expect(401);
    for (const path of ['/admin/overview', '/admin/users', '/admin/failures', '/admin/system', '/admin/audit-log']) {
      const res = await api(student).get(path).expect(403);
      assert.equal(res.body.error.code, 'FORBIDDEN');
    }
    await api(student).post(`/admin/users/${other.user.id}/disable`).expect(403);
  });

  it('syncs roles at startup: unlisted admins are demoted, listed users promoted', async () => {
    const { syncAdminRoles } = await import('../../src/services/access.service.js');
    await models.User.updateOne({ _id: other.user.id }, { $set: { role: 'admin' } });
    await models.User.updateOne({ _id: second.user.id }, { $set: { role: 'user' } });
    await syncAdminRoles();
    assert.equal((await models.User.findById(other.user.id).lean()).role, 'user');
    assert.equal((await models.User.findById(second.user.id).lean()).role, 'admin');
    // a manually set role without a listed email gives no access
    await models.User.updateOne({ _id: other.user.id }, { $set: { role: 'admin' } });
    await api(other).get('/admin/overview').expect(403);
    await models.User.updateOne({ _id: other.user.id }, { $set: { role: 'user' } });
  });

  it('tracks lastActiveAt at most once per hour and one activity day per day', async () => {
    const before = await models.User.findById(student.user.id).lean();
    assert.ok(before.lastActiveAt, 'set at registration');
    const login = await request(app).post('/api/v1/auth/login').send({ email: student.email, password: student.password }).expect(200);
    const afterLogin = await models.User.findById(student.user.id).lean();
    assert.equal(afterLogin.lastActiveAt.getTime(), before.lastActiveAt.getTime(), 'not rewritten within the hour');
    assert.equal(await models.UserActivityDay.countDocuments({ user: student.user.id }), 1);
    // an hour later the next refresh records activity again
    await models.User.updateOne({ _id: student.user.id }, { $set: { lastActiveAt: new Date(Date.now() - 2 * 60 * 60 * 1000) } }, { timestamps: false });
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieOf(login)).expect(200);
    const afterRefresh = await models.User.findById(student.user.id).lean();
    assert.ok(Date.now() - afterRefresh.lastActiveAt.getTime() < 60_000);
  });

  it('returns overview cards and 30-day series', async () => {
    const subject = (await api(student).post('/subjects').send({ name: 'Statistics' }).expect(201)).body.subject;
    await models.Job.create({ owner: student.user.id, subject: subject.id, status: 'failed', error: 'Materials too complex' });
    await models.Job.create({ owner: student.user.id, subject: subject.id, status: 'completed' });
    const { body } = await api(boss).get('/admin/overview').expect(200);
    const { overview, series } = body;
    assert.equal(overview.users.total, 4);
    assert.equal(overview.users.newThisWeek, 4);
    assert.ok(overview.users.activeLast7Days >= 3);
    assert.equal(overview.users.admins, 2);
    assert.equal(overview.subjects.total, 1);
    assert.deepEqual(overview.generations.today, { total: 2, failed: 1 });
    assert.deepEqual(overview.generations.last7Days, { total: 2, failed: 1 });
    assert.equal(typeof overview.flashcardReviews.total, 'number');
    assert.equal(typeof overview.groups.total, 'number');
    assert.equal(series.points.length, 30);
    const today = series.points.at(-1);
    assert.equal(today.date, new Date().toISOString().slice(0, 10));
    assert.equal(today.signups, 4);
    assert.equal(today.generations, 2);
    assert.equal(today.failedGenerations, 1);
    assert.ok(today.activeUsers >= 3);
  });

  it('counts materials, mock exams and flashcard reviews per day', async () => {
    const owner = other.user.id;
    const subject = (await api(other).post('/subjects').send({ name: 'Biology' }).expect(201)).body.subject.id;
    const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const review = (reviewedAt) => ({ owner, subject, card: subject, rating: 3, kind: 'review', reviewedAt });
    await models.Material.create({ owner, subject, originalName: 'cells.pdf', kind: 'pdf', status: 'ready' });
    await models.MockExam.create({ owner, subject });
    await models.FlashcardReview.create([review(new Date()), review(daysAgo(2)), review(daysAgo(2)), review(daysAgo(40))]);
    const { overview, series } = (await api(boss).get('/admin/overview').expect(200)).body;
    const [today, twoDaysAgo] = [series.points.at(-1), series.points.at(-3)];
    assert.deepEqual([today.materials, today.mockExams, today.flashcardReviews], [1, 1, 1]);
    assert.deepEqual([twoDaysAgo.materials, twoDaysAgo.mockExams, twoDaysAgo.flashcardReviews], [0, 0, 2]);
    assert.equal(overview.flashcardReviews.total, 4, 'the review of 40 days ago is in the total only');
    assert.equal(series.points.reduce((sum, point) => sum + point.flashcardReviews, 0), 3);
    await request(app).delete(`/api/v1/subjects/${subject}`).set('Authorization', other.auth).expect(204);
  });

  it('lists failures with error messages but never material text or file names', async () => {
    const subject = (await api(student).get('/subjects').expect(200)).body.subjects[0];
    await models.Material.create({
      owner: student.user.id,
      subject: subject.id,
      originalName: 'private-lecture-notes.pdf',
      kind: 'pdf',
      status: 'failed',
      ocr: true,
      error: 'No readable text found, even with text recognition (OCR).',
      text: 'CONFIDENTIAL MATERIAL TEXT',
    });
    const { body } = await api(boss).get('/admin/failures').expect(200);
    assert.equal(body.failures.jobs.length, 1);
    assert.equal(body.failures.jobs[0].error, 'Materials too complex');
    assert.equal(body.failures.jobs[0].ownerEmail, student.email);
    assert.equal(body.failures.materials.length, 1);
    assert.equal(body.failures.materials[0].ocr, true);
    assert.match(body.failures.materials[0].error, /OCR/);
    const text = JSON.stringify(body);
    assert.ok(!text.includes('CONFIDENTIAL MATERIAL TEXT'));
    assert.ok(!text.includes('private-lecture-notes'));
  });

  it('lists users with search, sort and paging and no secrets', async () => {
    const all = await api(boss).get('/admin/users').expect(200);
    assert.equal(all.body.total, 4);
    const row = all.body.users.find((u) => u.email === student.email);
    assert.equal(row.subjectCount, 1);
    assert.equal(row.role, 'user');
    assert.ok(row.lastActiveAt);
    assert.deepEqual(Object.keys(row).sort(), ['createdAt', 'disabled', 'disabledAt', 'email', 'id', 'lastActiveAt', 'name', 'role', 'subjectCount']);
    const text = JSON.stringify(all.body);
    for (const secret of ['passwordHash', 'refreshTokens', 'tokenHash', 'preferences', 'usage']) assert.ok(!text.includes(secret));
    const search = await api(boss).get('/admin/users?q=sara').expect(200);
    assert.deepEqual(search.body.users.map((u) => u.name), ['Sara Student']);
    const regexSafe = await api(boss).get('/admin/users?q=.*').expect(200);
    assert.equal(regexSafe.body.total, 0, 'search text is not a regular expression');
    const byName = await api(boss).get('/admin/users?sort=name&dir=asc&limit=2&page=2').expect(200);
    assert.equal(byName.body.pages, 2);
    assert.deepEqual(byName.body.users.map((u) => u.name), ['Sara Student', 'Second Admin']);
    await api(boss).get('/admin/users?sort=passwordHash').expect(400);
  });

  it('disables an account: no login, no refresh, access token rejected, audit-logged; enable restores', async () => {
    const victim = await registerUser(request, app, { name: 'Vic Disabled' });
    const session = await request(app).post('/api/v1/auth/login').send({ email: victim.email, password: victim.password }).expect(200);
    await api(boss).post(`/admin/users/${boss.user.id}/disable`).expect(409);
    const adminTarget = await api(boss).post(`/admin/users/${second.user.id}/disable`).expect(409);
    assert.equal(adminTarget.body.error.code, 'CANNOT_CHANGE_ADMIN');
    await api(boss).post('/admin/users/000000000000000000000000/disable').expect(404);

    const res = await api(boss).post(`/admin/users/${victim.user.id}/disable`).expect(200);
    assert.equal(res.body.user.disabled, true);
    const stored = await models.User.findById(victim.user.id).select('+refreshTokens').lean();
    assert.equal(stored.refreshTokens.length, 0, 'refresh tokens revoked');

    const login = await request(app).post('/api/v1/auth/login').send({ email: victim.email, password: victim.password }).expect(403);
    assert.equal(login.body.error.code, 'ACCOUNT_DISABLED');
    // a wrong password still says "invalid credentials" (no hint that the account exists)
    await request(app).post('/api/v1/auth/login').send({ email: victim.email, password: 'wrongpass9' }).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieOf(session)).expect(401);
    await request(app).get('/api/v1/subjects').set('Authorization', `Bearer ${session.body.accessToken}`).expect(401);

    const log = await api(boss).get('/admin/audit-log').expect(200);
    assert.equal(log.body.entries[0].action, 'user.disable');
    assert.equal(log.body.entries[0].actorEmail, 'boss@example.com');
    assert.equal(log.body.entries[0].target.email, victim.email);

    const enabled = await api(boss).post(`/admin/users/${victim.user.id}/enable`).expect(200);
    assert.equal(enabled.body.user.disabled, false);
    const again = await request(app).post('/api/v1/auth/login').send({ email: victim.email, password: victim.password }).expect(200);
    await request(app).get('/api/v1/subjects').set('Authorization', `Bearer ${again.body.accessToken}`).expect(200);
    const log2 = await api(boss).get('/admin/audit-log?limit=1').expect(200);
    assert.equal(log2.body.total, 2);
    assert.equal(log2.body.entries[0].action, 'user.enable');

    // deleting the account keeps the audit entries but removes the email
    await request(app).delete('/api/v1/auth/me').set('Authorization', `Bearer ${again.body.accessToken}`).send({ password: victim.password }).expect(204);
    const log3 = await api(boss).get('/admin/audit-log').expect(200);
    assert.ok(log3.body.entries.every((e) => e.target.email === '(deleted user)'));
    assert.equal(await models.UserActivityDay.countDocuments({ user: victim.user.id }), 0);
  });

  it('shows system info', async () => {
    const { body } = await api(boss).get('/admin/system').expect(200);
    assert.equal(body.system.version, '1.0.0');
    assert.equal(body.system.node, process.version);
    assert.equal(body.system.aiProvider, 'local');
    assert.equal(typeof body.system.ocrEnabled, 'boolean');
    assert.ok(body.system.uptimeSec >= 0);
    assert.equal(body.system.adminEmailCount, 2);
    assert.equal(body.system.database.state, 'connected');
    assert.equal(body.system.database.counts.users, 4);
  });
});
