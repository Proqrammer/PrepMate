import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MESSAGES, t } from '../../src/services/local/i18n.js';
import { gradeOpenAnswerLocal } from '../../src/services/local/index.js';
import { gradeText } from '../../src/services/localAi/gradeTexts.js';
import { feedbackLanguage, translateFixed } from '../../src/services/local/translateFixed.js';

const UI = ['en', 'az', 'tr', 'lt'];
const VARS = { term: 'Abduction', heading: 'Stages (all of them)', list: 'Empathy; Define; Test', sentence: 'We learn “by doing” (often).', answer: 'best guess' };
const EXPLANATIONS = ['eTerm', 'eList', 'eSentence', 'eCloze', 'eTrue', 'eOpen'];

test('every explanation is found again in every language, with and without its place', () => {
  for (const from of UI) {
    for (const to of UI) {
      for (const key of EXPLANATIONS) {
        for (const place of [null, 'slide', 'page']) {
          const say = (lang) => t(lang, key, { ...VARS, src: place ? ` (METHOD_1 (new).pptx, ${t(lang, place)} 7)` : '' });
          assert.equal(translateFixed('explanation', say(from), to), say(to), `${key} ${from} → ${to} ${place}`);
        }
      }
    }
  }
});

test('feedback is translated line by line, also the advice inside a line', () => {
  const grade = (language) =>
    gradeOpenAnswerLocal({
      question: { prompt: 'Define “osmosis” and explain why this concept is important.', modelAnswer: 'Osmosis is the movement of water through a membrane from a dilute to a concentrated solution. It keeps cells firm.' },
      answer: 'Water moves through a membrane.',
      language,
    }).feedback;
  for (const from of UI) assert.equal(translateFixed('feedback', grade(from), 'en'), grade('en'), from);
  assert.equal(translateFixed('feedback', t('az', 'mcqWrong', { answer: t('az', 'mcqOption', { n: 2 }) }), 'en'), 'Not quite. The correct answer is: option 2.');
});

test('the lines of the local AI are translated, its own words are not', () => {
  const feedback = (language) => ['Good, but one idea is missing.', gradeText(language, 'mixedUp', { names: '“A”, “B”' }), gradeText(language, 'gradedBy', { model: 'gemma3:4b' })].join('\n');
  for (const from of UI) for (const to of UI) assert.equal(translateFixed('feedback', feedback(from), to), feedback(to), `${from} → ${to}`);
});

test('a flashcard keeps its answer, notes keep everything but their own heading', () => {
  const back = (lang) => `B) A logical way of thinking\n\n${t(lang, 'eTerm', { term: 'Abduction', src: ` (a.pptx, ${t(lang, 'slide')} 7)` })}`;
  assert.equal(translateFixed('back', back('az'), 'en'), back('en'));
  assert.equal(translateFixed('explanation', '## Ümumi baxış\n\nMətn.\n\n## Slayd', 'en'), '## Overview\n\nMətn.\n\n## Slayd');
  assert.equal(translateFixed('missingInfo', MESSAGES.az.missingInfo, 'en'), MESSAGES.en.missingInfo);
});

test('other texts, other fields and an unknown language stay as they are', () => {
  for (const text of ['Materiallarınızda başqa bir fikir var.', 'Because it is so.\n\nReally.', '']) {
    for (const field of ['explanation', 'back', 'feedback', 'missingInfo']) assert.equal(translateFixed(field, text, 'en'), text);
  }
  assert.equal(translateFixed('prompt', MESSAGES.az.noAnswer, 'en'), MESSAGES.az.noAnswer);
  assert.equal(translateFixed('feedback', MESSAGES.az.noAnswer, undefined), MESSAGES.az.noAnswer);
  assert.equal(translateFixed('explanation', null, 'en'), null);
});

test('a language that the interface does not have stays: it was chosen for the subject', () => {
  assert.equal(translateFixed('feedback', MESSAGES.de.noAnswer, 'en'), MESSAGES.de.noAnswer);
  assert.equal(feedbackLanguage('en', 'de'), 'de');
  assert.equal(feedbackLanguage('en', 'az'), 'en');
  assert.equal(feedbackLanguage(undefined, 'az'), 'az');
  assert.equal(feedbackLanguage(undefined, undefined), 'en');
});
