import assert from 'node:assert/strict';
import test from 'node:test';
import { createSurface } from './surface.js';

const pool = () => {
  const surface = createSurface();
  surface.fit(420, 280);
  return surface;
};
const flat = (surface) => surface.read().every((value) => value === 128);
/** Lets the water move like the page does, 60 pictures in a second. */
const wait = (surface, seconds) => {
  for (let i = 0; i < seconds * 60; i++) surface.run(1 / 60);
};

test('calm water stays flat and asleep', () => {
  const surface = pool();
  assert.equal(surface.awake, false);
  wait(surface, 1);
  assert.equal(flat(surface), true);
});

test('the pointer moves the water, and it calms down again', () => {
  const surface = pool();
  for (let x = 40; x < 380; x += 12) {
    surface.move(x, 140);
    surface.run(1 / 60);
  }
  assert.equal(surface.awake, true);
  assert.equal(flat(surface), false);
  surface.leave();
  wait(surface, 12);
  assert.equal(surface.awake, false);
});

test('a click sends a ring that reaches the water around', () => {
  const surface = pool();
  const [cols] = surface.size;
  const farAway = () => surface.read()[(20 * cols + 50) * 4 + 2]; // 200 pixels to the right
  surface.move(140, 140);
  wait(surface, 3);
  surface.drop();
  wait(surface, 0.1);
  assert.ok(Math.abs(farAway() - 128) <= 1);
  let strongest = 0;
  for (let i = 0; i < 60; i++) {
    wait(surface, 1 / 60);
    strongest = Math.max(strongest, Math.abs(farAway() - 128));
  }
  assert.ok(strongest > 4, `${strongest}`);
});

test('what falls on the water is rocked by it and comes to rest', () => {
  const surface = pool();
  surface.place(110, 80, 200, 120);
  surface.land();
  let highest = 0;
  for (let i = 0; i < 60; i++) {
    surface.run(1 / 60);
    highest = Math.max(highest, Math.abs(surface.rock().lift));
  }
  assert.ok(highest > 0.02 && highest < 2, `${highest}`);
  wait(surface, 12);
  assert.equal(surface.awake, false);
});

test('wild movement never breaks the surface', () => {
  const surface = pool();
  for (let i = 0; i < 1200; i++) {
    surface.move((i * 97) % 420, (i * 61) % 280);
    if (i % 5 === 0) surface.drop();
    surface.run(1 / 60);
  }
  const { lift } = surface.rock();
  assert.ok(Number.isFinite(lift) && Math.abs(lift) < 5, `${lift}`);
});
