import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { openVideo } from '../project-media.js';
import { ModelLayer } from './voxel/ModelLayer.js';
import { MediaLayer } from './voxel/MediaLayer.js';

export const mediaTypes = 'image/*,video/*,.glb,.gltf';

export function fileKind(file) {
  if (/\.(glb|gltf)$/i.test(file.name)) return 'model';
  if (file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name)) return 'video';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name)) return 'image';
  return '';
}

export async function createFileLayer(file, signal) {
  const kind = fileKind(file);
  signal.throwIfAborted();
  if (kind === 'model') {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(url => {
      if (/^(data:|blob:)/.test(url)) return url;
      throw new Error('Choose a self-contained GLB or glTF file.');
    });
    const gltf = await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '');
    const layer = new ModelLayer(gltf.scene, gltf.animations, { name: file.name, spin: 0.15 });
    layer.kind = kind;
    return layer;
  }

  const url = URL.createObjectURL(file);
  try {
    const texture = kind === 'video' ? await openVideo(url, signal) : await new THREE.TextureLoader().loadAsync(url);
    texture.colorSpace = THREE.SRGBColorSpace;
    const layer = new MediaLayer(texture, { name: file.name, mode: 'plane', depth: 0.12 });
    layer.kind = kind;
    texture.addEventListener('dispose', () => URL.revokeObjectURL(url), { once: true });
    return layer;
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export async function setDepthImage(file, layer) {
  const url = URL.createObjectURL(file);
  try {
    const texture = await new THREE.TextureLoader().loadAsync(url);
    if (layer._disposed) {
      texture.dispose();
      return;
    }
    layer.localDepthMap?.dispose();
    layer.localDepthMap = layer.opts.depthMap = texture;
    layer.opts.depthSource = 'map';
    layer.apply();
  } finally {
    URL.revokeObjectURL(url);
  }
}
