import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createGallerySound } from '../src/home/gallery-sound.js';
import { navigateWithCue, playReturnCue } from '../src/site/navigation-sound.js';

function gallery(storage = new Map()) {
  const win = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  const doc = Object.assign(new EventTarget(), { defaultView: win, hidden: false });
  const button = Object.assign(new EventTarget(), {
    ownerDocument: doc, hidden: true, contains: target => target === button,
    setAttribute(name, value) { this[name] = value; },
  });
  const contexts = [], sources = [];
  win.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  win.AudioContext = class extends EventTarget {
    constructor() {
      super();
      contexts.push(this);
      this.state = 'suspended';
      this.currentTime = 0;
    }
    createBuffer(count, length, sampleRate) {
      const channels = Array.from({ length: count }, () => new Float32Array(length));
      return { length, sampleRate, getChannelData: i => channels[i] };
    }
    createGain() { return { gain: { setTargetAtTime() {} }, connect() {} }; }
    createBufferSource() {
      return Object.assign(new EventTarget(), { connect() {}, start() { sources.push(this); } });
    }
    async change(state) { this.state = state; this.dispatchEvent(new Event('statechange')); }
    resume() { return this.change('running'); }
    suspend() { return this.change('suspended'); }
    close() { return this.change('closed'); }
  };
  return { win, doc, button, contexts, sources };
}

test('one room loop starts on interaction and fast project changes reuse a bounded cue', () => {
  const { button, contexts, sources, win } = gallery();
  const sound = createGallerySound(button);
  assert.equal(button['aria-pressed'], 'true', 'sound is on before playback permission');
  sound.projectChanged();
  assert.equal(contexts.length, 0);
  win.dispatchEvent(new Event('keydown'));
  win.dispatchEvent(new Event('pointerup'));
  assert.equal(button['aria-pressed'], 'true');
  assert.equal(contexts.length, 1);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].loop, true);
  sound.projectChanged();
  sound.projectChanged();
  assert.equal(sources.length, 2);
  contexts[0].currentTime += .2;
  sound.projectChanged();
  assert.equal(sources.length, 3);
  assert.equal(sources[1].buffer, sources[2].buffer);
  for (const { buffer } of sources.slice(0, 2)) {
    const samples = buffer.getChannelData(0);
    assert.ok(samples.every(x => Math.abs(x) < .3), 'finite samples with headroom for overlapping sounds');
    assert.ok(samples.some(x => Math.abs(x) > .01), 'audible signal');
    assert.ok(Math.abs(samples[0] - samples.at(-1)) < .005, 'no abrupt step at the boundary');
  }
  contexts[0].createBufferSource = () => { throw new Error('Audio device lost'); };
  contexts[0].currentTime += .2;
  sound.projectChanged();
  assert.equal(button.hidden, true);
  assert.equal(contexts[0].state, 'closed');
});

test('leaving and returning pauses and resumes the same loop, and mute survives a fresh page', async () => {
  const storage = new Map();
  const { win, button, contexts, sources, doc } = gallery(storage);
  const sound = createGallerySound(button);
  button.dispatchEvent(new Event('click'));
  assert.equal(button['aria-pressed'], 'false', 'the first click can mute before audio starts');
  win.dispatchEvent(new Event('pointerup'));
  assert.equal(contexts.length, 0);
  button.dispatchEvent(new Event('click'));
  win.dispatchEvent(new Event('pagehide'));
  assert.equal(contexts[0].state, 'suspended');
  win.dispatchEvent(new Event('pageshow'));
  assert.equal(contexts[0].state, 'running');
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  sound.projectChanged();
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(sources.length, 1);
  button.dispatchEvent(new Event('click'));
  sound.projectChanged();
  await once(contexts[0], 'statechange');
  assert.equal(contexts[0].state, 'suspended');
  assert.equal(sources.length, 1);
  sound.dispose();

  const next = gallery(storage);
  const restored = createGallerySound(next.button);
  restored.resume();
  next.win.dispatchEvent(new Event('touchend'));
  assert.equal(next.contexts.length, 0);
  next.button.dispatchEvent(new Event('click'));
  assert.equal(next.contexts[0].state, 'running');
  restored.dispose();
});

test('playing a navigation cue preserves modified clicks and follows the plain link once', () => {
  const storage = new Map();
  const { win, button, sources, contexts } = gallery(storage);
  const sound = createGallerySound(button);
  const click = modifiers => Object.assign(new Event('click', { cancelable: true }), { button: 0, ...modifiers });
  let opened = 0;
  const open = () => opened++;
  assert.equal(navigateWithCue(click({ metaKey: true }), sound.playOpenCue, open), false);
  assert.equal(sources.length, 0);
  const plain = click();
  assert.equal(navigateWithCue(plain, sound.playOpenCue, open), true);
  assert.equal(plain.defaultPrevented, true);
  assert.equal(opened, 0);
  const openCue = sources.at(-1);
  assert.equal(openCue.buffer.length / openCue.buffer.sampleRate, .1);
  navigateWithCue(click(), sound.playOpenCue, open);
  assert.equal(sources.at(-1), openCue);
  openCue.dispatchEvent(new Event('ended'));
  assert.equal(opened, 1);
  button.dispatchEvent(new Event('click'));
  const muted = click();
  assert.equal(navigateWithCue(muted, () => playReturnCue(win), open), false);
  assert.equal(muted.defaultPrevented, false);
  assert.equal(contexts.length, 1);
  sound.dispose();

  const returning = gallery();
  let returned = 0;
  navigateWithCue(click(), () => playReturnCue(returning.win), () => returned++);
  const returnCue = returning.sources[0];
  assert.notDeepEqual(openCue.buffer.getChannelData(0), returnCue.buffer.getChannelData(0));
  returnCue.dispatchEvent(new Event('ended'));
  assert.equal(returned, 1);
  assert.equal(returning.contexts[0].state, 'closed');
});

test('a browser with no audio device still has a working gallery', () => {
  const { button, win } = gallery();
  win.AudioContext = class { constructor() { throw new Error('No audio device'); } };
  const sound = createGallerySound(button);
  win.dispatchEvent(new Event('pointerup'));
  sound.projectChanged();
  assert.equal(button.hidden, true);
});
