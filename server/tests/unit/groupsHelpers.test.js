import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatInviteCode, generateInviteCode, normalizeInviteCode } from '../../src/services/groups/group.service.js';
import { pointsFor } from '../../src/services/groups/quizRoom.service.js';
import { cardTextFor } from '../../src/services/groups/copy.service.js';
import { sourceStripper } from '../../src/services/groups/sharedSet.service.js';
import { assertInviteAttemptsLeft, INVITE_MAX_FAILURES, recordInviteFailure, resetInviteFailures } from '../../src/services/groups/inviteGuard.js';

describe('study group helpers (W3 #13)', () => {
  it('generates unambiguous 12-symbol invite codes and normalises user input', () => {
    const codes = new Set(Array.from({ length: 500 }, () => generateInviteCode()));
    assert.equal(codes.size, 500);
    for (const code of codes) assert.match(code, /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{12}$/);
    const code = [...codes][0];
    assert.equal(normalizeInviteCode(formatInviteCode(code).toLowerCase()), code);
    assert.equal(normalizeInviteCode(` ${formatInviteCode(code)} `), code);
    assert.equal(normalizeInviteCode('ABCD-EFGH-IJK0'), '', 'I and 0 are not in the alphabet');
    assert.equal(normalizeInviteCode('short'), '');
    assert.equal(normalizeInviteCode(undefined), '');
  });

  it('scores quiz answers: 500 for correct plus up to 500 for speed', () => {
    assert.equal(pointsFor({ correct: false, elapsedMs: 0, limitMs: 20000 }), 0);
    assert.equal(pointsFor({ correct: true, elapsedMs: 0, limitMs: 20000 }), 1000);
    assert.equal(pointsFor({ correct: true, elapsedMs: 10000, limitMs: 20000 }), 750);
    assert.equal(pointsFor({ correct: true, elapsedMs: 25000, limitMs: 20000 }), 500);
  });

  it('removes the sharer\'s file names from shared explanations', () => {
    const strip = sourceStripper(['Week 3 (Porter).pdf', 'notes.md', '']);
    assert.equal(
      strip('In your materials (Week 3 (Porter).pdf, slide 4), this description is given for “Rivalry”.'),
      'In your materials (Week 3 (Porter).pdf, slide 4), this description is given for “Rivalry”.'.replace(' (Week 3 (Porter).pdf, slide 4)', ''),
    );
    assert.equal(strip('The model answer is built from your materials (notes.md). Answer in your own words.'), 'The model answer is built from your materials. Answer in your own words.');
    assert.equal(strip('See notes.md for more.'), 'See for more.');
    assert.equal(strip('No sources (here).'), 'No sources (here).');
    assert.equal(sourceStripper([])('Unchanged (a.pdf)'), 'Unchanged (a.pdf)');
    assert.equal(strip(undefined), '');
  });

  it('turns shared items into flashcard text', () => {
    const mcq = cardTextFor({ kind: 'mcq', prompt: 'Q?', options: ['x', 'y'], correctOptionIndex: 1, explanation: 'Because.' });
    assert.equal(mcq.front, 'Q?\n\nA) x\nB) y');
    assert.equal(mcq.back, 'B) y\n\nBecause.');
    const outline = cardTextFor({ kind: 'outline', prompt: 'Discuss RBV', parts: ['Define'], keyTerms: [{ term: 'VRIN', definition: 'v r i n' }], points: [{ text: 'P1' }] });
    assert.equal(outline.front, 'Discuss RBV\n• Define');
    assert.equal(outline.back, 'VRIN: v r i n\n• P1');
    assert.equal(cardTextFor({ kind: 'open', prompt: 'Why?', modelAnswer: '' }).back, '—');
  });

  it('limits invalid invite codes per user', () => {
    resetInviteFailures();
    const now = Date.now();
    for (let i = 0; i < INVITE_MAX_FAILURES; i += 1) {
      assertInviteAttemptsLeft('u1', now);
      recordInviteFailure('u1', now);
    }
    assert.throws(() => assertInviteAttemptsLeft('u1', now), (err) => err.statusCode === 429);
    assert.doesNotThrow(() => assertInviteAttemptsLeft('u2', now));
    assert.doesNotThrow(() => assertInviteAttemptsLeft('u1', now + 16 * 60 * 1000), 'window passed');
    resetInviteFailures();
  });
});
