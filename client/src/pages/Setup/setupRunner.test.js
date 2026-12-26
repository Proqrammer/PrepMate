import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSetupRunner } from './setupRunner.js';

const file = (name, size = 10) => ({ name, size });
const httpError = (status) => Object.assign(new Error('http'), { response: { status } });

/** A small server in memory. `fail[call]` is a queue: an error to throw, or 'lost' (done, but the answer is lost). */
function setup({ fail = {}, broken = {}, noQuestions = [], lectures = [], scanned = {}, subject = {} } = {}) {
  const db = { subjects: [], materials: [], questions: [], jobs: [], calls: [], saved: null };
  let id = 0;
  const api = {
    listSubjects: () => [...db.subjects],
    createSubject: (payload) => {
      const created = { id: `s${++id}`, ...subject, ...payload };
      db.subjects.push(created);
      return created;
    },
    getSubject: () => ({ subject: { ...subject, ...db.subjects[0] }, materials: db.materials, latestJob: db.jobs.at(-1) ?? null }),
    listMaterials: () => {
      const now = db.materials.map((m) => ({ ...m }));
      for (const m of db.materials) if (m.status === 'processing' && --m.polls <= 0) m.status = 'ready';
      return now;
    },
    uploadMaterials: (_, [f]) => {
      const bad = broken[f.name]-- > 0;
      const m = { id: `m${++id}`, originalName: f.name, size: f.size, role: 'material', createdAt: '2027-01-02', status: bad ? 'failed' : scanned[f.name] ? 'processing' : 'ready', polls: scanned[f.name], error: bad ? 'No text' : null };
      db.materials.push(m);
      return [{ ...m }];
    },
    deleteMaterial: (materialId) => {
      db.materials = db.materials.filter((m) => m.id !== materialId);
    },
    startGeneration: (_, parts) => db.jobs.push({ status: 'completed', parts }),
    previewExamQuestions: (_, text) => text.split('\n').map((line) => ({ text: line })),
    addExamQuestions: (_, text) => text.split('\n').forEach((line) => db.questions.push({ text: line })),
    listExamQuestions: () => ({ examQuestions: db.questions, sources: [...new Set(db.questions.map((q) => q.material))].map((material) => ({ material, count: 1 })) }),
    uploadExamQuestionFiles: (_, [f]) => {
      const m = { id: `m${++id}`, originalName: f.name, size: f.size, role: lectures.includes(f.name) ? 'material' : 'exam_questions', status: 'ready' };
      db.materials.push(m);
      const questions = [...noQuestions, ...lectures].includes(f.name) ? [] : [{ text: 'Q', material: m.id }];
      db.questions.push(...questions);
      return { materials: [m], examQuestions: questions };
    },
  };
  const services = Object.fromEntries(
    Object.entries(api).map(([name, call]) => [
      name,
      async (...args) => {
        db.calls.push(name);
        const problem = fail[name]?.shift();
        if (problem && problem !== 'lost') throw problem;
        const result = call(...args);
        if (problem === 'lost') throw new Error('network');
        return result;
      },
    ]),
  );
  const memory = { save: (entry) => (db.saved = entry), clear: () => (db.saved = null) };
  const runner = createSetupRunner(services, { memory, wait: async () => {} });
  runner.subscribe(() => {});
  return { db, runner, count: (name) => db.calls.filter((call) => call === name).length };
}
const course = { userId: 'u1', name: 'Course', payload: { name: 'Course' } };

