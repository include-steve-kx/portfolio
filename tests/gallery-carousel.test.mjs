import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture } from 'three';
import { Carousel } from '../src/home/gallery/Carousel.js';
import { ExhibitMedia } from '../src/home/gallery/ExhibitMedia.js';
import { ScrollGestures } from '../src/home/gallery/Gestures.js';

const nextTask = () => new Promise(resolve => setImmediate(resolve));

function wheelInput({ settle = true } = {}) {
  const canvas = new EventTarget();
  const wheelTarget = new EventTarget();
  const entries = Array.from({ length: 7 }, (_, id) => ({ id }));
  const carousel = new Carousel(entries, async () => ({}), {
    createSlotFrame: () => ({ add: layer => layer, update() {}, dispose() {} }),
  });
  carousel.setList(entries, entries[4]);
  const gestures = new ScrollGestures(canvas, carousel, { wheelTarget });
  let time = 1000;
  function wheel(deltaY, interval = 16, deltaMode = 0) {
    time += interval;
    const event = Object.assign(new Event('wheel', { cancelable: true }), { deltaY, deltaX: 0, deltaMode });
    Object.defineProperty(event, 'timeStamp', { value: time });
    wheelTarget.dispatchEvent(event);
  }
  if (settle) {
    for (const delta of [5, 18, 65, 90, 54, 38, 25, 12]) wheel(delta);
    assert.equal(carousel.target, 5);
    carousel.update(0.05, 0.13);
    assert.ok(carousel.pos > 4.5 && carousel.pos < 5);
  }
  return { carousel, wheel, gestures };
}

test('fresh light trackpad movement resumes after the preceding flick starts settling', () => {
  for (const next of [5, -3]) {
    const { carousel, wheel, gestures } = wheelInput();
    try {
      for (const delta of [10, 7, 4, 3]) wheel(delta);
      assert.equal(carousel.target, 5, 'decaying momentum leaves the landing alone');
      const displayed = carousel.pos;
      wheel(next);
      assert.equal(carousel.vel, 0);
      assert.ok(Math.abs(carousel.target - (displayed + next / 420)) < 1e-8);
    } finally {
      gestures.dispose();
      carousel.dispose();
    }
  }
});

test('momentum damping expires even if light events keep arriving', () => {
  const { carousel, wheel, gestures } = wheelInput();
  try {
    for (let i = 0; i < 7; i++) wheel(2, 30);
    assert.equal(carousel.target, 5);
    wheel(2, 30);
    assert.equal(carousel.target, carousel.pos + 2 / 420);
  } finally {
    gestures.dispose();
    carousel.dispose();
  }
});

test('large trackpad pixels interrupt a landing without banking another project or its velocity', () => {
  const { carousel, wheel, gestures } = wheelInput();
  try {
    const displayed = carousel.pos;
    assert.ok(carousel.vel > 0);
    wheel(92, 250);
    assert.equal(carousel.target, displayed + 92 / 420);
    assert.equal(carousel.vel, 0);
    for (const delta of [80, 59, 42, 29, 12]) {
      wheel(delta);
      carousel.update(1 / 60);
    }
    assert.equal(carousel.target, 5);
    assert.equal(carousel.mode, 'settle');
    carousel.update(1 / 60);
    wheel(-50);
    assert.ok(carousel.target < carousel.pos);
    const before = carousel.pos;
    carousel.update(1 / 60);
    assert.ok(carousel.pos < before);
  } finally {
    gestures.dispose();
    carousel.dispose();
  }
});

test('line-mode mouse notches move one project per click', () => {
  const { carousel, wheel, gestures } = wheelInput({ settle: false });
  try {
    wheel(3, 16, 1);
    assert.equal(carousel.target, 5);
    wheel(3, 40, 1);
    assert.equal(carousel.target, 6);
    carousel.update(0.05, 0.14);
    const displayed = carousel.pos;
    wheel(-3, 16, 1);
    assert.equal(carousel.target, Math.ceil(displayed) - 1);
    assert.equal(carousel.vel, 0);
  } finally {
    gestures.dispose();
    carousel.dispose();
  }
});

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
    carousel.release({ origin: 0, goal: 1, dir: 1, vel: 2, fromTouch: true });
    assert.equal(carousel.pos, beforeRelease);
    carousel.update(0.05, 0.8);
    assert.ok(carousel.pos > beforeRelease && carousel.pos < 0.6, 'the first frame of the glide stays visible');
    for (let i = 0; i < 60; i++) {
      const previous = carousel.pos;
      carousel.update(1 / 60);
      assert.ok(carousel.pos >= previous && carousel.pos <= 1, 'arrives without overshooting');
    }
    assert.equal(carousel.pos, 1);
  } finally {
    carousel.dispose();
    await nextTask();
  }
});

