/** A lecture given as "the lecturer's questions" must become study material by itself. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { looksLikeQuestionList } from '../../src/services/examQuestions/parse.js';

const read = (name) => fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

describe('question list or lecture', () => {
  for (const name of ['heading-tasks.txt', 'plain-lines.txt', 'topic-groups.txt']) {
    it(`${name} is a list`, () => assert.equal(looksLikeQuestionList(read(`exam-questions/${name}`)), true));
  }
  for (const name of [
    'local/design-thinking-slides.txt',
    'local/motivation-theories-pdf.txt',
    'local/organisational-change-essay.txt',
    'local/rbv-lecture.txt',
    'organizational-behaviour.txt',
    'strategy-notes.md',
  ]) {
    it(`${name} is a lecture`, () => assert.equal(looksLikeQuestionList(read(name)), false));
  }

  it('long lists stay lists: numbered topics, questions without numbers, questions with tasks', () => {
    const many = (line) => Array.from({ length: 60 }, (_, i) => line(i + 1)).join('\n');
    assert.equal(looksLikeQuestionList(many((i) => `${i}. Challenges of planning in department number ${i}`)), true);
    assert.equal(looksLikeQuestionList(many((i) => `What are the main causes of delay in project number ${i}?`)), true);
    assert.equal(looksLikeQuestionList(many((i) => `${i}. Concept ${i}:\nDefine the concept number ${i}.\nGive two examples of the concept ${i}.`)), true);
  });

  it('a lecture with a few numbered lines and one question is still a lecture', () => {
    const page = 'Planning sets the goals of an organisation and the steps that lead to them. Managers compare several ways before they choose one.\n'.repeat(12);
    const text = [1, 2, 3, 4, 5].map((i) => `${i}. Stage of planning\n${page}`).join('\n');
    assert.equal(looksLikeQuestionList(`${text}\nWhat comes next?\n${page}`), false);
  });

  it('nothing to ask is no list', () => assert.equal(looksLikeQuestionList(''), false));
});
