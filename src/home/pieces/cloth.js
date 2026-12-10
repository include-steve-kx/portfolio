import * as THREE from 'three';
import { RIPPLE_COUNT, vsClothSource, fsClothSource } from '../../pages/clothSimulation/shader.js';
import { ExhibitModel } from '../gallery/ExhibitModel.js';

// The gallery keeps the cloth face-on. Give the depth waves a vertical component
// so their movement also reads in the front view.
const galleryClothVertex = vsClothSource
  .replace('uniform vec2 uMouse;', 'uniform vec2 uHoverPosition; uniform float uHoverAmount;')
  .replace('float uMaxZOffset = 0.75;', 'float uMaxZOffset = 1.8;')
  .replace('float uThickness = 0.05;', 'float uThickness = 0.075;')
  .replace('pos.z -= zOffset;', `
    vec2 cursor = uv - uHoverPosition;
    float lift = uHoverAmount * exp(-30.0 * dot(cursor, cursor));
    float wave = min(zOffset, 0.22);
    float edge = smoothstep(0.0, 0.16, min(uv.y, 1.0 - uv.y));
    pos.z -= wave + 0.1 * lift;
    pos.y += (0.54 * wave + 0.115 * lift) * edge;
  `);
const galleryClothFragment = 'uniform float uExhibitLight;\n' + fsClothSource
  .replace('vec4(color, alpha)', 'vec4(color * uExhibitLight, alpha)');

export function createCloth() {
  const ripples = Array.from({ length: RIPPLE_COUNT }, () => ({
    center: new THREE.Vector2(), time: 0, isActive: false,
  }));
  const hoverPosition = { value: new THREE.Vector2(0.5, 0.5) };
  const hoverAmount = { value: 0 };
  const material = new THREE.ShaderMaterial({
    vertexShader: galleryClothVertex, fragmentShader: galleryClothFragment, side: THREE.DoubleSide, transparent: true,
    uniforms: {
      uBigGrid: { value: 15 }, uLineThickness: { value: 0.05 }, uPointRadius: { value: 0.2 },
      uTime: { value: 0 }, ripples: { value: ripples },
      uHoverPosition: hoverPosition, uHoverAmount: hoverAmount,
      uExhibitLight: { value: 1 },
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
  let hovered = false;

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
    if (action === 'move') {
      hovered = Boolean(uv);
      if (!uv || !motion) return;
      hoverPosition.value.set(uv.x, uv.y);
      if (time - lastRipple < 0.045) return;
    }
    if (uv) ripple(uv.x, uv.y);
  };
  piece.control = () => ripple(0.5, 0.5);
  piece.advance = (dt, state) => {
    motion = state.motion;
    const target = state.centered && hovered && motion ? 1 : 0;
    const nextAmount = motion ? THREE.MathUtils.damp(hoverAmount.value, target, 19, dt) : 0;
    const amount = Math.abs(nextAmount - target) < 0.001 ? target : nextAmount;
    if (amount !== hoverAmount.value) {
      hoverAmount.value = amount;
      piece.dirty = true;
    }
    if (!state.centered || !motion) return;
    time += dt;
    if (!hovered && time - lastRipple > 2.6) ripple(0.24 + 0.52 * ((count * 0.618) % 1), 0.52);
    for (const wave of ripples) {
      if (wave.isActive && time - wave.time > 2) wave.isActive = false;
    }
    material.uniforms.uTime.value = time;
    piece.dirty = true;
  };
  piece.state = () => ({ ripples: count, time, hover: hoverAmount.value });
  return piece;
}
