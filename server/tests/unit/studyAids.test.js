import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildCheatSheet } from '../../src/services/cheatsheet/build.js';
import { buildConceptMap } from '../../src/services/conceptMap/build.js';
import { extractLists, findAcronymExpansions, looksLikeFormula, shorten, textQuality } from '../../src/services/studyAids/text.js';

const topics = [
  {
    _id: 'a1',
    order: 0,
    title: 'Strategic analysis',
    summary: 'SWOT analysis and PESTEL analysis help managers scan the environment.',
    explanation:
      '## Tools\n\nSWOT stands for Strengths, Weaknesses, Opportunities and Threats.\n\n**The four indicators are:**\n- Incidents\n- Fatalities\n- Injuries\n- Property damage\n\nReturn on investment: ROI = (Gain − Cost) / Cost.',
    keyPoints: ['Managers use SWOT analysis to match internal strengths with external opportunities.', 'Environmental scanning is continuous.'],
    keyTerms: [
      { term: 'SWOT analysis', definition: 'A strategic planning technique that assesses internal strengths and weaknesses and external opportunities and threats.' },
      { term: 'Environmental scanning', definition: 'The systematic monitoring of the external environment using SWOT analysis and other tools.' },
      { term: 'Literature', definition: '[1] Griffin, Ricky W., & Pustay, Michael W. (2015). International business. Pearson.' },
    ],
    own: { keyTerms: [], keyPoints: [] },
  },
  {
    _id: 'b2',
    order: 1,
    title: 'Motivation theories',
    summary: 'Maslow and Herzberg explain motivation.',
    explanation: 'Maslow described a hierarchy of needs. Herzberg separated hygiene factors from motivators.',
    keyPoints: ['Hygiene factors prevent dissatisfaction but do not motivate.'],
    keyTerms: [
      { term: 'Hierarchy of needs', definition: 'Maslow’s model of five levels of needs, from physiological needs to self-actualisation.' },
      { term: 'Hygiene factors', definition: 'Working conditions and pay that prevent dissatisfaction.' },
      { term: 'Motivation', definition: 'The forces that drive effort towards goals, explained by the hierarchy of needs and hygiene factors.' },
    ],
    own: { keyTerms: ['Hygiene factors'], keyPoints: [] },
  },
];

describe('study-aid text helpers', () => {
  it('shortens at sentence/clause boundaries', () => {
    const s = shorten('A very long definition that goes on, and on, and on about many different things that matter a lot to students preparing.', 60);
    assert.ok(s.length <= 61);
    assert.ok(s.endsWith('…'));
    assert.equal(shorten('Short one.', 60), 'Short one.');
  });

  it('scores references, links and junk terms low', () => {
    assert.ok(textQuality('[1] Griffin, Ricky W. (2015). International business. Pearson.', { term: 'Literature' }) < 0.05);
    assert.ok(textQuality('Https://www.example.com/page') < 0.1);
    assert.ok(textQuality('The systematic monitoring of the external environment.', { term: 'Environmental scanning' }) > 0.9);
  });

  it('finds lists, formulas and acronym expansions', () => {
    assert.deepEqual(extractLists(topics[0].explanation), [{ lead: 'The four indicators are', items: ['Incidents', 'Fatalities', 'Injuries', 'Property damage'] }]);
    assert.equal(looksLikeFormula('ROI = (Gain − Cost) / Cost.'), true);
    assert.equal(looksLikeFormula('See https://x.y/?a=b for details'), false);
    const acronyms = findAcronymExpansions([topics[0].explanation]);
    assert.deepEqual(acronyms.get('SWOT').parts, ['Strengths', 'Weaknesses', 'Opportunities', 'Threats']);
  });
});

