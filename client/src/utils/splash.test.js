import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { flightTo } from './splash.js';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('the logo of the opening scene is the logo of the site', () => {
  const shapes = (text) => [...text.matchAll(/<path d="([^"]+)"/g)].map((match) => match[1]);
  const scene = read('../../index.html').split('class="mark"')[1];
  assert.deepEqual(shapes(scene), shapes(read('../components/Logo/Logo.jsx')));
});

test('the opening scene has the colours of the page behind it', () => {
  const html = read('../../index.html');
  const [, dark, light] = html.match(/dark \? '(#\w+)' : '(#\w+)'/);
  assert.deepEqual([...html.matchAll(/--ground: (#\w+)/g)].map((match) => match[1]), [light, dark]);
});

test('the logo flies from the middle of the screen to its place', () => {
  assert.equal(flightTo({ left: 600, top: 300, width: 104 }, { left: 20, top: 14, width: 26 }), 'translate(-580px, -286px) scale(0.25)');
});
