import './helpers/setEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { filters } from '../../src/services/generation/pipeline.js';
import { queueFilters } from '../../src/jobs/queue.js';

// The app runs with mongoose.set('sanitizeFilter', true): operator objects must be trusted().
const id = () => new mongoose.Types.ObjectId();

const survivesSanitize = (filter) => {
  const copy = { ...filter };
  mongoose.sanitizeFilter(copy);
  return JSON.stringify(copy) === JSON.stringify(filter) && !JSON.stringify(copy).includes('$eq');
};

test('queue filters keep their operators under sanitizeFilter', () => {
  assert.ok(survivesSanitize(queueFilters.unfinished()));
  assert.deepEqual(queueFilters.unfinished().status.$in, ['queued', 'running']);
  assert.ok(survivesSanitize(queueFilters.nextQueued()));
});

test('pipeline filters keep their operators under sanitizeFilter', () => {
  const s = id();
  for (const f of [
    filters.byIds([id()]),
    filters.staleTopics(s, [id()]),
    filters.staleQuestions(s, [id()]),
    filters.readyMaterials(s, id()),
    filters.questionsOfTopic(s, id()),
  ]) {
    assert.ok(survivesSanitize(f), JSON.stringify(f));
  }
});

test('an untrusted operator would be neutralised (sanity check of the test itself)', () => {
  assert.equal(survivesSanitize({ _id: { $nin: [id()] } }), false);
});
