/** OCR queue: a cap of waiting files per student, and deleting a material / subject / account cancels it. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';

process.env.OCR_MAX_PENDING_PER_USER = '2';
const SCANNED = path.join(FIXTURES_DIR, 'ocr', 'scanned-motivation.pdf');

describe('OCR queue', { skip }, () => {
  let app;
  let request;
  let models;
  let ocr;

  const as = (user, method, url) => request(app)[method](`/api/v1${url}`).set('Authorization', user.auth);
  const newSubject = async (user) => (await as(user, 'post', '/subjects').send({ name: 'Scans' }).expect(201)).body.subject;
  const upload = async (user, subject, count) => {
    const req = as(user, 'post', `/subjects/${subject.id}/materials`);
    for (let i = 0; i < count; i += 1) req.attach('files', SCANNED, `scan-${i}.pdf`);
    return (await req.expect(201)).body.materials;
  };
  const filesLeft = async () => (await fs.readdir(ocr.ocrDir()).catch(() => [])).length;
  const waitUntil = async (check) => {
    for (let i = 0; i < 100; i += 1) {
      if (await check()) return true;
      await sleep(20);
    }
    return false;
  };

  before(async () => {
    ({ app, request, models } = await startTestApp());
    ocr = await import('../../src/services/ocr.service.js');
  });
  after(async () => {
    await ocr?.waitForOcrIdle();
    await stopTestApp();
  });

  it('refuses files above the cap, per student, and frees the places on delete', async () => {
    const [ann, ben] = [await registerUser(request, app), await registerUser(request, app)];
    const subject = await newSubject(ann);
    const materials = await upload(ann, subject, 3);
    assert.deepEqual(materials.map((m) => m.status), ['processing', 'processing', 'failed']);
    assert.match(materials[2].error, /2 scanned files waiting/);
    assert.equal((await upload(ann, subject, 1))[0].status, 'failed');
    assert.equal((await upload(ben, await newSubject(ben), 1))[0].status, 'processing', 'other students are not affected');

    // Deleting the running and the queued file: both stop now, the files are gone, the places are free.
    const started = Date.now();
    await as(ben, 'delete', `/materials/${materials[0].id}`).expect(404);
    for (const m of materials.slice(0, 2)) await as(ann, 'delete', `/materials/${m.id}`).expect(204);
    assert.ok(await waitUntil(async () => (await filesLeft()) === 1), 'only the other student’s scan is left');
    const again = await upload(ann, subject, 2);
    assert.deepEqual(again.map((m) => m.status), ['processing', 'processing']);
    assert.equal((await models.Material.countDocuments({ _id: materials[0].id })), 0, 'a cancelled material is not written again');

    // Deleting the subject and the account cancels as well.
    await as(ann, 'delete', `/subjects/${subject.id}`).expect(204);
    await as(ben, 'delete', '/auth/me').send({ password: ben.password }).expect(204);
    await ocr.waitForOcrIdle();
    assert.equal(await filesLeft(), 0);
    assert.equal(await models.Material.countDocuments({ status: 'processing' }), 0);
    assert.ok(Date.now() - started < 20_000);
  });

  it('still recognises a file after others were cancelled, and frees its place', async () => {
    const user = await registerUser(request, app);
    const subject = await newSubject(user);
    const [first, second] = await upload(user, subject, 2);
    await as(user, 'delete', `/materials/${first.id}`).expect(204);
    await ocr.waitForOcrIdle();
    const done = await models.Material.findById(second.id).lean();
    assert.equal(done.status, 'ready', done.error);
    const release = [ocr.reserveOcrPlace(user.user.id), ocr.reserveOcrPlace(user.user.id)];
    assert.throws(() => ocr.reserveOcrPlace(user.user.id), (err) => err.code === 'OCR_QUEUE_FULL');
    release.forEach((free) => (free(), free()));
    ocr.reserveOcrPlace(user.user.id)();
  });
});
