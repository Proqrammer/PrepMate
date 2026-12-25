import './helpers/setLocalEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repairGluedText, segmentLine, segmenterAvailable } from '../../src/services/local/wordseg.js';
import {
  cleanHeading,
  cleanMaterialName,
  commonNamePrefix,
  formatTitle,
  headingQuality,
  joinSiblings,
} from '../../src/services/local/titles.js';
import { generatePackSync } from '../../src/services/local/engine.js';

// ---------------------------------------------------------------------------
// Word segmentation
// ---------------------------------------------------------------------------

test('word list for the segmenter is available', () => {
  assert.equal(segmenterAvailable(), true);
});

test('segmentation splits words glued by PDF extraction', () => {
  const cases = {
    'Principlesof management': 'Principles of management',
    'Threefundamentaldimensionsofglobal leadership': 'Three fundamental dimensions of global leadership',
    'WhatIsthe Magna Charta Universitatum': 'What Is the Magna Charta Universitatum',
    'The Advanced Leadership Studies for Master‘sDegree': 'The Advanced Leadership Studies for Master‘s Degree',
    'ActivityActivityActivityGOALS': 'Activity Activity Activity GOALS',
    'Intheirview,theredistributionofmanagement': 'In their view, the redistribution of management',
    '3.Whataretheconsequencesofsuchanapproach': '3. What are the consequences of such an approach',
    'Therefore,managersmusttrytoprepare': 'Therefore, managers must try to prepare',
    SOURCESOFTHESCIENCE: 'SOURCES OF THE SCIENCE',
    'Source: Book„ManagementPrinciples“.': 'Source: Book „Management Principles“.',
    'management(processapproach, systemsapproach,': 'management (process approach, systems approach,',
    'GDPRis a key framework': 'GDPR is a key framework',
    'KPIsto measure': 'KPIs to measure',
    'Cynefin: LeadershipDependson': 'Cynefin: Leadership Depends on',
    'Hewasbornin1923inMassachusetts,': 'He was born in 1923 in Massachusetts,',
    'Sincetheendofthe19th century': 'Since the end of the 19th century',
    'AccordingtoM.P.Follet,productive': 'According to M.P. Follet, productive',
    'isn’tthereabetter way': 'isn’t there a better way',
    'Lookforyourpurpose': 'Look for your purpose',
  };
  for (const [input, expected] of Object.entries(cases)) assert.equal(segmentLine(input), expected, input);
});

test('segmentation never splits real words, names, acronyms, URLs or e-mail addresses', () => {
  const keep = [
    'sociotechnical systems',
    'internationalization and globalization',
    'Taylorism and Fordism',
    'neoclassical stakeholder groupthink',
    'Lect. Rasa Petrauskaite',
    'Prof. dr. Inga Žemaitienė',
    'Wundt, Münsterberg, Cattell',
    '(Eurofound, 2021)',
    'Isaacson (2023)',
    'LinkedIn and McGregor',
    'PowerPoint, YouTube, iPhone, OpenAI',
    'KPIs and SMEs in the 1960s',
    'SWOT PESTEL HRM RBV P&G',
    'https://doi.org/10.1037/amp0000794 rasa.petrauskaite@example.lt',
    'the invoice and the payment therein',
    'Definition(s) and (re)design',
    'Scientific – (lit.) mokslinis',
    '3rd and 21st century',
    'Kirkman, Legoland',
  ];
  for (const line of keep) assert.equal(segmentLine(line), line, line);
});

test('glued names seen elsewhere in the material are recognised ("Fayolcallsit")', () => {
  const text = 'Henri Fayol (1841-1925) was a French engineer.\nFayolcallsit, thescalarchain.\nUse the Cynefin: model.\nusetheCynefinframework.';
  const out = repairGluedText(text, 'en');
  assert.match(out, /Fayol calls it, the scalar chain\./);
  assert.match(out, /use the Cynefin framework\./);
});

test('non-English material is left untouched', () => {
  const lt = 'Motyvacija – tai procesai, kurie skatina, nukreipia ir palaiko žmogaus elgesį siekiant tikslo.';
  assert.equal(repairGluedText(lt, 'lt'), lt);
  assert.equal(repairGluedText(lt, null), lt);
  const de = 'Die Mitarbeiterzufriedenheit hängt von der Unternehmenskultur ab.';
  assert.equal(repairGluedText(de, null), de);
});

// ---------------------------------------------------------------------------
// Title cleaning and scoring
// ---------------------------------------------------------------------------

