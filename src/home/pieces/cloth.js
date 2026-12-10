import * as THREE from 'three';
import { RIPPLE_COUNT, vsClothSource, fsClothSource } from '../../pages/clothSimulation/shader.js';
import { ExhibitModel } from '../gallery/ExhibitModel.js';

export function createCloth() {
  const ripples = Array.from({ length: RIPPLE_COUNT }, () => ({
    center: new THREE.Vector2(), time: 0, isActive: false,
  }));
  const material = new THREE.ShaderMaterial({
    vertexShader: vsClothSource, fragmentShader: fsClothSource, side: THREE.DoubleSide, transparent: true,
    uniforms: {
      uBigGrid: { value: 15 }, uLineThickness: { value: 0.05 }, uPointRadius: { value: 0.2 },
      uTime: { value: 0 }, ripples: { value: ripples },
    },
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9, 100, 100), material);
  const piece = new ExhibitModel(mesh, { name: 'Interactive Cloth' });
  piece.faceScreen = true;
  let time = 0;
  let next = 0;
  let count = 0;
  let lastRipple = -Infinity;
  let motion = true;

  function ripple(x, y) {
    const target = ripples[next];
    target.center.set(x, y);
    target.time = time - (motion ? 0 : 0.27);
    target.isActive = true;
    next = (next + 1) % ripples.length;
    count++;
    lastRipple = time;
    piece.dirty = true;
  }

  piece.pointer = (uv, action) => {
    if (!uv || (action === 'move' && (!motion || time - lastRipple < 0.062))) return;
    const hit = piece.hit(uv, mesh);
    if (hit?.uv) ripple(hit.uv.x, hit.uv.y);
  };
  piece.control = () => ripple(0.5, 0.5);
  piece.advance = (dt, state) => {
    motion = state.motion;
    if (!state.centered || !motion) return;
    time += dt;
    if (time - lastRipple > 2.6) ripple(0.24 + 0.52 * ((count * 0.618) % 1), 0.52);
    for (const wave of ripples) {
      if (wave.isActive && time - wave.time > 2) wave.isActive = false;
    }
    material.uniforms.uTime.value = time;
    piece.dirty = true;
  };
  piece.state = () => ({ ripples: count, time });
  return piece;
}
