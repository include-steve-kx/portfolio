import * as THREE from 'three';
import { RIPPLE_COUNT, vsClothSource, fsClothSource } from '../../pages/clothSimulation/shader.js';
import { LiveScene } from '../halo/voxel/LiveScene.js';

export function createCloth(display) {
  const ripples = Array.from({ length: RIPPLE_COUNT }, () => ({
    center: new THREE.Vector2(), time: 0, isActive: false,
  }));
  // Light the space between threads and carry the displacement into the
  // fabric shading so a moving ripple reads on the 49-row display.
  const glass = display === 'glass';
  const vertexShader = glass ? vsClothSource : 'varying float vWave;\n' + vsClothSource
    .replace('float uMaxZOffset = 0.75;', 'float uMaxZOffset = 1.7;')
    .replace('pos.z -= zOffset;', 'vWave = zOffset; pos.z -= zOffset;');
  const fragmentShader = glass ? fsClothSource : 'varying float vWave;\n' + fsClothSource
    .replace('gl_FragColor = vec4(color, alpha);', `
      vec3 fabric = mix(vec3(0.045, 0.11, 0.19), vec3(0.38, 0.70, 0.95), alpha);
      fabric += vec3(0.11, 0.28, 0.44) * smoothstep(0.005, 0.084, vWave);
      gl_FragColor = vec4(fabric, 1.0);
    `);
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, side: THREE.DoubleSide, transparent: glass,
    uniforms: {
      uBigGrid: { value: 15 }, uLineThickness: { value: glass ? 0.05 : 0.075 }, uPointRadius: { value: 0.2 },
      uTime: { value: 0 }, ripples: { value: ripples },
    },
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9, 100, 100), material);
  const piece = new LiveScene(mesh, {
    name: 'Interactive Cloth', fill: 0.84, offset: new THREE.Vector3(0, 0, 1.0), thickness: 2.4, gain: 0.9,
  });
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
