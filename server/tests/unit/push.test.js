import './helpers/setEnv.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prepmate-push-'));
process.env.PUSH_KEYS_FILE = path.join(root, 'keys', 'push.json');
const { UI_LANGUAGES } = await import('../../src/models/preferences.schema.js');
const { __setDeliverForTests, isPushAddress } = await import('../../src/services/push/send.js');
const { isDue, LATEST_MIN, localTime, messageFor, sendDueReminders } = await import('../../src/services/push/reminders.js');
const { sendTest } = await import('../../src/services/push.service.js');
const { PUSH_TEXTS } = await import('../../src/services/push/texts.js');

after(() => fs.rmSync(root, { recursive: true, force: true }));

describe('daily reminder', () => {
  const reminder = { enabled: true, time: '19:00', days: [0, 1, 2, 3, 4, 5, 6] };
  const browser = { timeZone: 'Asia/Baku', lastSentOn: null }; // UTC+4

  it('comes at the chosen time of the student’s own clock, once a day', () => {
    const at = (time) => new Date(`2026-12-23T${time}:00Z`); // a Wednesday
    assert.deepEqual(localTime(at('21:30'), 'Asia/Baku'), { day: '2026-12-24', weekday: 4, minute: 90 });
    assert.equal(isDue(reminder, browser, at('14:59')), false);
    assert.equal(isDue(reminder, browser, at('15:00')), true);
    assert.equal(isDue(reminder, browser, at('16:29')), true, 'the server was off for a while');
    assert.equal(isDue(reminder, browser, new Date(at('15:00').getTime() + (LATEST_MIN + 1) * 60_000)), false);
    assert.equal(isDue(reminder, { ...browser, lastSentOn: '2026-12-23' }, at('15:00')), false);
    assert.equal(isDue({ ...reminder, days: [1, 2] }, browser, at('15:00')), false);
    assert.equal(isDue({ ...reminder, enabled: false }, browser, at('15:00')), false);
  });

  it('says what is left, and nothing when all is done', () => {
    const course = { id: 'c1', name: 'Biology', daysLeft: 12, total: 9 };
    const say = (questions, goal = null, language = 'en') => messageFor({ questions, goal, language });
    assert.deepEqual(say({ course, courses: [course], remaining: 1 }), { title: 'Time to study', body: 'Biology: 1 question left today.', url: '/today?subject=c1' });
    assert.equal(say({ course, courses: [course], remaining: 3 }, null, 'az').body, 'Biology: bu gün 3 sual qalıb.');
    assert.equal(say({ course, courses: [course], remaining: 0 }), null);
    assert.equal(say({ course: null, courses: [] }, { goalMet: true }), null);
    assert.equal(say({ course: null, courses: [] }, { goalMet: false }).url, '/dashboard');
    assert.equal(say({ course: { ...course, total: 0 }, courses: [course] }, { goalMet: false }).url, '/dashboard', 'a course without questions');
    const near = { id: 'c2', name: 'History', daysLeft: 1 };
    assert.equal(say({ course, courses: [course, near], remaining: 0 }).url, '/subjects/c2/last-day');
    assert.match(say({ course, courses: [near, { ...near, name: 'Art', daysLeft: 0 }], remaining: 2 }).body, /Art: the exam is today/);
  });

  it('has every text in every language', () => {
    assert.deepEqual(Object.keys(PUSH_TEXTS).sort(), [...UI_LANGUAGES].sort());
    for (const texts of Object.values(PUSH_TEXTS)) assert.deepEqual(Object.keys(texts), Object.keys(PUSH_TEXTS.en));
  });
});

describe('push addresses', () => {
  it('are only those of the browsers’ own services', () => {
    for (const url of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.ok(isPushAddress(url), url);
    for (const url of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'nonsense']) assert.ok(!isPushAddress(url), url);
  });
});

