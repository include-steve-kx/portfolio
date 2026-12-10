import assert from 'node:assert/strict';
import test from 'node:test';
import { GalleryLayout, projectPitch } from '../src/home/gallery/GalleryLayout.js';

test('the gallery halves the empty space between narrow and wide frames', () => {
  const original = 0.78;
  for (const [a, b] of [[0.08, 0.16], [0.24, 0.32]]) {
    assert.ok(Math.abs(projectPitch(original, a, b) - a - b - (original - a - b) / 2) < 1e-8);
  }
  assert.equal(projectPitch(original, 0.4, 0.6), 1);
});

test('neighboring projects stay in place when a wrapped carousel changes its center index', () => {
  const entries = [{ width: 0.14 }, { width: 0.3 }, { width: 0.22 }];
  const layout = new GalleryLayout(0.78, entry => entry.width);
  const carousel = { list: entries, pos: -0.500001, slots: new Map() };
  layout.update(carousel, 1 / 60);
  const previous = [layout.angle(-1 - carousel.pos), layout.angle(-carousel.pos)];
  carousel.pos = -0.499999;
  layout.update(carousel, 1 / 60);
  const next = [layout.angle(-1 - carousel.pos), layout.angle(-carousel.pos)];
  for (let i = 0; i < next.length; i++) assert.ok(Math.abs(previous[i] - next[i]) < 0.00001);
});
