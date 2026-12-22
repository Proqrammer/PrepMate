/**
 * Regression tests for problems found by running the local engine on unseen course materials
 * (a reportlab PDF lecture, a Word document with a table, typed student notes, a Lithuanian text).
 * DB-free.
 */
import './helpers/setLocalEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSections, parseMaterialText } from '../../src/services/local/structure.js';
import { matchDefinition } from '../../src/services/local/definitions.js';
import { extractPhrases } from '../../src/services/local/keyphrases.js';
import { nearSynonym } from '../../src/services/local/notes.js';
import { generatePackSync } from '../../src/services/local/engine.js';
import { gradeOpenAnswerLocal } from '../../src/services/local/grading.js';
import { stem } from '../../src/services/local/stemmer.js';
import { repairNoteText } from '../../src/services/local/text.js';
import { htmlToText } from '../../src/services/parsers/docx.js';
import { mcqFeedback } from '../../src/services/mockExam.service.js';

const pack = (text, name = 'lecture.txt', language = 'en') =>
  generatePackSync({ materials: [{ id: 'm1', originalName: name, text }], language, maxTopics: 15 });
const allQuestions = (out) => out.questionsByTopicIndex.flat();

test('PDF: a title wrapped over two lines before "1. Introduction" becomes the title, not body text', () => {
  const text = [
    'Page 1',
    'Contingency Theory: Lawrence and Lorsch on',
    'Differentiation, Integration and Environment',
    '1. Introduction: Why One Best Way Does Not Exist',
    'Classical management theorists searched for universal principles of organisation that would work',
    'in every situation. Contingency theory is the view that there is no single best way to organise.',
    '2. Differentiation',
    'Differentiation is the difference in cognitive and emotional orientation among managers in different',
    'functional departments. The more uncertain the environment, the greater the differentiation.',
  ].join('\n');
  const { units, isSlides } = parseMaterialText(text);
  const headings = units.filter((u) => u.type === 'heading').map((u) => `${u.style}:${u.text}`);
  assert.deepEqual(headings, [
    'title:Contingency Theory: Lawrence and Lorsch on Differentiation, Integration and Environment',
    'num1:Introduction: Why One Best Way Does Not Exist',
    'num1:Differentiation',
  ]);
  assert.equal(buildSections(units, { isSlides }).docTitle, 'Contingency Theory: Lawrence and Lorsch on Differentiation, Integration and Environment');
  assert.ok(units.every((u) => !/Environment 1\.|Exist Classical/.test(u.text ?? '')), 'heading not glued to the paragraph');
});

test('DOCX: tables become one line per row, lists keep their items', () => {
  const html =
    '<p>Title</p><h1>1. Methods</h1><p>The table below compares the methods &amp; their risk.</p>' +
    '<table><tr><td><p>Method</p></td><td><p>Risk</p></td></tr><tr><td><p>Open account</p></td><td><p>Highest</p></td></tr></table>' +
    '<ol><li>First step</li><li>Second step</li></ol><ul><li>Bullet</li></ul>';
  assert.equal(
    htmlToText(html),
    'Title\n\n1. Methods\n\nThe table below compares the methods & their risk.\n\nMethod | Risk\nOpen account | Highest\n\n1. First step\n2. Second step\n\n- Bullet',
  );
});

test('table rows are not read as headings or sentences', () => {
  const text = '8. Comparison\n\nThe four methods differ in risk for the exporter and for the importer in every case.\n\nMethod | Time of payment | Risk\nCash in advance | Before shipment | Lowest\nOpen account | After delivery | Highest\n\n9. Incoterms\n\nIncoterms are rules published by the ICC that define the responsibilities of sellers and buyers.';
  const { units } = parseMaterialText(text);
  assert.deepEqual(units.filter((u) => u.type === 'heading').map((u) => u.text), ['Comparison', 'Incoterms']);
  assert.ok(!units.some((u) => /\|/.test(u.text ?? '')), 'no table row survives');
});

