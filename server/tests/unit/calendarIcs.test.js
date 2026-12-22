import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import ICAL from 'ical.js';
import { buildCalendar, escapeText, foldLine, formatDate, isDateOnly } from '../../src/services/calendar/ics.js';
import { examEvent, examUid, planDayEvents, planDayUid, sequenceOf } from '../../src/services/calendar/events.js';

const octets = (line) => Buffer.byteLength(line, 'utf8');

const subject = {
  id: '64b000000000000000000001',
  name: 'Tarptautinis verslas; ƏÖÜ, šįų — Başarı',
  examDate: new Date('2027-01-20T00:00:00.000Z'),
  createdAt: new Date('2026-11-01T10:00:00Z'),
  updatedAt: new Date('2026-12-01T10:00:00Z'),
};
const plan = {
  generatedAt: new Date('2026-12-10T08:00:00Z'),
  updatedAt: new Date('2026-12-10T08:00:00Z'),
  days: [
    { date: new Date('2027-01-10T00:00:00Z'), title: 'Learn: Globalizacija, rinkos; ir „kultūra“', kind: 'learn', minutes: 90, topics: ['t1'], tasks: ['Read the notes on Ədəbiyyat, şirkət', 'Answer 5 questions \\ check'] },
    { date: new Date('2027-01-11T00:00:00Z'), title: 'Rest', kind: 'rest', minutes: 0, topics: [], tasks: [] },
    { date: new Date('2027-01-12T00:00:00Z'), title: 'Mock exam', kind: 'mock', minutes: 60, topics: [], tasks: ['Timed mock exam'] },
  ],
};

