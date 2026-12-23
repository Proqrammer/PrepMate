import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boxAt, clipOf, glideFrames, sameBox } from './glide.js';

const one = { left: 3, top: 3, right: 103, bottom: 43 };
const three = { left: 209, top: 3, right: 329, bottom: 43 };
const width = (box) => box.right - box.left;

test('the pill starts and ends exactly on the buttons', () => {
  for (const [from, to] of [[one, three], [three, one]]) {
    assert.ok(sameBox(boxAt(from, to, 0), from));
    assert.ok(sameBox(boxAt(from, to, 1), to));
    assert.ok(sameBox(boxAt(from, to, 7), to), 'not further than the button');
  }
});

test('it stretches on the way and never leaves the two buttons', () => {
  for (const [from, to] of [[one, three], [three, one]]) {
    assert.ok(width(boxAt(from, to, 0.3)) > 125);
    for (let share = 0; share <= 1; share += 0.05) {
      const box = boxAt(from, to, share);
      assert.ok(box.left >= one.left && box.right <= three.right && width(box) > 0);
      assert.equal(box.top, 3);
      assert.equal(box.bottom, 43);
    }
  }
});

test('to another line it keeps its shape', () => {
  const below = { left: 200, top: 51, right: 300, bottom: 91 };
  const box = boxAt(one, below, 0.4);
  assert.ok(Math.abs(width(box) - 100) < 0.001);
  assert.ok(Math.abs(box.bottom - box.top - 40) < 0.001);
});

test('frames are clips of the whole host', () => {
  const host = { width: 332, height: 46, radius: '999px' };
  assert.equal(clipOf(one, host), 'inset(3px 229px 3px 3px round 999px)');
  const frames = glideFrames(one, three, host);
  assert.equal(frames[0].clipPath, clipOf(one, host));
  assert.equal(frames.at(-1).clipPath, clipOf(three, host));
});