const NOTES = `change mgmt - lecture 7 notes (my notes, check slides!!)

kotter 8 steps
- create sense of urgency - ppl need to see why change is needed
- build guiding coalition = group w/ enough power to lead change
- form strategic vision + initiatives
- generate short term wins -> keeps momentum, silences critics
exam tip: prof said know all 8 in order

lewin 3 stage model
unfreeze = prepare org, challenge status quo, create motivation for change
refreeze = stabilise new behaviours, new norms, policies, rewards
force field analysis (lewin): driving forces vs restraining forces. change happens when driving > restraining

adkar (prosci) - individual change model
awareness, desire, knowledge, ability, reinforcement
diff from kotter: adkar focuses on the individual person, kotter on org level`;

test('student notes: lower-case headings, one point per line, shorthand expanded', () => {
  const { units, notesStyle } = parseMaterialText(NOTES, { lang: 'en' });
  assert.equal(notesStyle, true);
  const headings = units.filter((u) => u.type === 'heading').map((u) => u.text);
  assert.deepEqual(headings, [
    'Change management - lecture 7 notes (my notes, check slides!)',
    'Kotter 8 steps',
    'Lewin 3 stage model',
    'Adkar (prosci) - individual change model',
  ]);
  const texts = units.map((u) => u.text);
  assert.ok(texts.includes('Unfreeze = prepare organisation, challenge status quo, create motivation for change.'));
  assert.ok(texts.includes('Force field analysis (lewin): driving forces vs restraining forces. Change happens when driving > restraining.'));
  assert.ok(texts.includes('Generate short term wins → keeps momentum, silences critics.'));
  assert.equal(repairNoteText('e.g. case in class. bank moved to agile', 'en'), 'E.g. case in class. Bank moved to agile.');
});

test('student notes: topics per heading, "X = Y" definitions and bare enumerations become lists', () => {
  const out = pack(NOTES, 'notes.txt');
  // Short sections may be merged, but topics follow the student's own headings.
  assert.equal(out.topics[0].title, 'Kotter 8 steps');
  assert.match(out.topics.at(-1).title, /^Lewin 3 stage model/);
  const terms = Object.fromEntries(out.topics.flatMap((t) => t.keyTerms).map((k) => [k.term, k.definition]));
  assert.equal(terms.Unfreeze, 'Prepare organisation, challenge status quo, create motivation for change.');
  assert.equal(terms.Refreeze, 'Stabilise new behaviours, new norms, policies, rewards.');
  assert.match(out.topics.at(-1).explanation, /- Awareness\n- Desire\n- Knowledge\n- Ability\n- Reinforcement/);
  assert.ok(allQuestions(out).length >= 5);
});

test('"…, who is called X": the definition is the whole sentence, never a fragment ending in "who."', () => {
  const d = matchDefinition('The importer applies to its bank, the issuing bank, to open the credit in favour of the exporter, who is called the beneficiary.');
  assert.equal(d.term, 'beneficiary');
  assert.equal(d.definition, 'The importer applies to its bank, the issuing bank, to open the credit in favour of the exporter, who is called the beneficiary.');
  assert.equal(matchDefinition('The four dimensions of differentiation are the goals of managers and their time horizon.'), null);
});

test('verbs are not part of key phrases ("importer receives", "firm needs", "orientation stands")', () => {
  const keysOf = (s) => extractPhrases(s, 'en').map((p) => p.surface);
  assert.ok(!keysOf('Under D/A the importer receives the documents after accepting a bill.').includes('importer receives'));
  assert.ok(!keysOf('The more uncertain the environment, the greater the differentiation that a high-performing firm needs.').includes('firm needs'));
  assert.ok(!keysOf('Short-term orientation stands for respect for tradition.').includes('orientation stands'));
  assert.ok(keysOf('A firm uses its key resources.').includes('key resources') || keysOf('A firm uses its key resources.').includes('resources'));
});

test('near-synonyms are recognised (never distractors for each other)', () => {
  const k = (s) => s.split(' ').map((w) => stem(w)).join(' ');
  assert.equal(nearSynonym(k('contingency theory'), k('contingency approach')), true);
  assert.equal(nearSynonym(k('collectivism'), k('collectivist')), true);
  assert.equal(nearSynonym(k('restraint'), k('restrained')), true);
  assert.equal(nearSynonym(k('differentiation'), k('integration')), false);
  assert.equal(nearSynonym(k('organic structure'), k('mechanistic structure')), false);
});

