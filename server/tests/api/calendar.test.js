import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import ICAL from 'ical.js';
import { FIXTURES_DIR, registerUser, skip, sleep, startTestApp, stopTestApp } from '../helpers/setup.js';

const TXT = path.join(FIXTURES_DIR, 'organizational-behaviour.txt');
const DAY = 864e5;
const dateOnly = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);

describe('calendar export (.ics) and subscription links', { skip }, () => {
  let app;
  let request;
  let models;
  let alice;
  let bob;
  let subject;

  const api = (user) => ({
    get: (url) => request(app).get(`/api/v1${url}`).set('Authorization', user.auth),
    post: (url) => request(app).post(`/api/v1${url}`).set('Authorization', user.auth),
    delete: (url) => request(app).delete(`/api/v1${url}`).set('Authorization', user.auth),
  });
  const text = (res) => (Buffer.isBuffer(res.body) ? res.body.toString('utf8') : res.text);
  const getIcs = (req) => req.buffer(true).parse((res, cb) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  const parse = (ics) => new ICAL.Component(ICAL.parse(ics));

  const waitForJob = async (user, jobId) => {
    for (let i = 0; i < 300; i += 1) {
      const { job } = (await api(user).get(`/jobs/${jobId}`).expect(200)).body;
      if (job.status === 'completed') return job;
      if (job.status === 'failed') throw new Error(job.error);
      await sleep(100);
    }
    throw new Error('generation did not finish');
  };

  before(async () => {
    ({ app, request, models } = await startTestApp({ withQueue: true }));
    alice = await registerUser(request, app);
    bob = await registerUser(request, app);
    subject = (await api(alice).post('/subjects').send({ name: 'Organizacinė elgsena; Ədəbiyyat, şirkət', examDate: dateOnly(12) }).expect(201)).body.subject;
    await api(alice).post('/subjects').send({ name: 'Second subject', examDate: `${dateOnly(20)}T09:30:00.000Z` }).expect(201);
    await api(alice).post(`/subjects/${subject.id}/materials`).attach('files', TXT).expect(201);
    const { job } = (await api(alice).post(`/subjects/${subject.id}/generate`).send({}).expect(202)).body;
    await waitForJob(alice, job.id);
  });
  after(stopTestApp);

  it('downloads one subject as a valid iCalendar file with plan days and the exam', async () => {
    const res = await getIcs(api(alice).get(`/subjects/${subject.id}/calendar.ics`)).expect(200);
    assert.match(res.headers['content-type'], /^text\/calendar; charset=utf-8/);
    assert.match(res.headers['content-disposition'], /attachment; filename=".*study-plan\.ics"; filename\*=UTF-8''/);
    const ics = text(res);
    assert.ok(ics.endsWith('\r\n') && !/[^\r]\n/.test(ics), 'CRLF line ends');
    for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, 'folded at 75 octets');

    const plan = (await api(alice).get(`/subjects/${subject.id}/plan`).expect(200)).body.plan;
    const studyDays = plan.days.filter((d) => d.kind !== 'rest' || d.tasks?.length);
    const events = parse(ics).getAllSubcomponents('vevent').map((c) => new ICAL.Event(c));
    assert.equal(events.length, studyDays.length + 1);
    assert.equal(new Set(events.map((e) => e.uid)).size, events.length, 'unique UIDs');
    assert.equal(Number(res.headers['x-event-count']), events.length);

    const first = events[0];
    assert.equal(first.startDate.isDate, true);
    assert.equal(first.startDate.toString(), plan.days[0].date.slice(0, 10));
    assert.ok(first.summary.startsWith(`${subject.name}: `), 'UTF-8 subject name survives');
    assert.match(first.description, new RegExp(`/subjects/${subject.id}\\?tab=plan`));

    const exam = events.at(-1);
    assert.equal(exam.summary, `Exam: ${subject.name}`);
    assert.equal(exam.startDate.toString(), dateOnly(12));
    assert.equal(exam.component.getAllSubcomponents('valarm').length, 2);
  });

  it('keeps UIDs stable and raises SEQUENCE when tasks are ticked', async () => {
    const before = parse(text(await getIcs(api(alice).get(`/subjects/${subject.id}/calendar.ics`)).expect(200)));
    const progress = (await api(alice).get(`/subjects/${subject.id}/plan/progress`).expect(200)).body.progress;
    await sleep(1100);
    await api(alice).post(`/subjects/${subject.id}/plan/progress`).send({ planVersion: progress.planVersion, key: '0:0', done: true }).expect(200);
    const afterTick = parse(text(await getIcs(api(alice).get(`/subjects/${subject.id}/calendar.ics`)).expect(200)));
    const [a, b] = [before, afterTick].map((cal) => cal.getAllSubcomponents('vevent')[0]);
    assert.equal(a.getFirstPropertyValue('uid'), b.getFirstPropertyValue('uid'));
    assert.ok(b.getFirstPropertyValue('sequence') > a.getFirstPropertyValue('sequence'));
    assert.match(b.getFirstPropertyValue('description'), /✓ /);
  });

  it('downloads all subjects at once and is owner-scoped', async () => {
    const res = await getIcs(api(alice).get('/calendar.ics')).expect(200);
    const events = parse(text(res)).getAllSubcomponents('vevent').map((c) => new ICAL.Event(c));
    const exams = events.filter((e) => e.summary.startsWith('Exam: '));
    assert.equal(exams.length, 2);
    // Exam dates are calendar days (the API stores them as UTC midnight): all-day events.
    const other = exams.find((e) => e.summary === 'Exam: Second subject');
    assert.equal(other.startDate.toString(), dateOnly(20));

    await api(bob).get(`/subjects/${subject.id}/calendar.ics`).expect(404);
    await request(app).get(`/api/v1/subjects/${subject.id}/calendar.ics`).expect(401);
    const empty = parse(text(await getIcs(api(bob).get('/calendar.ics')).expect(200)));
    assert.equal(empty.getAllSubcomponents('vevent').length, 0);
  });

  it('serves a private subscription feed without login; links can be replaced and revoked', async () => {
    const created = (await api(alice).post('/calendar/feeds').send({}).expect(201)).body;
    assert.match(created.token, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(created.path, `/api/v1/calendar/${created.token}.ics`);
    assert.equal(created.feed.scope, 'all');

    const listed = (await api(alice).get('/calendar/feeds').expect(200)).body.feeds;
    assert.equal(listed.length, 1);
    assert.ok(!JSON.stringify(listed).includes(created.token), 'the token is never listed');
    assert.ok(!('tokenHash' in listed[0]));
    assert.equal((await models.CalendarFeed.findOne({}).lean()).tokenHash.length, 64);

    const feed = await getIcs(request(app).get(created.path)).expect(200);
    assert.match(feed.headers['content-type'], /^text\/calendar/);
    assert.match(feed.headers['cache-control'], /private/);
    const cal = parse(text(feed));
    assert.equal(cal.getFirstPropertyValue('refresh-interval')?.toString(), 'PT6H');
    assert.ok(cal.getAllSubcomponents('vevent').length > 2);
    assert.ok((await api(alice).get('/calendar/feeds').expect(200)).body.feeds[0].lastUsedAt);

    // A new link for the same scope replaces the old one.
    const replaced = (await api(alice).post('/calendar/feeds').send({ subjectId: null }).expect(201)).body;
    await request(app).get(created.path).expect(404);
    await request(app).get(replaced.path).expect(200);

    // Subject-scoped link; other users cannot see, create for or revoke it.
    const scoped = (await api(alice).post('/calendar/feeds').send({ subjectId: subject.id }).expect(201)).body;
    assert.equal(scoped.feed.subjectName, subject.name);
    const scopedCal = parse(text(await getIcs(request(app).get(scoped.path)).expect(200)));
    assert.ok(scopedCal.getAllSubcomponents('vevent').every((e) => !e.getFirstPropertyValue('summary').includes('Second subject')));
    await api(bob).post('/calendar/feeds').send({ subjectId: subject.id }).expect(404);
    await api(bob).delete(`/calendar/feeds/${scoped.feed.id}`).expect(404);
    assert.equal((await api(bob).get('/calendar/feeds').expect(200)).body.feeds.length, 0);
    assert.equal((await api(alice).get(`/calendar/feeds?subjectId=${subject.id}`).expect(200)).body.feeds.length, 1);

    // Revoking, unknown and malformed tokens: 404.
    await api(alice).delete(`/calendar/feeds/${replaced.feed.id}`).expect(204);
    await request(app).get(replaced.path).expect(404);
    await request(app).get('/api/v1/calendar/not-a-token.ics').expect(404);
    await request(app).get(`/api/v1/calendar/${'A'.repeat(32)}.ics`).expect(404);
    await api(alice).post('/calendar/feeds').send({ subjectId: 'nope' }).expect(400);

    // Deleting the subject removes its link.
    await api(alice).delete(`/subjects/${subject.id}`).expect(204);
    await request(app).get(scoped.path).expect(404);
    assert.equal(await models.CalendarFeed.countDocuments({ subject: subject.id }), 0);
  });
});
