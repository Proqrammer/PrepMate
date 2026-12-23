import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';
import en from './locales/en/index.js';
import { loadLanguage } from './core.js';
import { SERVER_RULES } from './serverRules.js';
import { compileRule, serverText } from './serverText.js';
import { buildStudyPlan } from '../../../server/src/services/generation/studyPlan.js';
import { buildRecommendations } from '../../../server/src/services/progress/readiness.js';
import { getErrorMessage, getFieldErrors } from '../utils/errors.js';

const SERVER = new URL('../../../server/src/', import.meta.url);
const serverSources = readdirSync(SERVER, { recursive: true }).filter((file) => file.endsWith('.js')).map((file) => readFileSync(new URL(file, SERVER), 'utf8'));
const apiError = (status, code, message, details) => ({ response: { status, data: { error: { code, message, details } } } });

describe('server texts', () => {
  it('every rule matches its own English message', () => {
    const lookup = (key) => key.split('.').reduce((node, part) => node[part], en);
    for (const [key, rule] of SERVER_RULES) {
      const message = lookup(key);
      const pattern = compileRule(rule);
      for (const text of typeof message === 'string' ? [message] : [message.one, message.other]) {
        assert.match(text.replace('{language}', 'Turkish').replace(/\{\w+\}/g, '5'), pattern, key);
      }
    }
  });

  it('every API error code has a message', () => {
    const codes = new Set();
    for (const source of serverSources) {
      for (const [, code] of source.matchAll(/(?:ApiError\w*(?:\.conflict)?\([^;]*?|\d{3}: |, )'([A-Z][A-Z]+(?:_[A-Z]+)+)'/gs)) codes.add(code);
    }
    // Not API error codes: library, network and multer error names, and a code that never reaches a client.
    const ignored = /^(ERR_|UND_ERR_|LIMIT_|EAI_)/;
    assert.ok(codes.size > 40, `found ${codes.size} codes`);
    assert.deepEqual([...codes].filter((code) => !ignored.test(code) && !en.errors.codes[code]), []);
  });

  it('is unchanged in English', async () => {
    await loadLanguage('en');
    assert.equal(serverText('Reading your materials (3/7)'), 'Reading your materials (3/7)');
  });
});

describe('percentages in server texts', () => {
  it('are written the way of the language', async () => {
    const text = '22% mastery from 2 answers. Re-read the notes, then answer its questions.';
    await loadLanguage('tr');
    assert.match(serverText(text), /%22/);
    await loadLanguage('en');
    assert.equal(serverText(text), text);
  });
});

describe('server texts in other languages', () => {
  before(() => loadLanguage('tr'));

  it('translates steps, tasks and recommendations with their values', () => {
    assert.equal(serverText('Reading your materials (3/7)'), 'Materyalleriniz okunuyor (3/7)');
    assert.equal(serverText('Read notes: Porter & Value chain'), 'Notları okuyun: Porter & Value chain');
    assert.equal(serverText('Review: A, B +3 more'), 'Tekrar: A, B ve 3 tane daha');
    assert.equal(serverText('Practise “Five Forces” (weak)'), '“Five Forces” konusunu çalışın (zayıf)');
    assert.equal(serverText('You have not answered any questions on “A”, “B” and 2 more yet.'), 'Henüz hiçbir soru cevaplamadınız: “A”, “B” ve 2 tane daha.');
    assert.equal(serverText('2 tasks from earlier days are not ticked yet.'), 'Önceki günlerden 2 görev henüz işaretlenmedi.');
  });

  it('knows every text the plan and the recommendations can contain (real server code)', () => {
    const topics = Array.from({ length: 14 }, (_, i) => ({ id: `t${i}`, title: `Zzz${i}`, order: i, explanation: 'x'.repeat(900), questionCount: i % 3 ? 5 : 0 }));
    const texts = new Set();
    for (const [count, days] of [[0, 5], [1, 1], [14, 1], [14, 5], [14, 12], [6, 21], [14, 60], [3, null]]) {
      const today = new Date('2026-12-22T08:00:00Z');
      const plan = buildStudyPlan({ topics: topics.slice(0, count), today, examDate: days ? new Date(today.getTime() + days * 86_400_000) : null });
      for (const day of plan.days) [day.title, ...day.tasks].forEach((text) => texts.add(text));
      plan.tips.forEach((text) => texts.add(text));
    }
    const level = (name, i) => ({ topicId: `t${i}`, title: `Zzz${i}`, level: name, mastery: 0.3, answered: i });
    const cases = [
      { masteryTopics: [] },
      { masteryTopics: [level('weak', 1), level('weak', 2), level('not_started', 0)], planStats: { overdue: 1 } },
      { masteryTopics: [level('not_started', 3), level('not_started', 4), level('not_started', 5), level('strong', 6)], hasExamDate: true, daysToExam: 5, planStats: { overdue: 4 } },
      { masteryTopics: [level('developing', 1), level('strong', 2)], hasExamDate: true, daysToExam: 90 },
      { masteryTopics: [level('strong', 2)], questionCount: 0, hasExamDate: true },
      { masteryTopics: [level('not_started', 0), level('strong', 2)], hasExamDate: true, daysToExam: 90 },
    ];
    for (const options of cases) {
      const base = { questionCount: 10, hasExamDate: false, daysToExam: null, completedMocks: [], planStats: null };
      for (const rec of buildRecommendations({ ...base, ...options })) texts.add(rec.title).add(rec.detail);
    }
    assert.ok(texts.size > 60);
    assert.deepEqual([...texts].filter((text) => serverText(text) === text), []);
  });

  it('translates several sentences and leaves unknown text alone', () => {
    assert.equal(
      serverText('Done, with notes: Your materials are very long; only the first part of them was analysed. Some parts of your materials could not be analysed.'),
      'Tamamlandı, notlar: Materyalleriniz çok uzun; yalnızca ilk kısmı analiz edildi. Materyallerinizin bazı bölümleri analiz edilemedi.',
    );
    assert.equal(serverText('3 topics translated into Turkish, 1 glossary translated.'), 'Çevrilen konu: 3 (Türkçe), çevrilen sözlük: 1.');
    assert.equal(serverText('A topic title'), 'A topic title');
    assert.equal(serverText(null), null);
  });
});

describe('API errors', () => {
  it('English: the server text; other languages: known text, then the code, then the status', async () => {
    const limit = apiError(429, 'RATE_LIMITED', 'Too many confirmation emails. Please try again in 7 minutes.');
    await loadLanguage('en');
    assert.equal(getErrorMessage(limit), 'Too many confirmation emails. Please try again in 7 minutes.');
    assert.equal(getErrorMessage(null), 'Something went wrong. Please try again.');
    await loadLanguage('lt');
    assert.equal(getErrorMessage(limit), 'Per daug užklausų. Bandykite dar kartą po 7 min.');
    assert.equal(getErrorMessage(apiError(422, 'NOTES_TOO_COMPLEX', 'x')), 'Jūsų konspektai per dideli šiam puslapiui sudaryti. Sutrumpinkite labai ilgas temas ir bandykite dar kartą.');
    assert.equal(getErrorMessage(apiError(429, 'OCR_QUEUE_FULL', 'You already have 10 scanned files waiting for text recognition (OCR). Upload this one again when they are done.')).includes('10'), true);
    assert.equal(getErrorMessage(apiError(409, 'EMAIL_TAKEN', 'x')), 'Paskyra su šiuo el. pašto adresu jau yra.');
    assert.equal(getErrorMessage(apiError(404, 'NOT_FOUND', 'Subject not found')), 'Nerasta. Galbūt jau ištrinta.');
    assert.equal(getErrorMessage(apiError(500, 'WHAT', 'x')), 'Serveryje įvyko klaida. Bandykite dar kartą po akimirkos.');
    assert.equal(getErrorMessage(apiError(400, 'NEW_CODE', 'Only in English')), 'Only in English', 'last resort');
    assert.equal(getErrorMessage({ request: {} }), 'Nepavyko pasiekti serverio. Patikrinkite interneto ryšį ir bandykite dar kartą.');
  });

  it('maps validation issues to fields in the UI language', async () => {
    await loadLanguage('az');
    const errors = getFieldErrors(
      apiError(400, 'VALIDATION_ERROR', 'x', [
        { location: 'body', path: 'password', message: 'Password must be at least 8 characters', code: 'too_small' },
        { location: 'body', path: 'name', message: 'Too big: expected string to have <=80 characters', code: 'too_big' },
        { location: 'body', path: 'email', message: 'Invalid email address', code: 'invalid_format' },
        { location: 'query', path: 'page', message: 'x' },
      ]),
    );
    assert.deepEqual(errors, { password: 'Parol ən azı 8 simvoldan ibarət olmalıdır', name: 'Ən çoxu 80 simvol yazın.', email: 'Düzgün e-poçt ünvanı daxil edin.' });
  });
});