const TRADE = `International Trade Finance

1. Payment Methods

The main payment methods are cash in advance, documentary credit (letter of credit), documentary collection and open account. Each method gives a different balance of risk, cost and speed for the two parties.

2. Letters of Credit

A letter of credit is a written commitment by the importer's bank to pay the exporter a stated amount, provided that the exporter presents compliant documents. The importer applies to its bank, the issuing bank, to open the credit in favour of the exporter, who is called the beneficiary. A documentary collection is a transaction in which the exporter's bank sends the shipping documents to the importer's bank. Open account is a payment method in which the goods are delivered before payment is due. Cash in advance means that the importer pays the exporter before the goods are shipped. The table below compares the four payment methods.

3. Incoterms

Incoterms are a set of eleven international rules that define the responsibilities of sellers and buyers. Under EXW (Ex Works) the seller only makes the goods available at its own premises. Under DDP (Delivered Duty Paid) the seller delivers the goods to the buyer's destination with duties paid. Under FOB (Free On Board) the risk passes to the buyer when the goods are loaded on board the vessel. Under CIF (Cost, Insurance and Freight) the seller pays the freight and the minimum insurance to the port of destination. CIP now requires a higher level of insurance cover than CIF. Under FCA (Free Carrier) the seller hands the goods to the buyer's carrier at a named place.`;

const GLOSS = { EXW: 'Ex Works', DDP: 'Delivered Duty Paid', FOB: 'Free On Board', CIF: 'Cost, Insurance and Freight', FCA: 'Free Carrier' };

test('MCQs: no alias of the answer among the options, no glossed acronym swapped, no meta sentences', () => {
  const out = pack(TRADE, 'trade.docx');
  const mcqs = allQuestions(out).filter((q) => q.type === 'mcq');
  assert.ok(mcqs.length >= 3);
  for (const q of mcqs) {
    const correct = q.options[q.correctOptionIndex].toLowerCase();
    const others = q.options.filter((_, i) => i !== q.correctOptionIndex).map((o) => o.toLowerCase());
    if (correct === 'letter of credit') assert.ok(!others.includes('documentary credit'), q.prompt);
    for (const o of q.options) {
      const glossed = o.match(/^Under ([A-Z]{3}) \(([^)]+)\)/);
      if (glossed) assert.equal(GLOSS[glossed[1]], glossed[2], `acronym and gloss disagree: ${o}`);
      assert.ok(!/than (?:FOB|EXW|DDP|FCA)\.$/.test(o), `swapped comparison: ${o}`);
    }
    assert.ok(!/table below/i.test(q.prompt), 'meta sentence used as a question');
  }
  const beneficiary = out.topics.flatMap((t) => t.keyTerms).find((k) => k.term === 'Beneficiary');
  assert.ok(beneficiary && !/who\.$/.test(beneficiary.definition));
});

test('list prompts drop a trailing verb ("… of differentiation are")', () => {
  const text = `Differentiation

Differentiation is the difference in orientation among managers in different functional departments. The four dimensions of differentiation are: orientation toward goals, time orientation, interpersonal orientation and formality of structure. Production has a formal structure while research has a long time horizon. Sales managers focus on customers and on short time horizons.`;
  const prompts = allQuestions(pack(text)).map((q) => q.prompt);
  assert.ok(prompts.includes('List and explain the four dimensions of differentiation.'), prompts.join('\n'));
});

