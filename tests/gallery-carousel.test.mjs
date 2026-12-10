import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture } from 'three';
import { Carousel } from '../src/home/gallery/Carousel.js';
import { ExhibitMedia } from '../src/home/gallery/ExhibitMedia.js';

const nextTask = () => new Promise(resolve => setImmediate(resolve));

test('a swipe keeps settling over frames with previews paused, even after a long frame', async () => {
  const entries = [{ id: 'first' }, { id: 'next' }, { id: 'last' }];
  const carousel = new Carousel(entries, async () => ({}), {
    createSlotFrame: () => ({ add: layer => layer, update() {}, dispose() {} }),
    motion: false,
  });
  try {
    carousel.setList(entries, entries[0]);
    await nextTask();
    carousel.grab();
    carousel.dragTo(1);
    carousel.update(1 / 60);
    const beforeRelease = carousel.pos;
    assert.ok(beforeRelease > 0 && beforeRelease < 0.5, 'a quick drag to the next exhibit leaves room to coast');
    carousel.release({ anchor: 0, goal: 1, dir: 1, vel: 2, fromTouch: true });
    assert.equal(carousel.pos, beforeRelease);
    carousel.update(0.05, 0.8);
    assert.ok(carousel.pos > beforeRelease && carousel.pos < 0.6, 'the first frame of the glide stays visible');
    for (let i = 0; i < 60; i++) {
      const previous = carousel.pos;
      carousel.update(1 / 60);
      assert.ok(carousel.pos >= previous && carousel.pos <= 1, 'arrives without overshooting');
    }
    assert.equal(carousel.pos, 1);

    carousel.setReducedMotion(true);
    carousel.grab();
    carousel.dragTo(1.4);
    carousel.update(1 / 60);
    const reducedStart = carousel.pos;
    carousel.release({ anchor: 1, goal: 1.7, dir: 1, fromTouch: true });
    assert.equal(carousel.pos, reducedStart, 'a deliberate swipe still glides briefly with Reduce Motion');
    for (let i = 0; i < 20; i++) carousel.update(1 / 60);
    assert.ok(carousel.pos > 1.99 && carousel.pos <= 2, 'the reduced-motion landing is shorter');

    carousel.setMotion(true);
    carousel.step(-1);
    assert.equal(carousel.pos, 1, 'discrete navigation honors Reduce Motion');
  } finally {
    carousel.dispose();
    await nextTask();
  }
});

function makeRecording() {
  const video = {
    paused: true,
    plays: 0,
    play() { this.paused = false; this.plays++; return Promise.resolve(); },
    pause() { this.paused = true; },
    removeAttribute() {},
    load() {},
  };
  const texture = new Texture(video);
  texture.isVideoTexture = true;
  return texture;
}

test('all visible recordings play and offscreen requests cancel', async () => {
  const entries = ['First', 'Second', 'Third', 'Fourth', 'Fifth'].map(title => ({ title }));
  const requests = new Map();
  const carousel = new Carousel(entries, async entry => new ExhibitMedia(new Texture(), {
    loadRecording: signal => new Promise((resolve, reject) => {
      requests.set(entry, { signal, resolve });
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
  }), {
    createSlotFrame: () => ({
      add(layer) { this.layer = layer; return layer; },
      applyMediaView() {},
      update() {},
      dispose() { this.layer?.dispose(); },
    }),
  });
  const playing = () => entries.filter(entry => {
    const video = carousel.slots.get(entry)?.layer?.video;
    return video && !video.paused;
  });
  const [first, second, third, fourth, fifth] = entries;
  const centeredRecording = makeRecording();
  try {
    carousel.setList(entries, second);
    await nextTask();
    assert.deepEqual(new Set(requests.keys()), new Set([first, second, third]));
    requests.get(second).resolve(centeredRecording);
    requests.get(third).resolve(makeRecording());
    await nextTask();
    assert.deepEqual(playing(), [second, third]);

    carousel.step(1);
    carousel.update(0.05, 0.3);
    await nextTask();
    assert.equal(requests.get(first).signal.aborted, true);
    assert.equal(requests.has(fifth), false);
    requests.get(fourth).resolve(makeRecording());
    await nextTask();
    assert.deepEqual(playing(), [second, third, fourth]);
    assert.equal(centeredRecording.image.plays, 1);

    carousel.step(1);
    carousel.update(0.05, 0.3);
    await nextTask();
    assert.equal(centeredRecording.image.paused, true);
    assert.deepEqual(playing(), [third, fourth]);

    carousel.setMotion(true, true);
    assert.deepEqual(playing(), []);
    assert.equal(requests.get(fifth).signal.aborted, true);
  } finally {
    carousel.dispose();
    await nextTask();
  }
});
