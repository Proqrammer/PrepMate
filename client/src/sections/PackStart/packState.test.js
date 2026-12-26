import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { packState, wantsPack } from './packState.js';

const file = (changes) => ({ id: 'm', role: 'material', status: 'ready', createdAt: '2027-01-02T10:00:00Z', ...changes });
const fresh = { lastGeneratedAt: null };
const made = { lastGeneratedAt: '2027-01-02T10:05:00Z' };
const job = (changes) => ({ status: 'completed', step: 'Done', createdAt: '2027-01-02T10:04:00Z', ...changes });
const of = (changes) => ({ subject: fresh, materials: [file()], job: null, active: false, problem: null, ...changes });

describe('from files to the first notes', () => {
  it('starts by itself as soon as a file is ready', () => {
    assert.equal(wantsPack(of()), true);
    assert.equal(wantsPack(of({ materials: [file(), file({ status: 'processing' })] })), false);
    assert.equal(wantsPack(of({ materials: [file({ status: 'failed' })] })), false);
    assert.equal(wantsPack(of({ materials: [file({ role: 'exam_questions' })] })), false);
  });

  it('starts again after a restart of the server, not after another failure', () => {
    assert.equal(wantsPack(of({ job: job({ status: 'failed', step: 'Interrupted' }) })), true);
    assert.equal(wantsPack(of({ job: job({ status: 'failed', step: 'Failed' }) })), false);
    assert.equal(wantsPack(of({ subject: made, job: job({ status: 'failed', step: 'Interrupted' }) })), false);
  });

  it('takes a later file that no job has seen, once', () => {
    const later = file({ createdAt: '2027-01-03T10:00:00Z' });
    assert.equal(wantsPack(of({ subject: made, job: job() })), false);
    assert.equal(wantsPack(of({ subject: made, job: job(), materials: [file(), later] })), true);
    assert.equal(wantsPack(of({ subject: made, job: job({ status: 'failed', createdAt: '2027-01-03T10:01:00Z' }), materials: [file(), later] })), false);
  });

  it('always has something to show until there are notes', () => {
    assert.equal(packState(of({ materials: [] })), null);
    assert.equal(packState(of()), 'ready');
    assert.equal(packState(of({ materials: [file(), file({ status: 'processing' })] })), 'reading');
    assert.equal(packState(of({ job: job({ status: 'running' }), active: true })), 'working');
    assert.equal(packState(of({ job: job({ status: 'failed' }) })), 'failed');
    assert.equal(packState(of({ problem: 'limit' })), 'failed');
    assert.equal(packState(of({ materials: [file({ role: 'exam_questions' }), file({ status: 'failed' })] })), 'list');
    assert.equal(packState(of({ materials: [file({ status: 'failed' })] })), 'unreadable');
    assert.equal(packState(of({ subject: made, job: job() })), null);
  });
});
