/** Answers that say of one thing what belongs to another. The model is replaced by counting shared words. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSwap, likeness, saidAbout, thingsOf } from '../../src/services/localAi/swapCheck.js';
import { QUESTIONS } from '../fixtures/grading/answers.js';

const question = (start) => QUESTIONS.find((q) => q.prompt.startsWith(start));
const mitosis = question('What is the difference between mitosis');

const words = (text) => new Set(text.toLowerCase().match(/\p{L}{3,}/gu));
const chooseByWords = async (statement, descriptions) => {
  const said = words(statement);
  const shared = descriptions.map((d) => [...words(d)].filter((w) => said.has(w)).length);
  const best = Math.max(...shared);
  return best >= 2 && shared.filter((n) => n === best).length === 1 ? shared.indexOf(best) : -1;
};

test('the same name in another form or language', () => {
  assert.ok(likeness('managers', 'management') >= 0.75);
  assert.ok(likeness('fiskal', 'fiscal') >= 0.75);
  assert.ok(likeness('mitosis', 'meiosis') < 0.75);
});

test('finds the things a model answer describes, and leaves one-topic answers alone', () => {
  assert.deepEqual(thingsOf(mitosis).map((t) => t.label), ['Mitosis', 'Meiosis']);
  assert.deepEqual(thingsOf(question('What does the two-factor')).map((t) => t.label), ['Hygiene factors', 'Motivators']);
  assert.deepEqual(thingsOf(question('Describe the difference between a leader')).map((t) => t.label.toLowerCase()), ['management', 'leadership'], 'not the introduction "According to Kotter"');
  assert.deepEqual(thingsOf({ prompt: 'What is inflation?', modelAnswer: 'Inflation is a general rise of prices.' }), []);
  assert.deepEqual(thingsOf({ prompt: '', modelAnswer: '' }), []);
});

test('a sentence about two things is cut between them, also when the name comes last', () => {
  const names = ['mitosis', 'meiosis'];
  assert.deepEqual(saidAbout('Four different cells come out of meiosis, and two identical cells come out of mitosis.', names), [
    'and two identical cells come out of ….',
    'Four different cells come out of …',
  ]);
  assert.equal(saidAbout('Mitosis makes an exact copy. It serves growth and repair.', names)[0], '… makes an exact copy. It serves growth and repair.');
});

test('among several things only an exchange counts', async () => {
  const rome = question('Why did the Roman');
  assert.ok(thingsOf(rome).length > 2);
  assert.equal(await findSwap({ question: rome, answer: rome.partial[0], choose: async () => 0 }), null);
});

test('reports swapped things and keeps quiet about right answers', async () => {
  const check = (answer, choose = chooseByWords) => findSwap({ question: mitosis, answer, choose });
  assert.deepEqual((await check(mitosis.swapped[0])).sort(), ['Meiosis', 'Mitosis']);
  assert.equal(await check(mitosis.modelAnswer), null);
  assert.equal(await check('Four different cells with half the number of chromosomes come out of meiosis, and two identical cells for growth and repair come out of mitosis.'), null);
  assert.equal(await check('The first gives two cells, the second gives four.', () => assert.fail('nothing to ask without a name')), null);
  assert.equal(await check(mitosis.modelAnswer, async () => 0), null, 'a model that always takes the first description does no harm');
  assert.equal(await check(mitosis.modelAnswer, async () => -1), null);
});
