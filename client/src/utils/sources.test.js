import assert from 'node:assert/strict';
import { test } from 'node:test';
import { numberRanges, rehypeSources, sourceHash, sourceIndex } from './sources.js';

const sources = {
  files: [{ material: 'm1', name: 'Week 1.pdf' }],
  items: [`${sourceHash('A system is a set of parts.')}.0.4`, `${sourceHash('It has a purpose.')}.0.4`, `${sourceHash('Feedback changes it.')}.0.7`],
};
const p = (value) => ({ type: 'element', tagName: 'p', properties: {}, children: [{ type: 'text', value }] });

test('the hash is the one the server stores', () => {
  // The same value is checked in server/tests/unit/sourceKey.test.js.
  assert.equal(sourceHash('**System:** a set of parts, which work together'), sourceHash('System a set of parts which work together'));
  assert.equal(sourceHash('A system is a set of parts.'), '55bfdj1lygtlz');
  assert.equal(sourceHash(' … '), '');
});

test('finds the slide of a statement and lists the slides of a file', () => {
  const index = sourceIndex(sources);
  assert.deepEqual(index.find('A system is a set of parts.'), { material: 'm1', name: 'Week 1.pdf', number: 4 });
  assert.equal(index.find('Something else'), null);
  assert.deepEqual(index.files[0].numbers, [4, 7]);
  assert.deepEqual(sourceIndex(undefined).files, []);
  assert.equal(numberRanges([1, 2, 3, 7, 9, 10]), '1–3, 7, 9–10');
});

test('marks the last paragraph of each slide and adds no text', () => {
  const tree = { type: 'root', children: [p('A system is a set of parts.'), p('It has a purpose.'), p('Feedback changes it.'), p('My own words.')] };
  const { find } = sourceIndex(sources);
  rehypeSources({ find, className: 'mark', describe: (s) => ({ label: `${s.name}, ${s.number}`, clickable: s.number === 7 }) })(tree);
  assert.deepEqual(tree.children.map((c) => c.children.length), [1, 2, 2, 1]);
  assert.equal(tree.children[1].children[1].tagName, 'span');
  assert.equal(tree.children[2].children[1].tagName, 'button');
  assert.equal(tree.children[2].children[1].properties.dataSource, 'm1:7');
  assert.deepEqual(tree.children[2].children[1].children, []);
});
