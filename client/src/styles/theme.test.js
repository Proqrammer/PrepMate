import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The colour pairs of both themes, read from _theme.scss: WCAG AA, 4.5:1 for text and 3:1 for parts of the interface.
const source = readFileSync(new URL('./_theme.scss', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

function readMap(name) {
  const start = source.indexOf(`$${name}-tokens: (`);
  const block = source.slice(start, source.indexOf('\n);', start));
  return Object.fromEntries([...block.matchAll(/^\s*'([\w-]+)':\s*(.+?),$/gm)].map(([, key, value]) => [key, value]));
}
const THEMES = { light: readMap('light'), dark: readMap('dark') };

/** Relative luminance of an opaque oklch() colour, cut to sRGB. */
function luminance(value) {
  const match = /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)$/.exec(value);
  assert.ok(match, `not an opaque oklch() colour: ${value}`);
  const [lightness, chroma, hue] = [match[1] / 100, Number(match[2]), (match[3] * Math.PI) / 180];
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const cut = (channel) => Math.min(1, Math.max(0, channel));
  const red = cut(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const green = cut(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const blue = cut(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one, two) {
  const [low, high] = [luminance(one), luminance(two)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const GROUNDS = ['paper', 'surface', 'surface-raised', 'surface-sunken'];
const TEXTS = ['ink-900', 'ink-800', 'text', 'text-muted', 'text-subtle', 'primary-600', 'primary-700', 'danger-700', 'success-700', 'warning-700', 'accent-700', 'teal-700'];
const TONES = ['primary', 'danger', 'success', 'warning', 'accent', 'teal'];
const PAIRS = [
  ...TEXTS.flatMap((text) => GROUNDS.map((ground) => [text, ground, 4.5])),
  ...TONES.map((tone) => [`${tone}-700`, `${tone}-100`, 4.5]),
  ['ink-800', 'pick', 4.5],
  ['btn-primary-fg', 'btn-primary-bg', 4.5],
  ['btn-primary-fg', 'btn-primary-hover', 4.5],
  ['btn-ink-fg', 'btn-ink-bg', 4.5],
  ['on-solid', 'primary-600', 4.5],
  ['mark-text', 'mark', 4.5],
  ['pen-text', 'pen', 4.5],
  ['text-on-dark', 'ink-surface', 4.5],
  ['text-on-dark-muted', 'ink-surface', 4.5],
  ...GROUNDS.map((ground) => ['border-strong', ground, 3]),
  // Bars and lines of the charts ($chart-bar, $chart-line).
  ['primary-500', 'surface', 3],
  ['primary-600', 'surface', 3],
];

test('both themes have the same tokens', () => {
  assert.deepEqual(Object.keys(THEMES.light).sort(), Object.keys(THEMES.dark).sort());
});

for (const [theme, tokens] of Object.entries(THEMES)) {
  test(`${theme} theme: text and controls have enough contrast`, () => {
    const weak = PAIRS.map(([front, back, least]) => ({ front, back, least, ratio: contrast(tokens[front], tokens[back]) }))
      .filter(({ ratio, least }) => ratio < least)
      .map(({ front, back, ratio, least }) => `${front} on ${back}: ${ratio.toFixed(2)} < ${least}`);
    assert.deepEqual(weak, []);
  });
}
