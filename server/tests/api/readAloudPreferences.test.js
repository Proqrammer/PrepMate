/** R3-B: read-aloud settings are part of the per-user preferences (rate, auto-read, voice per language). */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { registerUser, skip, startTestApp, stopTestApp } from '../helpers/setup.js';

describe('read-aloud preferences (R3-B)', { skip }, () => {
  let app;
  let request;
  let student;

  before(async () => {
    ({ app, request } = await startTestApp());
    student = await registerUser(request, app);
  });
  after(stopTestApp);

  const patch = (body) => request(app).patch('/api/v1/preferences').set('Authorization', student.auth).send(body);

  it('has defaults and merges partial updates key by key', async () => {
    const { body } = await request(app).get('/api/v1/preferences').set('Authorization', student.auth).expect(200);
    assert.deepEqual(body.preferences.readAloud, { rate: 1, autoReadCards: false, voiceEn: '', voiceLt: '', voiceRu: '', voiceAz: '', voiceTr: '' });

    await patch({ readAloud: { rate: 1.25, voiceLt: 'Microsoft Ona Online (Natural) - Lithuanian (Lithuania)' } }).expect(200);
    const res = await patch({ readAloud: { autoReadCards: true } }).expect(200);
    assert.equal(res.body.preferences.readAloud.rate, 1.25);
    assert.equal(res.body.preferences.readAloud.autoReadCards, true);
    assert.match(res.body.preferences.readAloud.voiceLt, /Lithuanian/);
    assert.equal(res.body.preferences.readAloud.voiceEn, '');
    // Other groups are untouched.
    assert.equal(res.body.preferences.pomodoro.focusMin, 25);
  });

  it('validates the values', async () => {
    await patch({ readAloud: { rate: 3 } }).expect(400);
    await patch({ readAloud: { rate: 0.2 } }).expect(400);
    await patch({ readAloud: { voiceDe: 'x' } }).expect(400);
    await patch({ readAloud: { voiceEn: 'x'.repeat(301) } }).expect(400);
  });
});
