import { createNavigationCue, galleryMuteKey, storedGalleryMute } from '../site/navigation-sound.js';

const tau = Math.PI * 2;

// Render once. The hum completes whole cycles over eight seconds, while
// independent, low-passed air on each side gives the room some width.
function roomTone(context) {
  const rate = 12000;
  const buffer = context.createBuffer(2, rate * 8, rate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  let airL = 0, airR = 0;
  for (let i = 0; i < buffer.length; i++) {
    const t = tau * i / rate;
    const hum = .018 * Math.sin(98 * t) + .009 * Math.sin(98.125 * t)
      + .011 * Math.sin(147 * t) + .005 * Math.sin(196.375 * t) + .003 * Math.sin(293.75 * t);
    const edge = Math.min(1, i / 600, (buffer.length - i) / 600);
    airL += .12 * (Math.random() - .5 - airL);
    airR += .12 * (Math.random() - .5 - airR);
    left[i] = hum + airL * .09 * edge;
    right[i] = hum + airR * .09 * edge;
  }
  return buffer;
}

// A short, damped switch click with a softer glass overtone.
function switchClick(context) {
  const rate = 24000;
  const buffer = context.createBuffer(1, rate * .18, rate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const strike = .14 * (Math.random() - .5) * Math.exp(-250 * t);
    const body = .11 * Math.sin(tau * (310 - 480 * t) * t) * Math.exp(-50 * t);
    const ring = .038 * Math.sin(tau * 1176 * t) * Math.exp(-32 * t);
    samples[i] = (strike + body + ring) * Math.min(1, t * 700);
  }
  return buffer;
}

export function createGallerySound(button) {
  const doc = button.ownerDocument;
  const win = doc.defaultView;
  const AudioContext = win.AudioContext || win.webkitAudioContext;
  if (!AudioContext) return;

  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let muted = storedGalleryMute(win) ?? false;
  let context, master, click, suspendTimer;
  let lastClick = -Infinity;

  function playing() {
    return !muted && context?.state === 'running';
  }

  function updateButton() {
    button.setAttribute('aria-pressed', String(!muted));
    button.title = muted ? 'Enable sound' : 'Mute sound';
  }

  function start() {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    const room = context.createBufferSource();
    room.buffer = roomTone(context);
    room.loop = true;
    room.connect(master);
    room.start();
    click = switchClick(context);
  }

  function wake() {
    if (muted || doc.hidden || listeners.signal.aborted) return false;
    clearTimeout(suspendTimer);
    try {
      if (!context) start();
      master.gain.setTargetAtTime(1, context.currentTime, .06);
      // A browser may keep the context suspended until a tap or keypress.
      context.resume().catch(() => {});
      return true;
    } catch {
      // Audio is optional. A blocked audio device must not stop the gallery.
      dispose();
      return false;
    }
  }

  function pause() {
    clearTimeout(suspendTimer);
    if (!context) return;
    master.gain.value = 0;
    context.suspend().catch(() => {});
  }

  function toggle() {
    muted = !muted;
    try { win.localStorage.setItem(galleryMuteKey, String(muted)); } catch { /* Session only. */ }
    updateButton();
    if (muted) {
      if (context) {
        master.gain.setTargetAtTime(0, context.currentTime, .008);
        suspendTimer = setTimeout(pause, 65);
      }
    } else wake();
  }

  function unlock(event) {
    if (playing() || button.contains(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    wake();
  }

  function restore() {
    muted = storedGalleryMute(win) ?? muted;
    updateButton();
    if (!context) return;
    if (muted) pause();
    else wake();
  }

  function projectChanged() {
    if (!playing() || doc.hidden || context.currentTime - lastClick < .075) return;
    lastClick = context.currentTime;
    // Keep a device failure out of the carousel's render loop.
    try {
      const source = context.createBufferSource();
      source.buffer = click;
      source.connect(master);
      source.start();
    } catch {
      dispose();
    }
  }

  function dispose() {
    if (listeners.signal.aborted) return;
    listeners.abort();
    clearTimeout(suspendTimer);
    context?.close().catch(() => {});
    button.hidden = true;
  }

  button.hidden = false;
  updateButton();
  button.addEventListener('click', toggle, options);
  // Capture the first visit's guide dismissal, even when it consumes the key.
  for (const type of ['pointerup', 'touchend', 'keydown', 'wheel']) {
    win.addEventListener(type, unlock, { ...options, capture: true, passive: true, once: type === 'wheel' });
  }
  win.addEventListener('pagehide', pause, options);
  win.addEventListener('pageshow', restore, options);
  win.addEventListener('storage', event => {
    if (event.key === galleryMuteKey || event.key === null) restore();
  }, options);
  doc.addEventListener('visibilitychange', () => doc.hidden ? pause() : restore(), options);
  if (win.navigator?.userActivation?.hasBeenActive) wake();

  return {
    projectChanged,
    resume: wake,
    playOpenCue() {
      if (!wake()) return;
      try {
        return createNavigationCue(context, master, 'open');
      } catch {
        dispose();
      }
    },
    dispose,
  };
}
