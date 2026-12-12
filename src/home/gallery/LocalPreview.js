import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { openVideo } from '../project-media.js';
import { ExhibitModel } from './ExhibitModel.js';
import { ExhibitMedia } from './ExhibitMedia.js';

export const mediaTypes = 'image/*,video/*,.glb,.gltf';

export function fileKind(file) {
  if (/\.(glb|gltf)$/i.test(file.name)) return 'model';
  if (file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name)) return 'video';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name)) return 'image';
  return '';
}

export async function createFileExhibit(file, signal, onVideo) {
  const kind = fileKind(file);
  signal.throwIfAborted();
  if (kind === 'model') {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(url => {
      if (/^(data:|blob:)/.test(url)) return url;
      throw new Error('Choose a self-contained GLB or glTF file.');
    });
    const gltf = await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '');
    const layer = new ExhibitModel(gltf.scene, { name: file.name, spin: 0.15 }, gltf.animations);
    layer.kind = kind;
    return layer;
  }

  const url = URL.createObjectURL(file);
  try {
    const texture = kind === 'video' ? await openVideo(url, signal, onVideo, 'metadata') : await new THREE.TextureLoader().loadAsync(url);
    const layer = new ExhibitMedia(texture);
    texture.addEventListener('dispose', () => URL.revokeObjectURL(url), { once: true });
    return layer;
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}
