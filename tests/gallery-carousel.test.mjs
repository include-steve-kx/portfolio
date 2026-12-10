import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture } from 'three';
import { Carousel } from '../src/home/gallery/Carousel.js';
import { ExhibitMedia } from '../src/home/gallery/ExhibitMedia.js';

const nextTask = () => new Promise(resolve => setImmediate(resolve));

test('only the settled exhibit loads a recording and leaving cancels a pending load', async () => {
  const entries = ['First', 'Second', 'Third'].map(title => ({ title }));
  const requests = [];
  const carousel = new Carousel(entries, async entry => new ExhibitMedia(new Texture(), {
    loadRecording: signal => new Promise((resolve, reject) => {
      requests.push({ entry, signal, resolve });
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
  }), {
    createSlotFrame: () => ({
      add(layer) { this.layer = layer; return layer; },
      applyMediaView() {},
      update() {},
      dispose() { this.layer?.dispose(); }
    }),
  });
  const video = {
    paused: true,
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    removeAttribute() {},
    load() {},
  };
  const recording = new Texture(video);
  recording.isVideoTexture = true;
  try {
    carousel.setList(entries, entries[0]);
    await nextTask();
    carousel.update(0);
    assert.deepEqual(requests.map(({ entry }) => entry), [entries[0]]);

    carousel.step(1);
    carousel.update(0.05, 0.08);
    assert.equal(requests.length, 1);
    carousel.update(0.05, 0.22);
    await nextTask();
    assert.equal(requests[0].signal.aborted, true);
    assert.deepEqual(requests.map(({ entry }) => entry), entries.slice(0, 2));

    requests[1].resolve(recording);
    await nextTask();
    assert.equal(carousel.currentSlot.layer.kind, 'video');
    assert.equal(video.paused, false);

    carousel.step(-1);
    carousel.update(0.05, 0.3);
    assert.equal(video.paused, true);
    assert.equal(requests[2].entry, entries[0]);
  } finally {
    carousel.dispose();
    await nextTask();
  }
  assert.equal(requests.at(-1).signal.aborted, true);
});