describe('iCalendar writer (RFC 5545)', () => {
  it('escapes TEXT values', () => {
    assert.equal(escapeText('a,b;c\\d\ne\r\nf'), 'a\\,b\\;c\\\\d\\ne\\nf');
    assert.equal(escapeText('x\u0007y'), 'xy');
  });

  it('folds lines at 75 octets without splitting UTF-8 characters', () => {
    const long = `SUMMARY:${'Ə'.repeat(50)}${'š'.repeat(40)}🎓${'a'.repeat(100)}`;
    const folded = foldLine(long);
    const lines = folded.split('\r\n');
    assert.ok(lines.length > 2);
    for (const [i, line] of lines.entries()) {
      assert.ok(octets(line) <= 75, `line ${i} has ${octets(line)} octets`);
      if (i > 0) assert.equal(line[0], ' ');
      assert.ok(!line.includes('\uFFFD'));
    }
    assert.equal(lines.map((l, i) => (i ? l.slice(1) : l)).join(''), long);
    assert.equal(foldLine('SHORT:x'), 'SHORT:x');
  });

  it('formats dates and detects date-only values', () => {
    assert.equal(formatDate('2027-01-05T00:00:00Z'), '20270105');
    assert.equal(isDateOnly('2027-01-05T00:00:00Z'), true);
    assert.equal(isDateOnly('2027-01-05T09:30:00Z'), false);
  });

  it('builds plan-day and exam events that parse cleanly with ical.js', () => {
    const now = new Date('2026-12-21T12:00:00Z');
    const done = new Map([['0:1', new Date()]]);
    const events = [
      ...planDayEvents({ subject, plan, done, topicTitles: new Map([['t1', 'Globalizacija']]), baseUrl: 'https://app.example.lt/', now }),
      examEvent({ subject, baseUrl: 'https://app.example.lt', now }),
    ];
    assert.equal(events.length, 3, 'rest day without tasks is skipped');
    const ics = buildCalendar({ prodId: '-//PrepMate//Test//EN', name: `PrepMate: ${subject.name}`, events, refreshHours: 6 });

    // CRLF everywhere, final CRLF, every physical line ≤ 75 octets.
    assert.ok(ics.endsWith('\r\n'));
    assert.ok(!/[^\r]\n/.test(ics), 'only CRLF line ends');
    for (const line of ics.split('\r\n')) assert.ok(octets(line) <= 75);

    const vcal = new ICAL.Component(ICAL.parse(ics));
    assert.equal(vcal.getFirstPropertyValue('version'), '2.0');
    // ical.js keeps unknown X- properties raw (escaped TEXT, as calendar apps expect it).
    assert.equal(vcal.getFirstPropertyValue('x-wr-calname'), escapeText(`PrepMate: ${subject.name}`));
    const vevents = vcal.getAllSubcomponents('vevent');
    assert.equal(vevents.length, 3);

    const day = new ICAL.Event(vevents[0]);
    assert.equal(day.uid, planDayUid(subject.id, plan.days[0].date));
    assert.equal(day.summary, `${subject.name}: ${plan.days[0].title}`);
    assert.equal(day.startDate.isDate, true);
    assert.equal(day.startDate.toString(), '2027-01-10');
    assert.equal(day.endDate.toString(), '2027-01-11');
    assert.match(day.description, /Topics: Globalizacija/);
    assert.match(day.description, /• Read the notes on Ədəbiyyat, şirkət/);
    assert.match(day.description, /✓ Answer 5 questions \\ check/);
    assert.match(day.description, /Open in PrepMate: https:\/\/app\.example\.lt\/subjects\/64b000000000000000000001\?tab=plan/);
    assert.equal(vevents[0].getFirstPropertyValue('sequence'), sequenceOf(plan.updatedAt));
    assert.ok(vevents[0].getFirstPropertyValue('dtstamp'));

    const exam = new ICAL.Event(vevents[2]);
    assert.equal(exam.uid, examUid(subject.id));
    assert.equal(exam.summary, `Exam: ${subject.name}`);
    assert.equal(exam.startDate.toString(), '2027-01-20');
    const alarms = vevents[2].getAllSubcomponents('valarm');
    assert.equal(alarms.length, 2);
    assert.deepEqual(alarms.map((a) => a.getFirstPropertyValue('trigger').toString()), ['-PT15H', 'PT7H']);
  });

  it('timed exams get a 2-hour event with reminders 1 day and 2 hours before', () => {
    const lines = examEvent({ subject: { ...subject, examDate: new Date('2027-01-20T09:30:00Z') }, baseUrl: 'http://localhost:5173' });
    const ics = buildCalendar({ prodId: '-//x//EN', events: [lines] });
    const event = new ICAL.Component(ICAL.parse(ics)).getFirstSubcomponent('vevent');
    assert.equal(event.getFirstPropertyValue('dtstart').toString(), '2027-01-20T09:30:00Z');
    assert.equal(event.getFirstPropertyValue('dtend').toString(), '2027-01-20T11:30:00Z');
    assert.deepEqual(
      event.getAllSubcomponents('valarm').map((a) => a.getFirstPropertyValue('trigger').toString()),
      ['-P1D', '-PT2H'],
    );
  });

  it('names, topics and tasks cannot add properties or events', () => {
    const evil = 'X\r\nEND:VEVENT\r\nBEGIN:VEVENT\nSUMMARY:fake\rATTACH:https://evil.example\u2028URL:https://evil.example\u0085UID:1\u0000';
    const events = [
      ...planDayEvents({
        subject: { ...subject, name: evil },
        plan: { ...plan, days: [{ ...plan.days[0], title: evil, topics: ['t1'], tasks: [evil] }] },
        topicTitles: new Map([['t1', evil]]),
        baseUrl: 'https://app.example',
      }),
      examEvent({ subject: { ...subject, name: evil }, baseUrl: 'https://app.example' }),
    ];
    const ics = buildCalendar({ prodId: '-//T//EN', name: evil, description: evil, events });
    // eslint-disable-next-line no-control-regex
    assert.ok(!/[\u0000\u0085\u2028\u2029]/.test(ics) && !/[^\r]\n|\r[^\n]/.test(ics));
    const calendar = new ICAL.Component(ICAL.parse(ics));
    const parsed = calendar.getAllSubcomponents('vevent');
    assert.equal(parsed.length, 2);
    for (const event of parsed) {
      assert.equal(event.getAllProperties('uid').length, 1);
      assert.equal(event.getAllProperties('attach').length, 0);
      assert.match(event.getFirstPropertyValue('url'), /^https:\/\/app\.example\//);
      assert.equal(event.getAllProperties('summary').length, 1);
    }
  });

  it('UIDs are stable and SEQUENCE grows with every revision', () => {
    const a = planDayEvents({ subject, plan, baseUrl: 'x' });
    const b = planDayEvents({ subject, plan: { ...plan, updatedAt: new Date('2026-12-15T00:00:00Z') }, baseUrl: 'x' });
    const uid = (lines) => lines.find((l) => l.startsWith('UID:'));
    const seq = (lines) => Number(lines.find((l) => l.startsWith('SEQUENCE:')).slice(9));
    assert.equal(uid(a[0]), uid(b[0]));
    assert.ok(seq(b[0]) > seq(a[0]));
    assert.equal(examEvent({ subject: { ...subject, examDate: null }, baseUrl: 'x' }), null);
  });
});
