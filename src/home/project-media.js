import * as THREE from 'three';
import { MediaLayer } from './halo/voxel/MediaLayer.js';

const base = import.meta.env.BASE_URL;
const liveFactories = {
  dora: async display => (await import('./pieces/dora.js')).createDora(base, display),
  clothSimulation: async display => (await import('./pieces/cloth.js')).createCloth(display),
  comicBook: async display => (await import('./pieces/comic.js')).createComic(base, display),
  reer: async display => (await import('./pieces/reer.js')).createReer(display),
};

const mapping = {
  'vertical-transit': { mode: 'plane', depth: 0.045, thickness: 2.6, gamma: 1.08 },
  'buffer-experiments': { mode: 'plane', depth: 0.16, thickness: 3 },
  'fieldframe': { mode: 'plane', depth: 0.16, thickness: 3 },
  'retarget-lab': { mode: 'plane', depth: 0.16, thickness: 3, intensity: 0.8 },
  'lookout-aerial': { mode: 'plane', depth: 0.16, thickness: 3 },
  aer0lith: { mode: 'extrude', falloff: 6, gamma: 0.84 },
  bufferJS: { mode: 'extrude', falloff: 10, gamma: 0.66, keyThreshold: 0.029 },
  warpedReality: { mode: 'relief', relief: 0.36, depth: 0.28, thickness: 2.4, keyThreshold: 0.029 },
};

export function openVideo(url, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const video = document.createElement('video');
    video.muted = video.defaultMuted = true;
    video.playsInline = video.loop = true;
    video.preload = 'auto';
    const timeout = setTimeout(() => fail(new Error('The project recording took too long to load.')), 8500);

    function clean() {
      clearTimeout(timeout);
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
  });
}

export async function createProjectLayer(entry, signal, display) {
  let fallback = false;
  if (entry.interactive) {
    try {
      return await liveFactories[entry.id](display);
    } catch (error) {
      signal.throwIfAborted();
      console.warn(entry.title + ': live scene could not load.', error);
      fallback = true;
    }
  }
  let texture;
  if (!entry.interactive && entry.video) {
    try {
      texture = await openVideo(base + entry.video, signal);
    } catch {
      signal.throwIfAborted();
      fallback = true;
    }
  }
  if (!texture) texture = await new THREE.TextureLoader().loadAsync(base + (entry.image || `lab-previews/${entry.id}.jpg`));
  texture.colorSpace = THREE.SRGBColorSpace;
  const profile = mapping[entry.id];
  const layer = new MediaLayer(texture, {
    name: entry.title, fit: 'contain', falloff: 5, ...profile,
    keyThreshold: texture.isVideoTexture ? profile?.keyThreshold || 0 : 0,
  });
  layer.kind = texture.isVideoTexture ? 'video' : 'image';
  layer.fallback = fallback;
  return layer;
}
