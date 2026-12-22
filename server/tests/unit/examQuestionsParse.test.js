import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fullQuestionText, isInstruction, parseExamQuestions } from '../../src/services/examQuestions/parse.js';

const DIR = fileURLToPath(new URL('../fixtures/exam-questions/', import.meta.url));
const read = (name) => fs.readFileSync(path.join(DIR, name), 'utf8');

describe('exam question parser', () => {
  it('keeps heading-style items together with their tasks (DOCX with lost numbering)', () => {
    const { questions, mode } = parseExamQuestions(read('heading-tasks.txt'));
    assert.equal(mode, 'numbered');
    assert.deepEqual(
      questions.map((q) => q.text),
      ['Motivation theories', 'Two-factor theory', 'Expectancy theory', 'Equity in the workplace.'],
    );
    assert.equal(questions[0].parts.length, 2);
    // Markdown emphasis and the stray "-" after the full stop are removed.
    assert.equal(questions[0].parts[1], "Discuss how Maslow's hierarchy of needs explains employee behaviour.");
    // "(10 points)" is not part of the question; the title, "Exam questions" and "Good luck!" are skipped.
    assert.equal(questions[2].text, 'Expectancy theory');
    assert.ok(questions.every((q) => !/good luck|exam questions/i.test(fullQuestionText(q))));
  });

  it('joins questions wrapped over several PDF lines and keeps TOPIC groups', () => {
    const { questions } = parseExamQuestions(read('topic-groups.txt'));
    assert.equal(questions.length, 6);
    assert.equal(questions[0].text, "What are the five levels of Maslow's hierarchy of needs, and why must lower needs be satisfied first?");
    assert.equal(questions[0].group, 'Topic 1. Content Theories of Motivation');
    assert.equal(questions[3].group, 'Topic 2. Process Theories of Motivation');
    assert.match(questions[3].text, /effort-performance-reward relationship\?$/);
    // "decision-" + "making" keeps the hyphen (both are words); "Page 2" is page furniture.
    assert.match(questions[4].text, /decision-making tension\?$/);
    assert.equal(questions[5].text, 'What is the difference between transactional and servant leadership?');
    assert.ok(questions.every((q) => q.parts.length === 0));
  });

  it('reads plain lists without numbers and skips instructions', () => {
    const { questions, mode } = parseExamQuestions(read('plain-lines.txt'));
    assert.equal(mode, 'lines');
    assert.equal(questions.length, 4);
    assert.equal(questions[3].text, 'Give an example of a rare and inimitable resource.');
  });

  it('supports Q-prefixes, bulleted sub-questions and lettered parts', () => {
    const text = [
      'Q1. Explain the concept of strategic fit.',
      '  a) Give two examples.',
      '  b) Discuss its limitations.',
      'Q2: What is a value chain?',
      'Question 3 - Compare cost leadership and differentiation.',
    ].join('\n');
    const { questions } = parseExamQuestions(text);
    assert.equal(questions.length, 3);
    assert.deepEqual(questions[0].parts, ['Give two examples.', 'Discuss its limitations.']);
    assert.equal(questions[1].text, 'What is a value chain?');
    assert.equal(questions[2].text, 'Compare cost leadership and differentiation.');
  });

  it('groups a heading with its imperative tasks in unnumbered lists, but not with long question lists', () => {
    const tasks = parseExamQuestions('Change management\n\nDefine change management.\n\nDescribe sources of resistance to change.').questions;
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].text, 'Change management');
    assert.equal(tasks[0].parts.length, 2);

    const list = parseExamQuestions(
      [
        'Leadership theories',
        'What is the main idea of the trait theory of leadership?',
        'How does situational leadership differ from contingency theory?',
        'Why is transformational leadership linked to organisational change?',
        'What are the main characteristics of servant leadership today?',
      ].join('\n\n'),
    ).questions;
    assert.equal(list.length, 4);
    assert.ok(list.every((q) => q.group === 'Leadership theories'));
  });

  it('removes duplicates and returns nothing for text without questions', () => {
    assert.equal(parseExamQuestions('1. What is HRM?\n2. What is HRM?').questions.length, 1);
    assert.equal(parseExamQuestions('').questions.length, 0);
    assert.equal(parseExamQuestions('Exam questions\nGood luck!').questions.length, 0);
    assert.ok(isInstruction('Answer all questions.'));
    assert.ok(isInstruction('Time allowed: 90 minutes'));
    assert.ok(!isInstruction('Explain the time value of money.'));
  });
});
