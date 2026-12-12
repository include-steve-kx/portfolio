import * as THREE from 'three';
import { assetUrl } from '../site/paths.js';
import { configureInlineLoop } from '../site/project-video.js';
import { ExhibitMedia } from './gallery/ExhibitMedia.js';
import posterFrames from './gallery/poster-frames.json';
import postersUrl from './gallery/posters.webp';

const liveFactories = {
  dora: async signal => (await import('./pieces/dora.js')).createDora(signal),
  clothSimulation: async () => (await import('./pieces/cloth.js')).createCloth(),
  comicBook: async () => (await import('./pieces/comic.js')).createComic(),
  reer: async () => (await import('./pieces/reer.js')).createReer(),
};

const keyedRecordings = new Set(['bufferJS', 'warpedReality']);
const galleryRecordings = {
  aer0lith: 'gallery/recordings/aer0lith.mp4',
  cyberia: 'gallery/recordings/cyberia.mp4',
};

function exhibitOptions(entry) {
  const path = galleryRecordings[entry.id] ?? entry.video;
  return {
    keyThreshold: keyedRecordings.has(entry.id) ? 0.029 : 0,
    loadRecording: !entry.interactive && path ? (signal, onVideo, preload) => openVideo(assetUrl(path), signal, onVideo, preload) : null,
  };
}

export async function loadProjectPosters() {
  const texture = await new THREE.TextureLoader().loadAsync(postersUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

export function createProjectPoster(entry, texture) {
  const frame = posterFrames[entry.id];
  if (!texture || !frame) return null;
  const [left, top, width, height] = frame;
  const { width: sheetWidth, height: sheetHeight } = texture.image;
  return new ExhibitMedia(texture, {
    ...exhibitOptions(entry),
    region: {
      aspect: width / height,
      // Sample inside the edge texels and flip the image's top-down coordinates for WebGL.
      left: (left + 0.5) / sheetWidth,
      bottom: 1 - (top + height - 0.5) / sheetHeight,
      width: (width - 1) / sheetWidth,
      height: (height - 1) / sheetHeight,
      transparent: Boolean(entry.interactive),
    },
  });
}

export function openVideo(url, signal, onVideo, preload = 'auto') {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const video = document.createElement('video');
    configureInlineLoop(video, preload);
    video.crossOrigin = 'anonymous';

    function clean() {
      signal.removeEventListener('abort', abort);
      video.removeEventListener('loadeddata', ready);
      video.removeEventListener('playing', ready);
      video.removeEventListener('error', error);
    }
    function ready() {
      if (video.readyState < video.HAVE_CURRENT_DATA || !video.videoWidth) return;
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
    video.addEventListener('loadeddata', ready);
    video.addEventListener('playing', ready);
    video.addEventListener('error', error, { once: true });
    try {
      video.src = url;
      // Safari can wait for playback before decoding the first frame.
      onVideo?.(video);
    } catch (error) {
      fail(error);
    }
  });
}

export async function createProjectExhibit(entry, signal, poster, onVideo) {
  signal.throwIfAborted();
  if (entry.interactive) {
    try {
      return await liveFactories[entry.id](signal);
    } catch (error) {
      signal.throwIfAborted();
      if (poster) throw error;
      console.warn(entry.title + ': live scene could not load.', error);
    }
  }
  const { keyThreshold, loadRecording } = exhibitOptions(entry);
  try {
    const poster = await new THREE.TextureLoader().loadAsync(assetUrl(entry.image || `lab-previews/${entry.id}.jpg`));
    return new ExhibitMedia(poster, { keyThreshold, loadRecording });
  } catch (error) {
    if (!loadRecording) throw error;
    signal.throwIfAborted();
    return new ExhibitMedia(await loadRecording(signal, onVideo, 'metadata'), { keyThreshold });
  }
}
