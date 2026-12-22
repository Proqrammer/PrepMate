import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hardCodedText, sourceFiles } from './testing/scan.js';

/**
 * Text that is the same in every language: names, code, file formats. Everything else a person can see
 * or hear must come from src/i18n/locales (use `t()` or <Trans>).
 */
const ALLOWED = [
  /^PrepMate\b[ ·—]*$/,
  /^(PDF|DOCX|CSV|OCR|SMTP|Node\.js|Ollama|Markdown)$/,
  /^Supply chain management…$/, // the sample sentence the local AI translates
  /^@page \{/, // print stylesheet
  /^; font: 9pt/, // rest of the print stylesheet
];

describe('hard-coded text in client/src', () => {
  it('finds none outside the allowlist', () => {
    const found = sourceFiles().flatMap((file) =>
      hardCodedText(file)
        .filter(({ text }) => !ALLOWED.some((pattern) => pattern.test(text)))
        .map(({ line, text }) => `${file}:${line} ${text}`),
    );
    assert.deepEqual(found, []);
  });
});