describe('cheat sheet ranking', () => {
  it('ranks items, puts weak topics first, demotes junk and respects own/highlighted items', () => {
    const sheet = buildCheatSheet({
      topics,
      questions: [{ topic: 'b2', prompt: 'Explain the hierarchy of needs.', modelAnswer: 'Maslow ...', likelihood: 'high' }],
      examQuestions: [{ text: 'Compare hygiene factors and motivators.', parts: [], matchedTopics: [{ topic: 'b2' }], matchStrength: 'strong', outline: {} }],
      mastery: new Map([['b2', { level: 'weak', mastery: 0.3 }], ['a1', { level: 'strong', mastery: 0.9 }]]),
      notes: [{ topic: 'a1', highlights: [{ exact: 'Environmental scanning is continuous.' }] }],
    });
    assert.deepEqual(sheet.topics.map((t) => t.title), ['Motivation theories', 'Strategic analysis'], 'weak topic first');
    const motivation = sheet.topics[0];
    assert.equal(motivation.examQuestionCount, 1);
    const hygiene = motivation.items.find((i) => i.term === 'Hygiene factors');
    assert.ok(hygiene.reasons.includes('exam') && hygiene.reasons.includes('own') && hygiene.reasons.includes('weak'));

    const strategic = sheet.topics[1];
    const kinds = new Set(strategic.items.map((i) => i.kind));
    for (const kind of ['framework', 'list', 'formula', 'point']) assert.ok(kinds.has(kind), `has a ${kind}`);
    const swot = strategic.items.find((i) => i.term === 'SWOT analysis');
    assert.equal(swot.kind, 'framework');
    assert.match(swot.text, /strengths and weaknesses/, 'already spelled out: the definition is kept');
    // An acronym defined only in the text becomes its own framework item.
    const bare = buildCheatSheet({ topics: [{ ...topics[0], keyTerms: [] }] });
    assert.equal(bare.topics[0].items.find((i) => i.term === 'SWOT').text, 'Strengths · Weaknesses · Opportunities · Threats');
    const literature = strategic.items.find((i) => i.term === 'Literature');
    assert.equal(literature.defaultOff, true);
    assert.equal(literature.rank, Math.max(...sheet.topics.flatMap((t) => t.items.map((i) => i.rank))), 'junk ranks last');
    assert.ok(strategic.items.find((i) => i.text.startsWith('Environmental scanning is continuous')).reasons.includes('highlight'));

    // Ranks are a permutation 1..N; ids are stable across runs.
    const ranks = sheet.topics.flatMap((t) => t.items.map((i) => i.rank)).sort((a, b) => a - b);
    assert.deepEqual(ranks, ranks.map((_, i) => i + 1));
    const again = buildCheatSheet({ topics });
    assert.deepEqual(
      again.topics.flatMap((t) => t.items.map((i) => i.id)).sort(),
      sheet.topics.flatMap((t) => t.items.map((i) => i.id)).sort(),
    );
  });
});

describe('concept map', () => {
  it('links topics to terms and terms to each other', () => {
    const questions = [
      { topic: 'b2', prompt: 'How do hygiene factors relate to the hierarchy of needs?', modelAnswer: '' },
      { topic: 'b2', prompt: 'Compare the hierarchy of needs with hygiene factors.', modelAnswer: '' },
    ];
    const map = buildConceptMap({ topics, questions });
    const byLabel = new Map(map.nodes.map((n) => [n.label, n]));
    assert.equal(map.stats.topicCount, 2);
    assert.ok(!byLabel.has('Literature'), 'junk terms are not nodes');
    const has = (kind, a, b) =>
      map.edges.some((e) => e.kind === kind && e.source === byLabel.get(a).id && e.target === byLabel.get(b).id);
    assert.ok(has('contains', 'Strategic analysis', 'SWOT analysis'));
    assert.ok(has('definition', 'Environmental scanning', 'SWOT analysis'));
    assert.ok(has('definition', 'Motivation', 'Hierarchy of needs'));
    assert.ok(
      map.edges.some((e) => e.kind === 'cooccurs' && [e.source, e.target].includes(byLabel.get('Hygiene factors').id)),
      'terms used together are linked',
    );
    for (const e of map.edges) {
      assert.ok(map.nodes.some((n) => n.id === e.source) && map.nodes.some((n) => n.id === e.target));
    }
  });

  it('caps the number of nodes', () => {
    const many = Array.from({ length: 5 }, (_, t) => ({
      _id: `t${t}`,
      title: `Topic ${t}`,
      keyPoints: [],
      keyTerms: Array.from({ length: 80 }, (_, i) => ({ term: `Concept ${t}x${i} alpha`, definition: `A definition of concept number ${i} in topic ${t} for testing.` })),
    }));
    const map = buildConceptMap({ topics: many, maxNodes: 120 });
    assert.equal(map.nodes.length, 120);
    assert.equal(map.stats.truncated, true);
  });
});
