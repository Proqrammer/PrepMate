/** Age confirmation, wrong passwords, changing the password, the number of subjects, files that only pretend to be text. */
import { startTestApp, stopTestApp, registerUser } from '../helpers/setup.js';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.MAX_SUBJECTS_PER_USER = '3';
const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'prepmate-account-'));
process.env.BACKUP_DIR = path.join(folder, 'backups');
process.env.PAGES_DIR = path.join(folder, 'pages');

const API = '/api/v1';
let app;
let request;
let models;
const post = (url, body, auth) => {
  const req = request(app).post(API + url);
  return (auth ? req.set('Authorization', auth) : req).send(body);
};
const me = (auth) => request(app).get(`${API}/auth/me`).set('Authorization', auth);

before(async () => {
  ({ app, request, models } = await startTestApp());
});
after(async () => {
  await stopTestApp();
  await fs.rm(folder, { recursive: true, force: true });
});

describe('account security', () => {
  test('a new account needs the confirmation of the age, and the day is kept', async () => {
    const body = { name: 'Young Student', email: 'age@example.com', password: 'Secret123', acceptTerms: true };
    for (const confirmAge of [undefined, false, 'true']) {
      const res = await post('/auth/register', { ...body, confirmAge }).expect(400);
      assert.equal(res.body.error.details[0].path, 'confirmAge');
    }
    await post('/auth/register', { ...body, confirmAge: true }).expect(201);
    assert.ok((await models.User.findOne({ email: body.email }).lean()).ageConfirmedAt instanceof Date);
  });

  test('30 wrong passwords close one address for a while, known or unknown, and no other one', async () => {
    const user = await registerUser(request, app);
    const other = await registerUser(request, app);
    for (const email of [user.email, 'nobody@example.com']) {
      for (let i = 0; i < 30; i += 1) await post('/auth/login', { email, password: `Wrong${i}` }).expect(401);
      const res = await post('/auth/login', { email, password: user.password }).expect(429);
      assert.equal(res.body.error.code, 'RATE_LIMITED');
    }
    await post('/auth/login', { email: other.email, password: other.password }).expect(200);
  });

  test('a correct login starts the count again', async () => {
    const user = await registerUser(request, app);
    for (let round = 0; round < 2; round += 1) {
      for (let i = 0; i < 29; i += 1) await post('/auth/login', { email: user.email, password: 'Wrong1' }).expect(401);
      await post('/auth/login', { email: user.email, password: user.password }).expect(200);
    }
  });

  test('a new password logs the other devices out and keeps this one', async () => {
    const user = await registerUser(request, app);
    const other = await post('/auth/login', { email: user.email, password: user.password }).expect(200);
    const otherCookie = other.headers['set-cookie'][0].split(';')[0];
    const change = (body, auth = user.auth) => post('/auth/me/password', body, auth);

    await post('/auth/me/password', { currentPassword: user.password, newPassword: 'Another456' }).expect(401);
    assert.equal((await change({ currentPassword: 'Wrong1', newPassword: 'Another456' }).expect(403)).body.error.code, 'INVALID_PASSWORD');
    await change({ currentPassword: user.password, newPassword: 'short' }).expect(400);
    await me(user.auth).expect(200);

    const res = await change({ currentPassword: user.password, newPassword: 'Another456' }).expect(200);
    assert.equal(res.body.user.email, user.email);
    assert.ok(!JSON.stringify(res.body).includes('passwordHash'));
    await me(`Bearer ${res.body.accessToken}`).expect(200);
    await me(user.auth).expect(401);
    await me(`Bearer ${other.body.accessToken}`).expect(401);
    await request(app).post(`${API}/auth/refresh`).set('Cookie', otherCookie).expect(401);
    await request(app).post(`${API}/auth/refresh`).set('Cookie', res.headers['set-cookie'][0].split(';')[0]).expect(200);
    await post('/auth/login', { email: user.email, password: user.password }).expect(401);
    await post('/auth/login', { email: user.email, password: 'Another456' }).expect(200);
    await (await import('../../src/services/mail/index.js')).flushMail();
    assert.ok(await models.MailOutbox.findOne({ to: user.email, kind: 'password_changed' }).lean(), 'the student is told by email');
  });

  test('an email change somebody else asked for ends with the new password', async () => {
    const user = await registerUser(request, app);
    await post('/auth/me/email', { newEmail: 'thief@example.com', password: user.password }, user.auth).expect(202);
    const res = await post('/auth/me/password', { currentPassword: user.password, newPassword: 'Another456' }, user.auth).expect(200);
    assert.equal(res.body.user.pendingEmail, null);
    const stored = await models.User.findById(user.user.id).select('+emailVerification').lean();
    assert.ok(!stored.emailVerification);
  });

  test('one account holds a limited number of subjects', async () => {
    const user = await registerUser(request, app);
    for (let i = 0; i < 3; i += 1) await post('/subjects', { name: `Course ${i}` }, user.auth).expect(201);
    const res = await post('/subjects', { name: 'One too many' }, user.auth).expect(409);
    assert.equal(res.body.error.code, 'SUBJECT_LIMIT_REACHED');
    const { body } = await request(app).get(`${API}/subjects`).set('Authorization', user.auth).expect(200);
    await request(app).delete(`${API}/subjects/${body.subjects[0].id}`).set('Authorization', user.auth).expect(204);
    await post('/subjects', { name: 'There is room again' }, user.auth).expect(201);
  });

  test('a program renamed to .txt is refused; real texts in any alphabet are read', async () => {
    const user = await registerUser(request, app);
    const { subject } = (await post('/subjects', { name: 'Files' }, user.auth).expect(201)).body;
    const upload = async (name, bytes) =>
      (await request(app).post(`${API}/subjects/${subject.id}/materials`).set('Authorization', user.auth).attach('files', bytes, name).expect(201)).body.materials[0].status;
    assert.equal(await upload('program.txt', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(3000)])), 'failed');
    assert.equal(await upload('noise.txt', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(3000, 2)])), 'failed');
    assert.equal(await upload('notes.txt', Buffer.from('Motivasiya nəzəriyyəsi: ehtiyaclar və məqsədlər.\r\n\tŠiuolaikinė vadyba. Мотивация персонала.', 'utf8')), 'ready');
  });

  test('a restored backup does not bring a deleted account back', async () => {
    const { createBackup, restoreBackup } = await import('../../src/services/backup.service.js');
    const stays = await registerUser(request, app, { name: 'Anna Stays' });
    const leaves = await registerUser(request, app, { name: 'Leo Leaves' });
    for (const user of [stays, leaves]) await post('/subjects', { name: `Course of ${user.user.name}` }, user.auth).expect(201);
    const { name } = await createBackup();
    await request(app).delete(`${API}/auth/me`).set('Authorization', leaves.auth).send({ password: leaves.password }).expect(204);
    await restoreBackup(name);
    assert.ok(await models.User.findById(stays.user.id).lean());
    assert.equal(await models.Subject.countDocuments({ owner: stays.user.id }), 1);
    assert.equal(await models.User.findById(leaves.user.id).lean(), null);
    assert.equal(await models.Subject.countDocuments({ owner: leaves.user.id }), 0);
    // Into an empty database: the newest backup knows who had left before it was made.
    const { name: newest } = await createBackup();
    await models.DeletedAccount.deleteMany({});
    await restoreBackup(newest);
    const [kept] = await models.DeletedAccount.find({ _id: leaves.user.id }).lean();
    assert.deepEqual(Object.keys(kept).sort(), ['_id', 'deletedAt'], 'only the number of the account is kept');
  });
});
