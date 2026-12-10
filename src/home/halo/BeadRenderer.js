import * as THREE from 'three';
import { HAZE, HAZE_GLSL } from './Haze.js';

/**
 * All 540,225 beads in one instanced draw call: a camera-facing disc per bead whose position comes from
 * gl_InstanceID + the exported jitter, and whose colour is a texelFetch into the VoxelFrame atlas.
 * No per-frame CPU work and no uploads - changing content never touches this object.
 *
 * Unlit diffusers keep their physical radius. Emitting beads can grow to a
 * pixel, with energy scaled by their projected area so they are visible at
 * long distances and on phone-sized displays.
 */
const VERT = /* glsl */`
${HAZE_GLSL}
uniform sampler2D uFrame;
uniform vec3 uGrid; uniform float uCols; uniform vec3 uOriginB; uniform float uPitch;
uniform float uRadius, uGain, uMinPx, uProjScale;
attribute vec3 aOff;
uniform float uHaze;
uniform vec4 uArc;                 // arc lattices: (r0, centre y (Blender), dTheta, centre column)
varying vec2 vUv; varying vec3 vCol; varying float vCover; varying vec3 vHaze;
void main() {
  int id = gl_InstanceID;
  int nx = int(uGrid.x), ny = int(uGrid.y), nz = int(uGrid.z), cols = int(uCols);
  int k = id % nz, j = (id / nz) % ny, i = id / (nz * ny);
#ifdef ARC
  // concentric rows around the arc centre; jitter along the arc (x), across it (y) and up (z)
  float R = uArc.x + float(j) * uPitch + aOff.y * 0.001, ang = (float(i) - uArc.w) * uArc.z, tx = aOff.x * 0.001;
  float sa = sin(ang), ca = cos(ang);
  vec3 b = vec3(R * sa + tx * ca, uArc.y + R * ca - tx * sa, uOriginB.z + float(k) * uPitch + aOff.z * 0.001);
#else
  vec3 b = uOriginB + vec3(float(i), float(j), float(k)) * uPitch + aOff * 0.001;
#endif
  vec4 mv = modelViewMatrix * vec4(b.x, b.z, -b.y, 1.0);
  vec3 c = texelFetch(uFrame, ivec2((j % cols) * nx + i, (j / cols) * nz + k), 0).rgb * uGain;
  float rpx = uRadius * uProjScale / max(-mv.z, 1e-3);
  float visible = smoothstep(0.003, 0.10, max(c.r, max(c.g, c.b)));
  float grow = mix(1.0, max(1.0, uMinPx / max(rpx, 1e-4)), visible);
  vCover = 1.0 / (grow * grow);
  vCol = c;
  // haze between the camera and this bead, once per bead (the walls behind get it per pixel)
  vec3 wp = (modelMatrix * vec4(b.x, b.z, -b.y, 1.0)).xyz - cameraPosition;
  float L = length(wp);
  vHaze = uHaze * hazeInscatter(cameraPosition, wp / L, L);
  vUv = position.xy;
  mv.xy += position.xy * uRadius * grow;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
uniform vec3 uSheen;
uniform float uXray;
varying vec2 vUv; varying vec3 vCol; varying float vCover; varying vec3 vHaze;
void main() {
  float d2 = dot(vUv, vUv);
  float r = sqrt(d2);
  float edge = 1.0 - smoothstep(1.0 - 2.0 * fwidth(r), 1.0, r);   // antialiased disc edge
  if (edge <= 0.0) discard;
  float dome = 0.8 + 0.2 * sqrt(max(0.0, 1.0 - d2));               // diffused bead, slightly brighter centre
  // unlit beads: a faint cold sheen with a small highlight, like the glossy beads in the Blender render
  vec3 sheen = uSheen * (0.6 + 1.4 * exp(-dot(vUv - vec2(-0.35, 0.4), vUv - vec2(-0.35, 0.4)) * 10.0));
  vec3 emission = vCol * dome * vCover;
  float visible = smoothstep(0.001, 0.08, max(emission.r, max(emission.g, emission.b)));
  gl_FragColor = vec4(mix(emission + sheen + vHaze, emission, uXray), edge * mix(1.0, 0.40 * visible, uXray));
}`;

export class BeadRenderer extends THREE.Mesh {
  constructor(lat, frame) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(lat.offsets, 3, false));
    g.instanceCount = lat.count;
    const uniforms = {
      uFrame: { value: frame.target.texture },
      uGrid: frame.shared.uGrid, uCols: frame.shared.uCols, uOriginB: frame.shared.uOriginB, uPitch: frame.shared.uPitch,
      uRadius: { value: lat.beadRadius || 0.02 }, uGain: { value: 30 }, uMinPx: { value: 1.0 }, uProjScale: { value: 1000 },
      uSheen: { value: new THREE.Color(0.003, 0.0045, 0.007) },
      uHaze: { value: 1 }, uXray: { value: 0 }, ...HAZE,
      uArc: { value: lat.arc ? new THREE.Vector4(lat.arc.r0, lat.arc.cy, lat.arc.dTheta, lat.arc.center) : new THREE.Vector4() },
    };
    const m = new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader: FRAG,
      defines: lat.arc ? { ARC: 1 } : {},
      blending: THREE.NoBlending, alphaToCoverage: true,
    });
    super(g, m);
    this.name = 'LED_Beads';
    this.frustumCulled = false;
    const vp = new THREE.Vector4();
    this.onBeforeRender = (renderer, scene, camera) => {
      renderer.getCurrentViewport(vp);
      uniforms.uProjScale.value = 0.5 * vp.w * camera.projectionMatrix.elements[5];
    };
  }

  get gain() { return this.material.uniforms.uGain.value; }
  set gain(v) { this.material.uniforms.uGain.value = v; }

  setMode(mode) {
    const additive = mode === 'xray';
    const material = this.material;
    material.uniforms.uXray.value = Number(additive);
    material.uniforms.uHaze.value = Number(!additive);
    material.blending = additive ? THREE.AdditiveBlending : THREE.NoBlending;
    material.transparent = additive;
    material.depthWrite = material.alphaToCoverage = !additive;
    material.needsUpdate = true;
  }
}