describe('setting up a course', () => {
  it('creates the course, reads the slides, sorts them, then adds the list', async () => {
    const { db, runner } = setup({ scanned: { 'b.pdf': 3 } });
    await runner.start({ ...course, files: [file('a.pdf'), file('b.pdf')], list: { text: 'One?\nTwo?' } });
    const { status, hasList, isNew } = runner.getState();
    assert.deepEqual({ status, hasList, isNew }, { status: 'done', hasList: true, isNew: true });
    assert.deepEqual(db.jobs.map((job) => job.parts), [undefined]);
    assert.equal(db.questions.length, 2);
    assert.ok(db.calls.indexOf('startGeneration') < db.calls.indexOf('addExamQuestions'));
    assert.equal(db.saved, null);
  });

  it('a new course waits for its first questions, one that exists does not', async () => {
    const { db, runner, count } = setup();
    db.questions.push({ text: 'Made from the slides' });
    await runner.start({ ...course, files: [file('a.pdf')] });
    assert.deepEqual([runner.getState().status, runner.getState().hasQuestions], ['done', true]);
    const before = count('listExamQuestions');
    await runner.start({ userId: 'u1', subjectId: 's1', name: 'Course', files: [file('b.pdf')] });
    assert.deepEqual([runner.getState().status, runner.getState().isNew, count('listExamQuestions')], ['done', false, before]);
  });

  it('opens the course although its questions could not be loaded', async () => {
    const { runner } = setup({ fail: { listExamQuestions: [httpError(500)] } });
    await runner.start({ ...course, files: [file('a.pdf')] });
    assert.deepEqual([runner.getState().status, runner.getState().hasQuestions], ['done', false]);
  });

  it('does not make a second course when the answer was lost', async () => {
    const { db, runner } = setup({ fail: { createSubject: ['lost'] } });
    await runner.start(course);
    assert.equal(runner.getState().status, 'failed');
    assert.equal(runner.getState().phase, 'course');
    await runner.retry();
    assert.equal(runner.getState().status, 'done');
    assert.equal(db.subjects.length, 1);
  });

  it('tries again only what is not finished', async () => {
    const { db, runner, count } = setup({ fail: { uploadMaterials: [null, httpError(500)] } });
    await runner.start({ ...course, files: [file('a.pdf'), file('b.pdf')] });
    assert.equal(runner.getState().phase, 'slides');
    assert.deepEqual(db.saved, { userId: 'u1', subjectId: 's1', name: 'Course' });
    await runner.retry();
    assert.equal(runner.getState().status, 'done');
    assert.equal(count('createSubject'), 1);
    assert.deepEqual(db.materials.map((m) => m.originalName), ['a.pdf', 'b.pdf']);
  });

  it('does not store a file twice when the answer was lost', async () => {
    const { db, runner } = setup({ fail: { uploadMaterials: ['lost'] } });
    await runner.start({ ...course, files: [file('a.pdf')] });
    await runner.retry();
    assert.equal(db.materials.length, 1);
    assert.equal(db.jobs.length, 1);
  });

  it('names an unreadable file; it can be replaced or left out', async () => {
    const { db, runner } = setup({ broken: { 'b.pdf': 2 } });
    await runner.start({ ...course, files: [file('a.pdf'), file('b.pdf')] });
    assert.deepEqual(runner.getState().problem, { kind: 'unreadable', files: [{ name: 'b.pdf', message: 'No text' }] });
    await runner.retry();
    assert.equal(runner.getState().status, 'failed');
    assert.equal(db.materials.length, 2); // the failed copy was replaced, not kept twice
    await runner.skip();
    assert.equal(runner.getState().status, 'done');
    assert.equal(db.jobs.length, 1);
  });

  it('asks for another list when the file has no questions', async () => {
    const { db, runner } = setup({ noQuestions: ['wrong.pdf'] });
    await runner.start({ ...course, files: [file('a.pdf')], list: { file: file('wrong.pdf') } });
    assert.equal(runner.getState().problem.kind, 'noQuestions');
    assert.equal(runner.getState().phase, 'list');
    await runner.replaceList({ file: file('list.pdf') });
    assert.equal(runner.getState().status, 'done');
    assert.equal(db.questions.length, 1);
    assert.deepEqual(db.materials.map((m) => m.originalName), ['a.pdf', 'list.pdf']);
  });

  it('makes notes from a lecture that was given as the list', async () => {
    const { db, runner } = setup({ lectures: ['lecture.pdf'] });
    await runner.start({ ...course, files: [], list: { file: file('lecture.pdf') } });
    assert.equal(runner.getState().status, 'done');
    assert.equal(db.materials.length, 1);
    assert.equal(db.jobs.length, 1);
  });

  it('does not add a pasted list twice when the answer was lost', async () => {
    const { db, runner } = setup({ fail: { addExamQuestions: ['lost'] } });
    await runner.start({ ...course, list: { text: 'One?\nTwo?' } });
    await runner.retry();
    assert.equal(db.questions.length, 2);
  });

  it('goes on without the list', async () => {
    const { runner } = setup({ fail: { addExamQuestions: [httpError(422)] } });
    await runner.start({ ...course, list: { text: 'x?' } });
    await runner.skip();
    assert.equal(runner.getState().status, 'done');
    assert.equal(runner.getState().hasList, false);
  });

  it('keeps the practice questions of a course that has them', async () => {
    const { db, runner } = setup({ subject: { lastGeneratedAt: '2027-01-01' } });
    await runner.start({ userId: 'u1', subjectId: 's9', name: 'Course', files: [file('new.pdf')] });
    assert.deepEqual(db.jobs[0].parts, ['notes']);
    assert.equal(db.subjects.length, 0);
    assert.equal(runner.getState().isNew, false);
  });

  it('forgets the result when nobody looks at the page', async () => {
    const { runner } = setup();
    await runner.start(course);
    const stop = runner.subscribe(() => {});
    stop();
    assert.equal(runner.getState().status, 'done'); // the page is still open
    runner.reset();
    assert.equal(runner.getState().status, 'idle');
    assert.equal(runner.input(), null);
  });
});
