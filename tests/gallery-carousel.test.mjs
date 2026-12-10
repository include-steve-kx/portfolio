import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture } from 'three';
import { Carousel } from '../src/home/gallery/Carousel.js';
import { ExhibitMedia } from '../src/home/gallery/ExhibitMedia.js';

const nextTask = () => new Promise(resolve => setImmediate(resolve));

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
