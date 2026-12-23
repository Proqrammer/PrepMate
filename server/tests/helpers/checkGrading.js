/**
 * How good is the grading? Grades the labelled answers of tests/fixtures/grading with the words alone and with the
 * local model (Ollama must run). Not a test: run it after changing the grading prompt or the model.
 *   npm run grading:check                    all answers, about three minutes
 *   npm run grading:check -- swapped vague   only these kinds
 */
process.env.NODE_ENV ??= 'test';
process.env.AI_PROVIDER = 'local';
process.env.AI_MODE = 'hybrid';

const { cases: all, RANGES } = await import('../fixtures/grading/answers.js');
const kinds = process.argv.slice(2);
const cases = kinds.length ? all.filter((c) => kinds.includes(c.kind)) : all;
const { gradeOpenAnswerLocal } = await import('../../src/services/local/index.js');
const { gradeWithLocalAi } = await import('../../src/services/localAi/tasks.js');
const { env } = await import('../../src/config/env.js');

const report = async (name, grade) => {
  const scores = [];
  const started = Date.now();
  for (const c of cases) scores.push({ ...c, score: (await grade({ question: c.question, answer: c.answer, language: 'en' }))?.score ?? null });
  console.log(`\n${name}: ${Math.round((Date.now() - started) / cases.length)} ms per answer`);
  for (const [kind, [low, high]] of Object.entries(RANGES)) {
    const own = scores.filter((s) => s.kind === kind);
    if (!own.length) continue;
    const right = own.filter((s) => s.score !== null && s.score >= low && s.score <= high).length;
    console.log(`  ${kind.padEnd(8)} ${low}-${high}: ${right}/${own.length}   ${own.map((s) => s.score ?? '-').join(' ')}`);
  }
};

await report('Words', gradeOpenAnswerLocal);
await report(`Local model (${env.OLLAMA_MODEL_FAST})`, gradeWithLocalAi);
process.exit(0);
