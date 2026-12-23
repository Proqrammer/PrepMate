import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AZ_FORMATS } from './azFormat.js';

const date = new Date('2026-12-22T21:06:00Z');
const day = (options, value = date) => AZ_FORMATS.DateTimeFormat({ timeZone: 'UTC', ...options }).format(value);

describe('Azerbaijani formats (browsers have no data for them)', () => {
  it('writes dates with Azerbaijani month and weekday names', () => {
    assert.equal(day({ day: 'numeric', month: 'short', year: 'numeric' }), '22 dek 2026');
    assert.equal(day({ day: 'numeric', month: 'long', year: 'numeric' }), '22 dekabr 2026');
    assert.equal(day({ weekday: 'long', day: 'numeric', month: 'long' }), '22 dekabr, çərşənbə axşamı');
    assert.equal(day({ weekday: 'short' }), 'Ç.a.');
    assert.equal(day({ weekday: 'narrow' }, new Date('2026-12-27T00:00:00Z')), 'B');
  });

  it('respects the time zone and uses 24-hour time', () => {
    assert.equal(day({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }), '22 dek 2026, 21:06');
    assert.equal(day({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baku' }), '23 dek, 01:06');
    assert.equal(day({ hour: '2-digit', minute: '2-digit' }, new Date('2026-12-22T00:05:00Z')), '00:05');
  });

  it('writes the seconds only when they are asked for', () => {
    const at = new Date('2026-12-22T05:06:07Z');
    const time = { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' };
    assert.equal(AZ_FORMATS.DateTimeFormat(time).format(at), '05:06');
    assert.equal(AZ_FORMATS.DateTimeFormat({ ...time, second: '2-digit' }).format(at), '05:06:07');
  });

  it('formats numbers, percentages, lists and relative times', () => {
    assert.equal(AZ_FORMATS.NumberFormat().format(12345.6), '12.345,6');
    assert.equal(AZ_FORMATS.NumberFormat({ style: 'percent', maximumFractionDigits: 0 }).format(0.42), '42%');
    assert.equal(AZ_FORMATS.ListFormat({ type: 'conjunction' }).format(['a', 'b', 'c']), 'a, b və c');
    assert.equal(AZ_FORMATS.ListFormat({ type: 'disjunction' }).format(['a', 'b']), 'a və ya b');
    assert.equal(AZ_FORMATS.ListFormat().format(['a']), 'a');
    const relative = AZ_FORMATS.RelativeTimeFormat();
    assert.deepEqual([relative.format(1, 'day'), relative.format(3, 'day'), relative.format(-2, 'hours')], ['sabah', '3 gün sonra', '2 saat əvvəl']);
  });
});
