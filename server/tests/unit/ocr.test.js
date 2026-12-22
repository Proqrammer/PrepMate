import './helpers/setLocalEnv.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPdf } from '../helpers/documents.js';

const { extractText, looksScanned, recognizeScannedPdf } = await import('../../src/services/parsers/index.js');
const { chooseLanguages, prepareLanguageDir } = await import('../../src/services/parsers/ocr.js');

// An image-only PDF (2 scanned-looking pages, no text layer) made by fixtures/ocr/make_scanned.py.
const SCANNED = fileURLToPath(new URL('../fixtures/ocr/scanned-motivation.pdf', import.meta.url));

let dir;
const rejectsWithCode = (promise, statusCode, code) =>
  assert.rejects(promise, (err) => {
    assert.equal(err.statusCode, statusCode, err.message);
    assert.equal(err.code, code);
    return true;
  });

describe('OCR for scanned PDFs (tesseract.js, offline)', () => {
  before(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'prepmate-ocr-'));
  });
  after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('detects a thin text layer and keeps the old EMPTY_TEXT behaviour without allowOcr', async () => {
    assert.equal(looksScanned('', 3), true);
    assert.equal(looksScanned('12\n13\n14', 3), true, 'page numbers alone are not content');
    assert.equal(looksScanned('A real paragraph of lecture text that is long enough to count.', 1), false);
    await rejectsWithCode(extractText(SCANNED, 'scan.pdf'), 422, 'EMPTY_TEXT');
    const result = await extractText(SCANNED, 'scan.pdf', { allowOcr: true });
    assert.equal(result.needsOcr, true);
    assert.equal(result.pageCount, 2);
  });

  it('chooses languages from the first recognised page', () => {
    assert.deepEqual(chooseLanguages('Motivation is the process that initiates and maintains behaviour.'), ['eng']);
    assert.deepEqual(chooseLanguages('Motyvacija yra procesas, kuris skatina darbuotojų elgesį ir palaiko tikslus.'), ['lit', 'eng']);
    assert.deepEqual(chooseLanguages('Мотивация — это процесс, который побуждает поведение сотрудников.'), ['rus', 'eng']);
    assert.deepEqual(chooseLanguages('ab'), ['eng', 'lit', 'rus']);
  });

  it('copies the bundled language data into one local folder (no download)', async () => {
    const langDir = await prepareLanguageDir(['eng'], path.join(dir, 'tessdata'));
    const stat = await fs.stat(path.join(langDir, 'eng.traineddata.gz'));
    assert.ok(stat.size > 1_000_000);
  });

  it('recognises the text of a scanned PDF with progress reports', async () => {
    const progress = [];
    const result = await recognizeScannedPdf(SCANNED, { onProgress: (p) => progress.push(p) });
    assert.equal(result.pageCount, 2);
    assert.equal(result.ocrPages, 2);
    assert.deepEqual(result.languages, ['eng']);
    assert.ok(result.confidence >= 70, `confidence ${result.confidence}`);
    for (const phrase of ['Motivation Theories', 'hierarchy of needs', 'two-factor theory', 'Expectancy Theory', 'instrumentality']) {
      assert.ok(result.text.toLowerCase().includes(phrase.toLowerCase()), `missing "${phrase}" in:\n${result.text}`);
    }
    assert.deepEqual(progress.at(-1), { done: 2, total: 2, page: 2 });
  });

  it('respects the page cap', async () => {
    const result = await recognizeScannedPdf(SCANNED, { maxPages: 1 });
    assert.equal(result.ocrPages, 1);
    assert.equal(result.skippedPages, 1);
    assert.ok(!result.text.includes('Expectancy'));
  });

  it('fails with friendly errors: nothing recognised, time limit, damaged file', async () => {
    const blank = path.join(dir, 'blank.pdf');
    await fs.writeFile(blank, buildPdf([[]]));
    await rejectsWithCode(recognizeScannedPdf(blank), 422, 'EMPTY_TEXT');
    await rejectsWithCode(recognizeScannedPdf(SCANNED, { timeoutMs: 50 }), 422, 'FILE_TOO_COMPLEX');
    const broken = path.join(dir, 'broken.pdf');
    await fs.writeFile(broken, 'not a pdf at all');
    await rejectsWithCode(recognizeScannedPdf(broken), 422, 'PARSE_FAILED');
  });
});