test('file names become titles: labels, numbering, dates, years, copies and course prefixes removed', () => {
  assert.equal(cleanMaterialName('Topic 6 International Marketing Management.pdf'), 'International Marketing Management');
  assert.equal(cleanMaterialName('Week 3 - Marketing_basics.txt'), 'Marketing basics');
  assert.equal(cleanMaterialName('Theory 10 International Financial Management.pdf'), 'International Financial Management');
  assert.equal(cleanMaterialName('neoclassical management theory - 2023.pdf'), 'neoclassical management theory');
  assert.equal(cleanMaterialName('The influence of Systems in Leadership 2026.pdf'), 'The influence of Systems in Leadership');
  assert.equal(cleanMaterialName('Global Ethical Leadership Slides 20261216.pdf'), 'Global Ethical Leadership');
  assert.equal(cleanMaterialName('Building advanced teams 2026 October.pdf'), 'Building advanced teams');
  assert.equal(cleanMaterialName('System Thinking and Idea generation 20260930 online.pdf'), 'System Thinking and Idea generation');
  assert.equal(cleanMaterialName('1_BUSINESS_DESIGN_METHODOLOGY.pptx'), 'BUSINESS DESIGN METHODOLOGY');
  assert.equal(cleanMaterialName('Questions for Test Preparation 1_3.pdf'), 'Questions for Test Preparation');
  assert.equal(cleanMaterialName('The Concept of Administration (A Fayol). 2023.pdf'), 'The Concept of Administration (Fayol)');
  const names = ['Research_Project_1_Theoretical_Background.docx', 'Research_Project_1_Student_Course_Guide.docx', 'Research_Project_1_Lecture_1_Selecting_a_Research_Topic.pptx'];
  const prefix = commonNamePrefix(names);
  assert.equal(prefix, 'research project 1');
  assert.equal(cleanMaterialName(names[0], { prefix }), 'Theoretical Background');
  assert.equal(cleanMaterialName(names[2], { prefix }), 'Selecting a Research Topic');
});

test('headings are cleaned: prefixes, glosses, life dates, weights, repeats, file names, "What is"', () => {
  const clean = (s) => cleanHeading(s)?.text ?? null;
  assert.equal(clean('Topic 6 International Marketing Management'), 'International Marketing Management');
  assert.equal(clean('PART 3'), null);
  assert.equal(clean('Scientific – (lit.) mokslinis'), 'Scientific');
  assert.equal(clean('Abraham Maslow (1908-1970)'), 'Abraham Maslow');
  assert.equal(clean('Control Work — 20%'), 'Control Work');
  assert.equal(clean('TOO NARROW TOO NARROW'), 'TOO NARROW');
  assert.equal(clean('GOAL SEEKINGGOAL SEEKING'), 'GOAL SEEKING');
  assert.equal(clean('Exam questions (Business design methodology_exam_questions (5))'), 'Exam questions');
  assert.equal(clean('What Is the Magna Charta Universitatum?'), 'The Magna Charta Universitatum');
  assert.equal(clean('Q. What is Global Leadership?'), 'Global Leadership');
  assert.equal(clean('TASK 1: THE WORST BOSS COMPETITION'), 'THE WORST BOSS COMPETITION');
  assert.equal(clean('International business and globalization: essence, concepts, content'), 'International business and globalization');
  assert.equal(clean('Three intellectual tests: relevance, originality, feasibility'), 'Three intellectual tests: relevance, originality, feasibility');
  assert.equal(clean('Organizational Behaviour – Lecture 3: Motivation Theories'), 'Motivation Theories');
  assert.equal(clean('Strategic Management - Seminar Notes'), 'Strategic Management');
});

test('heading quality rejects noise and keeps syllabus titles', () => {
  const q = (s) => headingQuality(s);
  const bad = [
    'Vote',
    '22:47 EMAIL',
    'TO STOP',
    'Prof.dr. Inga Zemaitiene',
    'Dr Rima Karsokienė',
    'Strategic',
    'Purpose',
    'Prepare to answer',
    'Questions for Test Preparation',
    'essence, concepts, content',
    'Law on Financial',
    'Employee well-being and organizational',
    'A Holistic Perspective on Human–',
    'One is traditional, based on Taylor\'s',
    'Activity Activity Activity GOALS',
    'GEROVĖS DIMENSIJOS',
    'By the end of this lecture, you can…',
    'Not confirmed',
  ];
  for (const s of bad) assert.ok(q(s) < 0.2, `${s}: ${q(s)}`);
  const weak = ['Stage label still needs an explanation', 'Question to examine Issue', 'Mechanism Strategic advantage Examples', 'TED INSPIRATION', 'Blitz Decision 4', 'Klaipėda University'];
  for (const s of weak) assert.ok(q(s) < 0.5, `${s}: ${q(s)}`);
  const good = ['International Strategic Management', 'Environmental Scanning and the SWOT Analysis', 'Capitalism and Socialism', 'Kotter 8 steps', 'French and Raven: Six Bases of Power', 'Behaviorism'];
  for (const s of good) assert.ok(q(s) >= 0.5, `${s}: ${q(s)}`);
});

