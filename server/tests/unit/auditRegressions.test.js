import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import { describe, it } from 'node:test';
import { planDayEvents } from '../../src/services/calendar/events.js';
import { validateAnswer } from '../../src/services/chat/prompts.js';
import { reschedulePlan } from '../../src/services/generation/reschedule.js';
import { sourceStripper } from '../../src/services/groups/sharedSet.service.js';
import { runHelper } from '../../src/services/lecture/transcribe.js';
import { createKeyedLimiter } from '../../src/services/mail/keyedLimiter.js';
import { applyEdits, deriveLists } from '../../src/services/notes/merge.js';
import { readZipEntryBuffer } from '../../src/services/parsers/zipGuard.js';
import { dueDayFor } from '../../src/services/push/reminders.js';

describe('Phase 12 backend audit regressions', () => {
  it('PM-011: reschedulePlan does not duplicate today or emit duplicate calendar UIDs when exam <= tomorrow', () => {
    const t1 = { id: 'topic-1', _id: 'topic-1', title: 'Motivation', order: 0, explanation: 'x'.repeat(200), questionCount: 4 };
    const plan = {
      generatedAt: new Date('2026-12-22T08:00:00Z'),
      days: [
        {
          date: new Date('2026-12-23T00:00:00Z'),
          title: 'Day 1',
          topics: ['topic-1'],
          tasks: ['Read notes: Motivation', 'Practise: Motivation'],
          minutes: 45,
          kind: 'learn',
        },
      ],
    };
    const ticks = new Map([['0:0', new Date('2026-12-23T09:00:00Z')]]);
    const rescheduled = reschedulePlan({
      plan,
      ticks,
      topics: [t1],
      examDate: new Date('2026-12-24T00:00:00Z'),
      todayKey: '2026-12-23',
    });

    const todayRows = rescheduled.days.filter((d) => new Date(d.date).toISOString().slice(0, 10) === '2026-12-23');
    assert.equal(todayRows.length, 1);

    const events = planDayEvents({
      subject: { id: 'sub-1', name: 'OB' },
      plan: {
        days: [
          { date: new Date('2026-12-23T00:00:00Z'), title: 'Morning', tasks: ['A'], minutes: 20 },
          { date: new Date('2026-12-23T00:00:00Z'), title: 'Evening', tasks: ['B'], minutes: 20 },
        ],
      },
      baseUrl: 'http://localhost:5173',
    });
    const uids = events.map((lines) => lines.join('\n').match(/^UID:(.+)$/m)?.[1]);
    assert.equal(uids.length, 2);
    assert.notEqual(uids[0], uids[1]);
  });

  it('PM-013: notes/merge tracks and preserves own.examples across regeneration', () => {
    const oldTopic = {
      title: 'Leadership',
      summary: 'Old summary',
      explanation: 'Old explanation',
      keyPoints: ['Point 1'],
      keyTerms: [{ term: 'Leader', definition: 'Guides a group' }],
      examples: ['Case A', 'Student Case B'],
      own: { keyPoints: [], keyTerms: [], examples: ['Student Case B'] },
      hidden: { keyPoints: [], keyTerms: [], examples: [] },
    };
    const derived = deriveLists(
      { keyPoints: ['Point 1'], keyTerms: [{ term: 'Leader', definition: 'Guides a group' }], examples: ['Case A', 'Dropped Case C'] },
      oldTopic,
    );
    assert.deepEqual(derived.own.examples, ['Student Case B']);
    assert.deepEqual(derived.hidden.examples, ['Dropped Case C']);

    const merged = applyEdits(
      { ...oldTopic, own: derived.own, hidden: derived.hidden },
      {
        title: 'Leadership',
        summary: 'Fresh summary',
        explanation: 'Fresh explanation',
        keyPoints: ['Point 1'],
        keyTerms: [{ term: 'Leader', definition: 'Guides a group' }],
        examples: ['Case A', 'Dropped Case C', 'Fresh Case D'],
      },
    );
    assert.ok(merged.examples.includes('Student Case B'));
    assert.ok(merged.examples.includes('Fresh Case D'));
    assert.equal(merged.examples.includes('Dropped Case C'), false);
  });

  it('PM-004: sourceStripper matches uploaded filenames case-insensitively while leaving empty list intact', () => {
    const strip = sourceStripper(['Private_Lecture.PDF']);
    assert.equal(strip('Concept explained well (private_lecture.pdf, slide 4).'), 'Concept explained well.');
    assert.equal(strip('Another line (Private_Lecture.PDF).'), 'Another line.');
    assert.equal(sourceStripper([])('Unchanged (a.pdf)'), 'Unchanged (a.pdf)');
  });

  it('PM-025 / PM-056: dueDayFor handles midnight wrap-around catch-up within 90 minutes', () => {
    const reminder = { enabled: true, time: '23:30', days: [2] }; // Tuesday
    const sub = { timeZone: 'UTC', lastSentOn: null };
    // Wednesday 2026-12-23T00:15:00Z -> 45 min after Tuesday 23:30
    assert.equal(dueDayFor(reminder, sub, new Date('2026-12-23T00:15:00Z')), '2026-12-22');
    // Already sent for Tuesday -> returns null
    assert.equal(dueDayFor(reminder, { ...sub, lastSentOn: '2026-12-22' }, new Date('2026-12-23T00:15:00Z')), null);
    // Past 90 minutes -> returns null
    assert.equal(dueDayFor(reminder, sub, new Date('2026-12-23T01:15:00Z')), null);
  });

  it('PM-034: validateAnswer keeps parenthesized publication years intact', () => {
    const check = validateAnswer(3);
    const out = check({ answer: 'Maslow (1943) proposed this hierarchy [1].', citations: [1] });
    assert.equal(out.answer, 'Maslow (1943) proposed this hierarchy.');
  });

  it('PM-001: runHelper ignores blank lines and rejects malformed JSON stdout safely instead of crashing Node', async () => {
    const makeChild = () =>
      Object.assign(new EventEmitter(), {
        stdout: new PassThrough(),
        stderr: new PassThrough(),
        stdin: new Writable({ write(_chunk, _enc, cb) { cb(); } }),
        kill() {
          this.emit('close', 0);
        },
      });

    const childMalformed = makeChild();
    const pMalformed = runHelper(() => childMalformed, { silenceMs: 2000 });
    childMalformed.stdout.write('WARNING: CUDA library debug output\n');
    await assert.rejects(pMalformed, /invalid output/i);

    const childBlank = makeChild();
    const pBlank = runHelper(() => childBlank, { silenceMs: 2000 });
    childBlank.stdout.write('\n   \n{"progress":0.5}\n{"text":"Hello world","language":"en"}\n');
    childBlank.stdout.end();
    const res = await pBlank;
    assert.equal(res.text, 'Hello world');
  });

  it('PM-021: readZipEntryBuffer enforces byte cap even when zip header lies', async () => {
    const fakeEntry = {
      _data: { uncompressedSize: 10 },
      internalStream() {
        const s = new PassThrough();
        queueMicrotask(() => {
          s.write(Buffer.alloc(64));
          s.write(Buffer.alloc(64));
          s.end();
        });
        return s;
      },
    };
    await assert.rejects(() => readZipEntryBuffer(fakeEntry, 100), /too large/i);
  });

  it('PM-030: createKeyedLimiter bounds internal Map at maxKeys in O(1)', () => {
    const limiter = createKeyedLimiter({ windowMs: 60_000, limit: 5, maxKeys: 3 });
    assert.equal(limiter.hit('k1', 1000).allowed, true);
    assert.equal(limiter.hit('k1', 1001).remaining, 3);
    assert.equal(limiter.hit('k2', 1002).allowed, true);
    assert.equal(limiter.hit('k3', 1003).allowed, true);
    // Adding k4 evicts oldest key (k1) so memory stays bounded and k1 starts fresh
    assert.equal(limiter.hit('k4', 1004).allowed, true);
    assert.equal(limiter.hit('k1', 1005).remaining, 4);
  });
});