test('long and fast phone swipes can pass more than one exhibit', async () => {
  const entries = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];
  const carousel = new Carousel(entries, async () => ({}), {
    createSlotFrame: () => ({ add: layer => layer, update() {}, dispose() {} }),
  });
  const surface = Object.assign(new EventTarget(), { clientWidth: 375, clientHeight: 628 });
  const gestures = new ScrollGestures(surface, carousel);
  function touch(type, x, timeStamp, pointerId = 1) {
    const event = Object.assign(new Event(type), { pointerId, pointerType: 'touch', clientX: x, clientY: 315 });
    Object.defineProperty(event, 'timeStamp', { value: timeStamp });
    surface.dispatchEvent(event);
  }
  try {
    carousel.setList(entries, entries[0]);
    await nextTask();
    touch('pointerdown', 325, 100);
    touch('pointermove', 205, 300);
    touch('pointermove', 50, 550);
    carousel.update(1 / 60);
    touch('pointerup', 50, 700);
    assert.equal(carousel.target, 2);
    assert.equal(carousel.mode, 'settle');

    carousel.setList(entries, entries[2]);
    touch('pointerdown', 40, 800);
    touch('lostpointercapture', 40, 810);
    touch('pointerdown', 50, 900, 2);
    touch('pointermove', 100, 940, 2);
    touch('pointermove', 165, 980, 2);
    touch('pointerup', 165, 985, 2);
    assert.equal(carousel.target, 0, 'a faster flick crosses two exhibits in the other direction');
    assert.equal(carousel.mode, 'settle');
  } finally {
    gestures.dispose();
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

test('Safari can start a recording before the first frame and retry when playback needs a tap', async () => {
  const entry = { id: 'bufferJS' };
  const texture = makeRecording();
  const video = texture.image;
  const reports = [];
  let allowed = false;
  let firstFrame;
  video.play = () => {
    video.plays++;
    if (!allowed) return Promise.reject(new DOMException('Playback requires a tap', 'NotAllowedError'));
    video.paused = false;
    firstFrame(texture);
    return Promise.resolve();
  };
  const carousel = new Carousel([entry], async () => new ExhibitMedia(new Texture(), {
    keyThreshold: 0.029,
    loadRecording: (signal, onVideo) => new Promise(resolve => {
      firstFrame = resolve;
      onVideo(video);
    }),
  }), {
    createSlotFrame: () => ({
      add(layer) { this.layer = layer; return layer; },
      applyMediaView() {}, update() {},
      dispose() { this.layer.dispose(); },
    }),
    onPlaybackBlocked: blocked => reports.push(blocked),
  });
  try {
    carousel.setList([entry], entry);
    await nextTask();
    assert.equal(video.plays, 1);
    assert.deepEqual(reports, [true]);
    const { layer } = carousel.currentSlot;
    assert.equal(layer.kind, 'image');
    assert.equal(layer.blackKey.value.x, 0.029, 'the waiting poster is keyed too');

    allowed = true;
    carousel.retryPlayback();
    await nextTask();
    assert.equal(layer.kind, 'video');
    assert.equal(layer.blackKey.value.x, 0.029);
    assert.equal(video.paused, false);
    assert.deepEqual(reports, [true, false]);
  } finally {
    carousel.dispose();
    await nextTask();
  }
});

test('a video without a poster can start before its first frame', async () => {
  const entry = { id: 'recording' };
  const texture = makeRecording();
  const video = texture.image;
  let firstFrame;
  video.play = () => {
    video.paused = false;
    video.plays++;
    firstFrame();
    return Promise.resolve();
  };
  const carousel = new Carousel([entry], async (_entry, _signal, _poster, onVideo) => {
    await new Promise(resolve => {
      firstFrame = resolve;
      onVideo(video);
    });
    return new ExhibitMedia(texture);
  }, {
    createSlotFrame: () => ({
      add(layer) { this.layer = layer; return layer; },
      dispose() { this.layer?.dispose(); },
    }),
  });
  try {
    carousel.setList([entry], entry);
    await nextTask();
    assert.equal(carousel.currentSlot.layer.kind, 'video');
    assert.equal(carousel.currentSlot.pendingVideo, null);
    assert.equal(video.plays, 1);
  } finally {
    carousel.dispose();
  }
});

test('monitor redraws follow the texture revision without a second video frame listener', () => {
  const texture = makeRecording();
  texture.image.requestVideoFrameCallback = () => assert.fail('VideoTexture already listens for frames');
  const media = new ExhibitMedia(texture);
  try {
    assert.equal(media.needsUpdate(), true);
    media.dirty = false;
    assert.equal(media.needsUpdate(), false);
    texture.needsUpdate = true;
    assert.equal(media.needsUpdate(), true);
    assert.equal(media.needsUpdate(), false);
  } finally {
    media.dispose();
  }
});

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

test('gallery posters are visible immediately and live media replaces them without disposing the shared texture', async () => {
  const entries = ['first', 'second', 'third', 'fourth'];
  const atlas = new Texture();
  let disposed = false;
  atlas.addEventListener('dispose', () => { disposed = true; });
  const pending = new Map();
  const carousel = new Carousel(entries, entry => new Promise(resolve => { pending.set(entry, resolve); }), {
    createPoster: () => new ExhibitMedia(atlas, { region: {} }),
    createSlotFrame: () => ({
      layer: null,
      add(layer) { this.layer?.dispose(); this.layer = layer; return layer; },
      update() {},
      dispose() { this.layer?.dispose(); },
    }),
  });
  try {
    carousel.setList(entries, entries[1]);
    const posters = carousel.visiblePositions();
    assert.equal(posters.length, 3);
    assert.ok(posters.every(({ slot }) => slot.layer.kind === 'image' && slot.layer.texture === atlas));
    const live = { kind: 'live', dispose() {} };
    pending.get(entries[2])(live);
    await nextTask();
    assert.equal(carousel.slots.get(entries[2]).layer, live);
    assert.equal(disposed, false);
  } finally {
    carousel.dispose();
  }
  assert.equal(disposed, false);
});

test('a single approaching recording warms without playing and a reversal cancels it', async () => {
  const entries = Array.from({ length: 7 }, (_, id) => ({ id }));
  const requests = new Map();
  const atlas = new Texture();
  const carousel = new Carousel(entries, () => { assert.fail('posters start their own recordings'); }, {
    lookAhead: true,
    createPoster: entry => new ExhibitMedia(atlas, {
      region: {},
      loadRecording(signal, onVideo, preload) {
        return new Promise((resolve, reject) => {
          const video = makeRecording().image;
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
          requests.set(entry.id, { video, preload, signal });
          onVideo(video);
        });
      },
    }),
    createSlotFrame: () => ({
      add(layer) { this.layer = layer; return layer; },
      update() {},
      dispose() { this.layer.dispose(); },
    }),
  });
  try {
    carousel.setList(entries, entries[3]);
    assert.deepEqual([...requests.keys()], [3, 2, 4]);
    assert.ok([...requests.values()].every(({ video }) => !video.paused));
    carousel.grab();
    carousel.dragTo(3.4);
    carousel.update(1 / 60);
    const ahead = requests.get(5);
    assert.equal(ahead.preload, 'metadata');
    assert.equal(ahead.video.plays, 0);
    assert.equal(requests.has(6), false);

    carousel.dragTo(2.6);
    carousel.update(1 / 60);
    assert.equal(ahead.signal.aborted, true);
    assert.equal(requests.get(1).video.plays, 0);

    carousel.dragTo(2);
    for (let i = 0; i < 8; i++) carousel.update(1 / 60);
    assert.equal(requests.get(1).video.plays, 1);
    assert.equal(requests.get(1).signal.aborted, false);
    assert.equal(requests.get(4).video.paused, true);
  } finally {
    carousel.dispose();
    await nextTask();
  }
});