test('casing: Title Case, ALL CAPS fixed, acronyms kept, "&" written as "and"', () => {
  const acronyms = new Set(['SWOT', 'EUA', 'P&G']);
  assert.equal(formatTitle('ADVANCED LEADERSHIP SYSTEM', { acronyms }), 'Advanced Leadership System');
  assert.equal(formatTitle("KAHN’S THREE PSYCHOLOGICAL CONDITIONS", { acronyms }), 'Kahn’s Three Psychological Conditions');
  assert.equal(formatTitle('EUA ALLIANCES: FUNDING CREATES DEPENDENCE', { acronyms }), 'EUA Alliances: Funding Creates Dependence');
  assert.equal(formatTitle('environmental scanning and the SWOT analysis', { acronyms }), 'Environmental Scanning and the SWOT Analysis');
  assert.equal(formatTitle('P&G: what AI changed in an innovation task', { acronyms }), 'P&G: What AI Changed in an Innovation Task');
  assert.equal(formatTitle('Controlling & ORGANIZING', { acronyms }), 'Controlling and Organizing');
  assert.equal(formatTitle('Decision-making model'), 'Decision-Making Model');
  assert.equal(formatTitle('Bussiness methodologies'), 'Business Methodologies');
  assert.equal(formatTitle('TED INSPIRATION'), 'TED Inspiration');
  // Student notes keep their own (sentence) casing.
  assert.equal(formatTitle('Kotter 8 steps', { style: 'sentence' }), 'Kotter 8 steps');
});

test('sibling headings are joined once, with a shared head word written once', () => {
  assert.equal(joinSiblings(['Organizing', 'Leading', 'Controlling']), 'Organizing, Leading and Controlling');
  assert.equal(joinSiblings(['“X” theory', '“Y” theory', '“Z” theory']), '“X”, “Y” and “Z” theories');
  assert.equal(joinSiblings(['Global leadership', 'Ethical leadership']), 'Global and Ethical leadership');
});

// ---------------------------------------------------------------------------
// End to end on glued, noisy lecture text
// ---------------------------------------------------------------------------

const GLUED = `Lect. Rasa Petrauskaite
SOURCESOFTHESCIENCE
OFMANAGEMENT

Principlesof management
•Everyorganizationneedsmanagersforitsmaintasks:planning,production,selling,andaccounting.
•Theprinciplesofmanagementaretherulesthathelpamanagertoreachresultstogetherwithotherpeople.
•Managementtheoryisafieldofresearchthatstudieshowpeopleandresourcesaredirectedtowardscommongoals.

Management theory(goaland tasks)
Themaingoalofmanagementtheoryistodescribegeneralmodelsthatmanagerscanuseintheirdailywork.
Thekeytasksofmanagementtheoryaretocollecttheexperienceofmanagersandtoturnitintorecommendations.
Unlikemanagement,managementtheoryleavesoutlocaldifferencesandlooksatthefeaturesthatstaythesame.

22:47 EMAIL
Vote
`;

test('glued lecture text gives clean titles, notes and key points', () => {
  const out = generatePackSync({ materials: [{ id: 'm1', originalName: 'Sources of the science of management 2023.pdf', text: GLUED }], language: 'en', parts: { notes: true, questions: false }, maxTopics: 15 });
  const titles = out.topics.map((t) => t.title);
  assert.ok(titles.length >= 1);
  for (const title of titles) {
    assert.ok(!/\d{1,2}:\d{2}|Petrauskaite|^Vote$|20\d\d|\.pdf/.test(title), title);
    assert.ok(!/\p{Ll}{2}of\b|ofm/u.test(title), `glued: ${title}`);
    assert.equal(title, title.trim());
  }
  const text = out.topics.map((t) => `${t.summary} ${t.keyPoints.join(' ')} ${t.explanation}`).join(' ');
  assert.match(text, /management theory is a field of research/i);
  assert.ok(!/managementtheory|principlesof/i.test(text), 'no glued words in the notes');
});
