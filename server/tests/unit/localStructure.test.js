import './helpers/setLocalEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildSections, parseMaterialText } from '../../src/services/local/structure.js';
import { mergeTopics, sectionsToTopics } from '../../src/services/local/segment.js';

const fixture = (name) => fs.readFileSync(new URL(`../fixtures/local/${name}`, import.meta.url), 'utf8');

const topicsOf = (text, maxTopics = 15) => {
  const { units, isSlides } = parseMaterialText(text);
  const { sections, docTitle } = buildSections(units, { isSlides });
  return { sections, docTitle, topics: mergeTopics(sectionsToTopics({ sections, docTitle, isSlides, materialIndex: 0, lang: 'en', name: 'x.txt' }), { maxTopics, lang: 'en' }) };
};

test('PDF text: numbered headings, page furniture removed, hyphenation and page breaks repaired', () => {
  const text = fixture('motivation-theories-pdf.txt');
  const { units } = parseMaterialText(text);
  const headings = units.filter((u) => u.type === 'heading').map((u) => `${u.style}:${u.text}`);
  assert.deepEqual(headings.slice(0, 5), [
    'title:Employee Motivation Theories',
    'num1:Introduction',
    'num1:Content Theories',
    "num2:Maslow's Hierarchy of Needs",
    "num2:Herzberg's Two-Factor Theory",
  ]);
  const all = units.map((u) => u.text ?? '').join('\n');
  assert.ok(!/^Organisational Behaviour – Lecture 4$/m.test(all), 'repeated footer removed');
  assert.ok(!/^\d+$/m.test(all), 'page numbers removed');
  assert.match(all, /caused satisfaction were different/, 'hyphenated line break joined');
  assert.match(all, /social needs may be more important than self-actualisation/, 'sentence split by a page break joined');
});

test('topics follow the author headings; container headings pass their text to the child', () => {
  const { docTitle, topics } = topicsOf(fixture('motivation-theories-pdf.txt'));
  assert.equal(docTitle, 'Employee Motivation Theories');
  assert.deepEqual(
    topics.map((t) => t.title),
    ['Introduction', "Maslow's Hierarchy of Needs", "Herzberg's Two-Factor Theory", "Vroom's Expectancy Theory", 'Self-Determination Theory', 'Comparing the Theories'],
  );
});

test('docx-like lecture: summary is folded in, bullets stay bullets', () => {
  const { sections, topics } = topicsOf(fixture('rbv-lecture.txt'));
  assert.ok(sections.some((s) => s.kind === 'summary' && s.title === 'Summary'));
  assert.equal(topics.length, 7);
  assert.ok(topics.every((t) => t.title && !/^Summary$/i.test(t.title)));
  const vrio = topics.find((t) => t.title === 'The VRIO Framework');
  assert.equal(vrio.parts[0].units.filter((u) => u.type === 'bullet').length, 4);
});

test('slides: title slide names the deck, an agenda slide groups the stage slides', () => {
  const { docTitle, topics } = topicsOf(fixture('design-thinking-slides.txt'));
  assert.equal(docTitle, 'Business Design Methodology');
  const stages = topics.find((t) => t.title === 'The Five Stages of Design Thinking');
  assert.ok(stages, topics.map((t) => t.title).join(' | '));
  assert.deepEqual(stages.parts.map((p) => p.title).filter(Boolean), ['Stage 1: Empathise', 'Stage 2: Define', 'Stage 3: Ideate', 'Stage 4: Prototype', 'Stage 5: Test']);
  assert.ok(topics.some((t) => t.title === 'Business Model Canvas'));
});

test('unstructured essay is segmented by lexical cohesion at paragraph boundaries', () => {
  const { topics } = topicsOf(fixture('organisational-change-essay.txt'));
  assert.ok(topics.length >= 3 && topics.length <= 6, String(topics.length));
  for (const t of topics) assert.ok(t.words >= 80, `segment too small: ${t.words}`);
});

test('markdown headings, reference lists dropped, maxTopics respected', () => {
  const md = `# Course Notes\n\n## Topic A\n${'Alpha beta gamma delta epsilon. '.repeat(20)}\n\n## Topic B\n${'Zeta eta theta iota kappa. '.repeat(20)}\n\n## Topic C\n${'Lambda mu nu xi omicron. '.repeat(20)}\n\n## References\nBarney, J. (1991). Firm resources. Journal of Management, 17(1), 99-120.\n`;
  const { topics } = topicsOf(md);
  assert.deepEqual(topics.map((t) => t.title), ['Topic A', 'Topic B', 'Topic C']);
  assert.equal(topicsOf(md, 2).topics.length, 2);
});
