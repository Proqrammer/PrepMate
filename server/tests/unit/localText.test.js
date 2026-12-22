import './helpers/setLocalEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectLanguage, isCompleteSentence, isCleanBullet, splitSentences, tokenize } from '../../src/services/local/text.js';
import { stem } from '../../src/services/local/stemmer.js';

test('sentence splitting handles abbreviations, initials, decimals and quotes', () => {
  const text =
    'Barney (1991) argued that resources matter, e.g. brands and patents. J. Barney and R. M. Grant are key authors. ' +
    'Growth was 3.5 per cent. Smith et al. (2001) disagree, i.e. they doubt it. Dr. Smith said "it works." Then a new one starts! ' +
    'Is it true? The price is approx. ten euros. Apple Inc. Its products sell well.';
  assert.deepEqual(splitSentences(text), [
    'Barney (1991) argued that resources matter, e.g. brands and patents.',
    'J. Barney and R. M. Grant are key authors.',
    'Growth was 3.5 per cent.',
    'Smith et al. (2001) disagree, i.e. they doubt it.',
    'Dr. Smith said "it works."',
    'Then a new one starts!',
    'Is it true?',
    'The price is approx. ten euros.',
    'Apple Inc.',
    'Its products sell well.',
  ]);
  assert.deepEqual(splitSentences('学习很重要。考试在明天！'), ['学习很重要。', '考试在明天！']);
  assert.deepEqual(splitSentences(''), []);
});

test('complete sentences: capitalised, terminal punctuation, 6–60 words, no dangling endings', () => {
  assert.equal(isCompleteSentence('Hygiene factors prevent dissatisfaction but do not create motivation.'), true);
  assert.equal(isCompleteSentence('hygiene factors prevent dissatisfaction but do not create motivation.'), false);
  assert.equal(isCompleteSentence('Hygiene factors prevent dissatisfaction but do not create motivation'), false);
  assert.equal(isCompleteSentence('Too short here.'), false);
  assert.equal(isCompleteSentence('Motivators include factors related to the job such as.'), false);
  assert.equal(isCompleteSentence('Barney distinguishes four types of resources (see table.'), false);
  assert.equal(isCleanBullet('Threat of new entrants'), true);
  assert.equal(isCleanBullet('Customer segments, value propositions,'), false);
});

test('tokenisation is Unicode-aware and splits hyphenated words', () => {
  assert.deepEqual(tokenize('Resource-Based View: Išteklių teorija, Ресурсный подход'), ['resource', 'based', 'view', 'išteklių', 'teorija', 'ресурсный', 'подход']);
});

test('language detection by stopwords and scripts', () => {
  const cases = {
    en: 'The resource-based view explains how firms gain an advantage from the resources that they control and why this matters.',
    lt: 'Išteklių teorija aiškina, kaip įmonės gali įgyti konkurencinį pranašumą ir kodėl tai yra svarbu vadovams.',
    az: 'Resurslara əsaslanan yanaşma firmaların rəqabət üstünlüyünü necə əldə etdiyini izah edir və bu çox vacibdir.',
    tr: 'Kaynak temelli yaklaşım, firmaların rekabet avantajını nasıl elde ettiğini ve bunun neden önemli olduğunu açıklar.',
    ru: 'Ресурсный подход объясняет, как фирмы получают конкурентное преимущество и почему это важно для менеджеров.',
    de: 'Der ressourcenbasierte Ansatz erklärt, wie Unternehmen einen Wettbewerbsvorteil erzielen und warum das wichtig ist.',
    fr: 'La théorie des ressources explique comment les entreprises obtiennent un avantage et pourquoi cela est important.',
    es: 'La teoría de los recursos explica cómo las empresas obtienen una ventaja y por qué esto es importante para ellas.',
    zh: '资源基础观解释了企业如何从其控制的资源中获得竞争优势。',
    ar: 'تشرح نظرية الموارد كيف تحقق الشركات ميزة تنافسية من مواردها.',
  };
  for (const [lang, text] of Object.entries(cases)) assert.equal(detectLanguage(text).lang, lang, lang);
  assert.equal(detectLanguage('12345 ---').lang, null);
});

test('English stemming folds British and American spellings and inflections', () => {
  assert.equal(stem('organisation'), stem('organization'));
  assert.equal(stem('motivators'), stem('motivation'));
  assert.equal(stem('capabilities'), stem('capability'));
  assert.equal(stem('analysing'), stem('analyzing'));
  assert.equal(stem('salaries'), stem('salary'));
});
