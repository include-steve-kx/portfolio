import assert from 'node:assert/strict';
import { test } from 'node:test';
import { configureProjectVideo } from '../src/site/project-video.js';
import { createTimelineImageCache } from '../src/work/timeline-image-cache.js';
import { storeImages } from '../src/work/image-pool.js';

test('a selected frame reuses its prefetch and evicted or disposed images stop loading', async t => {
  const requests = [];
  globalThis.Image = class {
    constructor() { requests.push(this); }
    removeAttribute(name) { delete this[name]; }
  };
  t.after(() => { delete globalThis.Image; });

  const cache = createTimelineImageCache();
  const prefetched = cache.load('first', '/first.webp', 'low');
  assert.equal(cache.load('first', '/first.webp', 'high'), prefetched);
  assert.equal(requests[0].fetchPriority, 'high');
  requests[0].onload();
  assert.equal(await prefetched, requests[0]);

  const evicted = cache.load('evicted', '/evicted.webp');
  for (let index = 0; index < 5; index++) cache.load(`frame-${index}`, `/frame-${index}.webp`);
  await assert.rejects(evicted, { name: 'AbortError' });
  assert.equal(requests[1].src, undefined);

  let provideSource;
  const deferred = cache.load('local', () => new Promise(resolve => { provideSource = resolve; }));
  const lastImage = requests.at(-1);
  await Promise.resolve();
  cache.clear();
  provideSource('blob:local');
  await assert.rejects(deferred, { name: 'AbortError' });
  assert.equal(lastImage.src, undefined);
});

test('detail clips retain native pause and release disconnected observer targets', async t => {
  const listeners = new Map();
  let observer;
  globalThis.document = {
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); },
  };
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.report = entry => callback([entry]); observer = this; }
    observe() { this.observations = (this.observations || 0) + 1; }
    unobserve(target) { this.released = target; }
    disconnect() { this.disconnected = true; }
  };
  t.after(() => { delete globalThis.document; delete globalThis.IntersectionObserver; });

  const video = {
    get src() { return 'demo.mp4'; },
    set src(_value) { assert.fail('hydrating a video must not restart the HTML media request'); },
    isConnected: true,
    paused: true,
    plays: 0,
    setAttribute() {},
    play() { this.paused = false; this.plays++; return Promise.resolve(); },
    pause() { this.paused = true; },
  };
  configureProjectVideo(video, 'demo.mp4');
  configureProjectVideo(video, 'demo.mp4');
  assert.equal(observer.observations, 1);
  assert.equal(video.muted && video.playsInline && video.controls, true);
  observer.report({ target: video, intersectionRatio: 0.5 });
  assert.equal(video.plays, 1);

  video.pause();
  document.hidden = true;
  listeners.get('visibilitychange')();
  document.hidden = false;
  listeners.get('visibilitychange')();
  assert.equal(video.plays, 1);

  await video.play();
  video.isConnected = false;
  observer.report({ target: video, intersectionRatio: 0 });
  assert.equal(video.paused, true);
  assert.equal(observer.released, video);
  assert.equal(observer.disconnected, true);
  assert.equal(listeners.has('visibilitychange'), false);
  assert.doesNotThrow(() => observer.report({ target: video, intersectionRatio: 0 }));
});

test('a failed image batch aborts before replacing any stored image', async t => {
  const committed = new Map([['existing', 'previous image']]);
  let writeCount = 0;
  let abortCount = 0;
  const db = {
    transaction() {
      writeCount++;
      let aborted = false;
      const staged = new Map();
      const transaction = {
        abort() { aborted = true; abortCount++; },
        objectStore() {
          return { put(value, id) {
            if (!id) throw new DOMException('Invalid image key', 'DataError');
            staged.set(id, value);
          } };
        },
      };
      queueMicrotask(() => {
        if (aborted) return;
        for (const [id, image] of staged) committed.set(id, image);
        transaction.oncomplete();
      });
      return transaction;
    },
  };
  globalThis.indexedDB = {
    open() {
      const request = { result: db };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  t.after(() => { delete globalThis.indexedDB; });

  await assert.rejects(storeImages([['existing', 'replacement'], [undefined, 'invalid']]), { name: 'DataError' });
  assert.equal(writeCount, 1);
  assert.equal(abortCount, 1);
  assert.deepEqual([...committed], [['existing', 'previous image']]);
  await storeImages([['existing', 'replacement'], ['added', 'new image']]);
  assert.equal(writeCount, 2);
  assert.deepEqual([...committed], [['existing', 'replacement'], ['added', 'new image']]);
});
