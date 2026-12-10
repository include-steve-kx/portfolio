import * as THREE from 'three';
import { ExhibitMedia } from './gallery/ExhibitMedia.js';

const base = import.meta.env.BASE_URL;
const liveFactories = {
  dora: async () => (await import('./pieces/dora.js')).createDora(base),
  clothSimulation: async () => (await import('./pieces/cloth.js')).createCloth(),
  comicBook: async () => (await import('./pieces/comic.js')).createComic(base),
  reer: async () => (await import('./pieces/reer.js')).createReer(),
};

const keyedRecordings = new Set(['bufferJS', 'warpedReality']);

export function openVideo(url, signal, onVideo) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const video = document.createElement('video');
    video.muted = video.defaultMuted = true;
    video.playsInline = video.loop = true;
    video.preload = 'auto';

    function clean() {
      signal.removeEventListener('abort', abort);
      video.removeEventListener('loadeddata', ready);
      video.removeEventListener('error', error);
    }
    function ready() {
      clean();
      const texture = new THREE.VideoTexture(video);
      texture.needsUpdate = true;
      resolve(texture);
    }
    function fail(reason) {
      clean();
      video.pause();
      video.removeAttribute('src');
      video.load();
      reject(reason);
    }
    function abort() { fail(signal.reason); }
    function error() { fail(new Error('The project recording could not load.')); }

    signal.addEventListener('abort', abort, { once: true });
    video.addEventListener('loadeddata', ready, { once: true });
    video.addEventListener('error', error, { once: true });
    video.src = url;
    // Safari can wait for playback before decoding the first frame.
    onVideo?.(video);
  });
}

export async function createProjectExhibit(entry, signal) {
  if (entry.interactive) {
    try {
      return await liveFactories[entry.id]();
    } catch (error) {
      signal.throwIfAborted();
      console.warn(entry.title + ': live scene could not load.', error);
    }
  }
  const keyThreshold = keyedRecordings.has(entry.id) ? 0.029 : 0;
  const loadRecording = !entry.interactive && entry.video ? (signal, onVideo) => openVideo(base + entry.video, signal, onVideo) : null;
  try {
    const poster = await new THREE.TextureLoader().loadAsync(base + (entry.image || `lab-previews/${entry.id}.jpg`));
    return new ExhibitMedia(poster, { keyThreshold, loadRecording });
  } catch (error) {
    if (!loadRecording) throw error;
    signal.throwIfAborted();
    return new ExhibitMedia(await loadRecording(signal), { keyThreshold });
  }
}