test('grading: words given in the question and half of a two-word concept do not count as coverage', () => {
  const question = {
    prompt: 'Define “Power distance” and explain why this concept is important.',
    modelAnswer: 'Power distance is the extent to which the less powerful members of organisations accept and expect that power is distributed unequally. In high power distance cultures subordinates expect to be told what to do.',
  };
  const vague = gradeOpenAnswerLocal({ question, answer: 'Power distance is one of Hofstede’s dimensions and it is important for culture and business.', language: 'en' });
  assert.ok(vague.score <= 3, `vague answer scored ${vague.score}`);
  const strong = gradeOpenAnswerLocal({
    question,
    answer: 'Power distance is how far the less powerful members of organisations and society accept and expect that power is shared unequally. In high power distance cultures subordinates want hierarchy and expect to be told what to do.',
    language: 'en',
  });
  assert.ok(strong.score >= 8, `strong answer scored ${strong.score}`);
});

test('grading: naming a few of the examples ("such as …") is enough for a good score', () => {
  const question = {
    prompt: 'Compare “Hygiene factors” and “Motivators”: what is the difference between them?',
    modelAnswer: 'Hygiene factors are aspects of the work environment, such as salary, company policy, supervision, working conditions and relationships with colleagues, that prevent dissatisfaction but do not create motivation. Motivators are factors related to the content of the job, such as achievement, recognition, responsibility, the work itself and opportunities for growth, that create satisfaction and motivation.',
  };
  const answer = 'Hygiene factors like salary, supervision and working conditions only prevent dissatisfaction and do not motivate. Motivators are related to the job content, for example achievement, recognition and responsibility, and they create satisfaction and motivation.';
  assert.ok(gradeOpenAnswerLocal({ question, answer, language: 'en' }).score >= 7);
});

test('Lithuanian: case endings are stemmed, infinitives are not key phrases', () => {
  assert.equal(stem('normų', 'lt'), stem('normos', 'lt'));
  assert.equal(stem('bendrų', 'lt'), stem('bendros', 'lt'));
  assert.equal(stem('vertybių', 'lt'), stem('vertybės', 'lt'));
  const surfaces = extractPhrases('Stipri kultūra padeda darbuotojams suprasti, kas yra svarbu.', 'lt').map((p) => p.surface);
  assert.ok(!surfaces.some((s) => /suprasti/.test(s)));
});

test('MCQ feedback in the mock exam follows the subject language', () => {
  const item = { options: ['Integration', 'Differentiation.', 'Size', 'Strategy'], correctOptionIndex: 1 };
  assert.equal(mcqFeedback(item, 1, 'en'), 'Correct!');
  assert.equal(mcqFeedback(item, 0, 'en'), 'Not quite. The correct answer is: Differentiation.');
  assert.equal(mcqFeedback(item, 1, 'lt'), 'Teisingai!');
  assert.equal(mcqFeedback(item, 2, 'lt'), 'Ne visai. Teisingas atsakymas: Differentiation.');
  assert.equal(mcqFeedback(item, 2, 'az'), 'Tam deyil. Düzgün cavab: Differentiation.');
  assert.equal(mcqFeedback(item, 2, 'zh'), '不完全对。正确答案是：Differentiation。');
  assert.equal(mcqFeedback({ options: [], correctOptionIndex: 2 }, 0, 'de'), 'Nicht ganz. Die richtige Antwort ist: Option 3.');
});

test('grading: defining a different concept with the same subject vocabulary stays low', () => {
  const question = {
    prompt: 'Apibrėžkite „Naujų darbuotojų socializacija“ ir paaiškinkite, kodėl ši sąvoka svarbi.',
    modelAnswer: 'Naujų darbuotojų socializacija yra procesas, kurio metu nauji nariai išmoksta organizacijos vertybių, normų ir elgesio taisyklių.',
  };
  const other = gradeOpenAnswerLocal({ question, answer: 'Organizacinė kultūra yra bendros vertybės, normos ir elgesio modeliai, kurie lemia darbuotojų mąstymą.', language: 'lt' });
  assert.ok(other.score <= 3, `other concept scored ${other.score}`);
  const right = gradeOpenAnswerLocal({ question, answer: 'Socializacija yra procesas, kai nauji darbuotojai išmoksta organizacijos vertybes, normas ir elgesio taisykles; ji vyksta per atranką, mokymus ir mentorystę.', language: 'lt' });
  assert.ok(right.score >= 8, `right answer scored ${right.score}`);
});