describe('notifications API', () => {
  let call;
  let models;
  const sent = [];
  const body = { endpoint: 'https://fcm.googleapis.com/fcm/send/one', keys: { p256dh: 'BPk_x', auth: 'a1-_' }, tz: 'UTC' };
  let alice;
  let bob;

  before(async () => {
    const [{ default: request }, { app }, loaded, { useMemoryStore }, tokens] = await Promise.all([
      import('supertest'),
      import('../../src/app.js'),
      import('../../src/models/index.js'),
      import('./helpers/recallStore.js'),
      import('../../src/services/token.service.js'),
    ]);
    models = loaded;
    useMemoryStore();
    const user = async (name) => {
      const doc = await models.User.create({ name, email: `push.${name}@example.com`, passwordHash: 'x'.repeat(60), emailVerified: true });
      return { id: doc.id, auth: `Bearer ${tokens.signAccessToken(doc.id)}` };
    };
    [alice, bob] = [await user('alice'), await user('bob')];
    call = (method, url, user, data) => request(app)[method](`/api/v1${url}`).set('Authorization', user.auth).send(data);
    __setDeliverForTests(async (subscription, payload, options) => {
      sent.push({ endpoint: subscription.endpoint, options, ...JSON.parse(payload) });
    });
  });
  after(() => __setDeliverForTests(null));

  it('keeps one key pair', async () => {
    const first = (await call('get', '/push/key', alice).expect(200)).body.publicKey;
    assert.equal((await call('get', '/push/key', bob).expect(200)).body.publicKey, first);
    assert.equal(JSON.parse(fs.readFileSync(process.env.PUSH_KEYS_FILE)).publicKey, first);
  });

  it('adds a browser once; it follows the account that uses it', async () => {
    await call('put', '/push/subscription', alice, body).expect(204);
    await call('put', '/push/subscription', alice, { ...body, tz: 'Asia/Baku' }).expect(204);
    assert.deepEqual((await models.PushSubscription.find({}).lean()).map((s) => [String(s.owner), s.timeZone]), [[alice.id, 'Asia/Baku']]);
    await call('post', '/push/test', bob, { endpoint: body.endpoint }).expect(404);
    await call('put', '/push/subscription', bob, body).expect(204);
    assert.deepEqual((await models.PushSubscription.find({}).lean()).map((s) => String(s.owner)), [bob.id]);
    await call('put', '/push/subscription', alice, { ...body, endpoint: 'https://127.0.0.1:27017/' }).expect(400);
  });

  it('sends a test, and the reminder once a day', async () => {
    await call('post', '/push/test', bob, { endpoint: body.endpoint }).expect(204);
    assert.equal(sent.at(-1).tag, 'prepmate-test');
    assert.doesNotMatch(sent.at(-1).options.vapidDetails.subject, /push\.bob/);
    await models.User.updateOne({ _id: bob.id }, { $set: { 'preferences.reminder': { enabled: true, time: '12:00', days: [0, 1, 2, 3, 4, 5, 6] } } });
    sent.length = 0;
    const noon = new Date(`${new Date().toISOString().slice(0, 10)}T12:01:00Z`);
    await models.Subject.create({ owner: bob.id, name: 'Law', examDate: new Date(new Date().setUTCHours(0, 0, 0, 0) + 864e5) });
    assert.equal(await sendDueReminders(noon), 1);
    assert.equal(await sendDueReminders(noon), 0);
    assert.deepEqual(sent.map((message) => message.body), ['Law: the exam is tomorrow. See what is still open.']);
  });

  it('tries again while the push service does not know a new browser yet', async () => {
    let calls = 0;
    __setDeliverForTests(async () => {
      calls += 1;
      if (calls < 3) throw Object.assign(new Error('gone'), { statusCode: 410 });
    });
    await sendTest(bob.id, { endpoint: body.endpoint }, { waitMs: 1 });
    assert.equal(calls, 3);
    assert.equal(await models.PushSubscription.countDocuments({}), 1);
  });

  it('forgets a browser that is gone or was switched off', async () => {
    await models.PushSubscription.collection.updateOne({}, { $set: { createdAt: new Date(Date.now() - 864e5) } });
    __setDeliverForTests(async () => {
      throw Object.assign(new Error('gone'), { statusCode: 410 });
    });
    await call('post', '/push/test', bob, { endpoint: body.endpoint }).expect(503);
    assert.equal(await models.PushSubscription.countDocuments({}), 0);
    await call('put', '/push/subscription', alice, body).expect(204);
    await call('delete', '/push/subscription', bob, { endpoint: body.endpoint }).expect(204);
    assert.equal(await models.PushSubscription.countDocuments({}), 1, 'only the owner can switch it off');
    await call('delete', '/push/subscription', alice, { endpoint: body.endpoint }).expect(204);
    assert.equal(await models.PushSubscription.countDocuments({}), 0);
  });
});
