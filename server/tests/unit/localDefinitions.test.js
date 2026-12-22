import './helpers/setLocalEnv.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchDefinition } from '../../src/services/local/definitions.js';
import { findAcronyms } from '../../src/services/local/keyphrases.js';

const def = (s, opts) => matchDefinition(s, 'en', opts);

test('recognises definitional patterns and strips the term', () => {
  assert.deepEqual(
    (({ term, definition }) => ({ term, definition }))(def('Expectancy is the belief that effort will lead to successful performance.')),
    { term: 'Expectancy', definition: 'The belief that effort will lead to successful performance.' },
  );
  assert.equal(def('Resource heterogeneity means that firms possess different bundles of resources.').definition, 'Firms possess different bundles of resources.');
  assert.equal(def('Safety needs refer to security, stability and protection from harm.').term, 'Safety needs');
  assert.equal(def('VRIO stands for Value, Rarity, Imitability and Organisation.').definition, 'Value, Rarity, Imitability and Organisation.');
  assert.equal(def('Competitive advantage exists when a firm creates more economic value than its rivals.').term, 'Competitive advantage');
  // Appositive "developed by …" is skipped.
  const bmc = def('The Business Model Canvas, developed by Alexander Osterwalder, is a visual tool that describes how a company creates value.');
  assert.equal(bmc.term, 'Business Model Canvas');
  assert.match(bmc.definition, /^A visual tool/);
  // "X (ACR) is …" keeps the acronym.
  const sdt = def('Self-determination theory (SDT) is an approach that focuses on the quality of motivation.');
  assert.equal(sdt.term, 'Self-determination theory');
  assert.equal(sdt.acronym, 'SDT');
});

test('reversed and colon definitions', () => {
  const r = def('This problem is sometimes called a core rigidity: the same capabilities that created success can become a barrier to change.');
  assert.equal(r.term, 'core rigidity');
  assert.match(r.definition, /^The same capabilities/);
  const pronoun = def('This idea is known as force field analysis.');
  assert.equal(pronoun.kind, 'reversed-pronoun');
  const colon = def('Physical capital resources: plant, equipment, geographic location and access to raw materials.', { isBullet: true });
  assert.equal(colon.term, 'Physical capital resources');
  assert.equal(def('Goal: create offerings that customers want and can buy', { isBullet: true }), null);
  assert.equal(def('Combines three perspectives: desirability, feasibility and viability', { isBullet: true }), null);
});

test('rejects descriptions, pronoun subjects, people and examples', () => {
  for (const s of [
    "Maslow's theory is intuitive and still very popular with managers, but research gives it limited support.",
    'IKEA is a useful case for practising the VRIO analysis.',
    'It is important to separate competitive advantage from simply being large.',
    'A capability is therefore not a single asset but a pattern of coordinated activities.',
    "Herzberg's research has been criticised for its method.",
    'Barney distinguishes four types of resources in his article.',
    'Maslow and Herzberg are the best-known content theories of motivation.',
    'A surprising finding of SDT research is the crowding-out effect of rewards.',
  ]) {
    assert.equal(def(s), null, s);
  }
});

test('other languages: dash and copula patterns', () => {
  assert.equal(matchDefinition('Motyvacija – tai procesai, kurie skatina ir palaiko elgesį.', 'lt').term, 'Motyvacija');
  assert.equal(matchDefinition('Мотивация — это процесс, который направляет поведение человека.', 'ru').term, 'Мотивация');
});

test('acronyms are linked to their expansions by initials', () => {
  const found = findAcronyms([
    'The Resource-Based View (RBV) offers an inside-out answer.',
    'Self-determination theory (SDT), developed by Deci and Ryan.',
    'This is unrelated text (XYZ).',
  ]);
  assert.equal(found.get('RBV').expansion, 'Resource-Based View');
  assert.equal(found.get('SDT').expansion, 'Self-determination theory');
  assert.equal(found.has('XYZ'), false);
});
