import './helpers/setLocalEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeOpenAnswerLocal } from '../../src/services/local/grading.js';
import { gradeOpenAnswer } from '../../src/services/generation/grading.js';
import { __setProviderForTests } from '../../src/services/ai/index.js';

const hygiene = {
  prompt: 'Define “Hygiene factors” and explain why this concept is important.',
  modelAnswer:
    'Hygiene factors are aspects of the work environment, such as salary, company policy, supervision, working conditions and relationships with colleagues, that prevent dissatisfaction but do not create motivation. When hygiene factors are poor, employees are dissatisfied; when they are good, employees are simply not dissatisfied.',
};
const dynamic = {
  prompt: 'Explain the main ideas of “Dynamic Capabilities”.',
  modelAnswer:
    "Dynamic capabilities are the firm's ability to integrate, build and reconfigure internal and external competences to address rapidly changing environments. Teece later divided dynamic capabilities into three groups of activities. Sensing is the ability to identify and assess opportunities and threats outside the firm. Seizing is the ability to mobilise resources to address an opportunity and capture value from it. Transforming is the ability to renew the firm by reconfiguring its resources and organisational structure as the environment changes.",
};
const grade = (question, answer, language = 'en') => gradeOpenAnswerLocal({ question, answer, language });

test('a good paraphrased answer scores 7-10', () => {
  const a = grade(hygiene, 'Hygiene factors are things in the work environment like pay, company policy, supervision and working conditions. If they are bad, employees become dissatisfied, but improving them does not create motivation; it only removes dissatisfaction.');
  assert.ok(a.score >= 7 && a.score <= 10, String(a.score));
  const b = grade(dynamic, 'Dynamic capabilities mean that a company can build, integrate and reconfigure its competences when the environment changes quickly. Teece split them into sensing (identifying opportunities and threats), seizing (mobilising resources to capture value from an opportunity) and transforming (renewing the firm and reconfiguring its structure and resources).');
  assert.ok(b.score >= 7, String(b.score));
});

test('a partial answer is in the middle, a vague answer scores at most 4', () => {
  const partial = grade(dynamic, 'Dynamic capabilities are about how firms change their resources when markets change fast. Sensing means finding opportunities.');
  assert.ok(partial.score >= 3 && partial.score <= 6, String(partial.score));
  assert.ok(grade(hygiene, 'Hygiene factors are important for employees and managers should care about them.').score <= 4);
  assert.ok(grade(dynamic, 'It is about firms and how they work in markets. Firms need to be good.').score <= 4);
});

test('copying the question, padding and empty answers', () => {
  assert.ok(grade(hygiene, 'Define Hygiene factors and explain why this concept is important.').score <= 2);
  assert.ok(grade(dynamic, 'The main ideas of dynamic capabilities.').score <= 2);
  const padded = grade(hygiene, 'Hygiene factors are salary. Hygiene factors are salary. Hygiene factors are salary. Hygiene factors are salary.');
  assert.ok(padded.score <= 3);
  assert.match(padded.feedback, /Repeating/);
  const empty = grade(hygiene, '   ');
  assert.equal(empty.score, 0);
});

test('feedback lists covered and missing concepts and explains automatic grading', () => {
  const r = grade(hygiene, 'Hygiene factors like salary and working conditions prevent dissatisfaction.');
  assert.match(r.feedback, /You covered: .*salary/);
  assert.match(r.feedback, /Missing or unclear: /);
  assert.match(r.feedback, /To get 10\/10/);
  assert.match(r.feedback, /calculated automatically/);
  const az = grade(hygiene, 'Hygiene factors like salary and working conditions prevent dissatisfaction.', 'az');
  assert.match(az.feedback, /avtomatik hesablanıb/);
  assert.match(az.feedback, /salary/, 'concepts stay in the language of the materials');
});

test('an answer in another language is graded leniently on key terms and says so', () => {
  const r = grade(hygiene, 'Hygiene factors (gigiyena amilləri) iş mühitinin aspektləridir: maaş, şirkət siyasəti, nəzarət və iş şəraiti. Onlar narazılığın qarşısını alır, amma motivasiya yaratmır.');
  assert.ok(r.details.otherLanguage);
  assert.ok(r.score >= 3 && r.score <= 8, String(r.score));
  assert.match(r.feedback, /different language/);
});

test('gradeOpenAnswer uses the local grader without any AI call', async () => {
  let calls = 0;
  __setProviderForTests({ name: 'spy', complete: async () => { calls += 1; throw new Error('must not be called'); } });
  try {
    const res = await gradeOpenAnswer({ question: hygiene, answer: 'Hygiene factors prevent dissatisfaction, for example salary and supervision.', language: 'en' });
    assert.ok(Number.isInteger(res.score) && res.score >= 0 && res.score <= 10);
    assert.deepEqual(Object.keys(res).sort(), ['feedback', 'modelAnswer', 'score']);
    const empty = await gradeOpenAnswer({ question: hygiene, answer: '', language: 'zh' });
    assert.equal(empty.score, 0);
    assert.match(empty.feedback, /没有作答/);
    assert.equal(calls, 0);
  } finally {
    __setProviderForTests(null);
  }
});
