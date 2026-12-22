import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { detectLanguage, getLanguage, getT, loadLanguage, loadLegal, subscribe, t } from './core.js';
import { formatDecimal, formatList, formatPercent, formatRelative } from './format.js';
import { parseRich } from './rich.js';

describe('t()', () => {
  beforeEach(() => loadLanguage('en'));

  it('fills placeholders, formats numbers, keeps strings and unknown placeholders', async () => {
    assert.equal(t('auth.login.welcomeToast', { name: '<b>Ali</b>' }), 'Welcome back, <b>Ali</b>!');
    assert.equal(t('common.pageOf', { page: 1200, pages: '1200' }), 'Page 1,200 of 1200');
    assert.equal(t('auth.login.welcomeToast', {}), 'Welcome back, {name}!');
    assert.equal(t('no.such.key'), 'no.such.key');
  });

  it('chooses plural forms with the rules of the language', async () => {
    assert.deepEqual([0, 1, 2, 21].map((count) => t('units.questions', { count })), ['0 questions', '1 question', '2 questions', '21 questions']);
    await loadLanguage('lt');
    assert.deepEqual(
      [0, 1, 2, 9, 10, 11, 19, 21, 22, 30, 1.5].map((count) => t('units.questions', { count })),
      ['0 klausimų', '1 klausimas', '2 klausimai', '9 klausimai', '10 klausimų', '11 klausimų', '19 klausimų', '21 klausimas', '22 klausimai', '30 klausimų', '1,5 klausimo'],
    );
    await loadLanguage('az');
    assert.deepEqual([1, 5].map((count) => t('units.questions', { count })), ['1 sual', '5 sual']);
    await loadLanguage('tr');
    assert.deepEqual([1, 5].map((count) => t('units.questions', { count })), ['1 soru', '5 soru']);
  });

  it('tells subscribers about a switch and gives hooks a new function', async () => {
    let calls = 0;
    const before = getT();
    const stop = subscribe(() => (calls += 1));
    await loadLanguage('tr');
    stop();
    assert.equal(calls, 1);
    assert.notEqual(getT(), before);
    assert.equal(getLanguage(), 'tr');
    await loadLanguage('xx');
    assert.equal(getLanguage(), 'en', 'unknown languages mean English');
  });

  it('the last of two quick switches wins', async () => {
    await Promise.all([loadLanguage('az'), loadLanguage('lt')]);
    assert.equal(getLanguage(), 'lt');
  });

  it('loads the legal texts separately and follows a language switch', async () => {
    assert.equal(t('legal.page.contents'), 'legal.page.contents');
    await loadLegal();
    assert.equal(t('legal.page.contents'), 'Contents');
    await loadLanguage('lt');
    assert.equal(t('legal.page.contents'), 'Turinys');
  });

  it('formats numbers, percentages and lists for the language', async () => {
    assert.equal(formatDecimal(7.5), '7.5');
    assert.equal(formatList(['a', 'b', 'c']), 'a, b and c');
    await loadLanguage('lt');
    assert.equal(formatDecimal(7.5), '7,5');
    assert.equal(formatList(['a', 'b'], 'disjunction'), 'a ar b');
    await loadLanguage('tr');
    assert.equal(formatPercent(0.42), '%42');
    assert.equal(formatRelative(1, 'day'), 'yarın');
    await loadLanguage('az');
    assert.equal(formatPercent(0.42), '42%');
  });
});

describe('detectLanguage()', () => {
  it('uses the first supported browser language', () => {
    assert.equal(detectLanguage(['ru-RU', 'tr-CY', 'en']), 'tr');
    assert.equal(detectLanguage(['lt']), 'lt');
    assert.equal(detectLanguage(['az-Latn-AZ']), 'az');
    assert.equal(detectLanguage(['fr-FR']), 'en');
    assert.equal(detectLanguage([]), 'en');
  });
});

describe('parseRich()', () => {
  it('splits text, placeholders and nested tags', () => {
    assert.deepEqual(parseRich('Hi <b>{name} <i>x</i></b>!'), ['Hi ', { tag: 'b', children: [{ value: 'name' }, ' ', { tag: 'i', children: ['x'] }] }, '!']);
  });
  it('treats real HTML as text and rejects unbalanced tags', () => {
    assert.deepEqual(parseRich('a < b <img src=x>'), ['a < b <img src=x>']);
    assert.throws(() => parseRich('<b>open'), /Unclosed/);
    assert.throws(() => parseRich('close</b>'), /Unexpected/);
  });
});
