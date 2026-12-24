import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { EXIT_MS } from '../utils/motion.js';

// Values that belong to everybody have a name in _variables.scss. These tests stop loose ones from coming back.
const root = fileURLToPath(new URL('..', import.meta.url));
const files = readdirSync(root, { recursive: true })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => name.endsWith('.scss') && name !== 'styles/_variables.scss');

const find = (pattern, allowed = []) =>
  files.flatMap((name) =>
    readFileSync(`${root}/${name}`, 'utf8')
      .split(/\r?\n/)
      .map((line, index) => ({ line: line.trim(), at: `${name}:${index + 1}` }))
      .filter(({ line }) => pattern.test(line) && !allowed.includes(name))
      .map(({ at, line }) => `${at} ${line}`),
  );

test('layers above the page use the $z- names', () => {
  assert.deepEqual(find(/z-index:\s*([2-9]\d|\d{3,})/), []);
});

// Allowed: em and pt (relative to the text around it, print), and the files below.
test('font sizes on the screen use the $text- names', () => {
  const allowed = [
    'components/Logo/Logo.module.scss', // the logo has its own size
    'components/LanguageSelect/LanguageSelect.module.scss', // 16px: with smaller text iPhones zoom in
    'sections/ScoreTrendChart/ScoreTrendChart.module.scss', // text of a drawing
  ];
  assert.deepEqual(find(/font-size:\s*[\d.]+(rem|px)/, allowed), []);
});

test('the script waits as long as what leaves is seen', () => {
  const variables = readFileSync(`${root}/styles/_variables.scss`, 'utf8');
  assert.equal(Number(/\$duration-exit: (\d+)ms/.exec(variables)[1]), EXIT_MS);
});
