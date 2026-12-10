import * as THREE from 'three';
import { Layer } from './VoxelFrame.js';

/**
 * ModelLayer - voxelises any three.js Object3D (a loaded GLB with its own materials, textures, skinning,
 * morph targets, node animation ...) into the LED frame every frame.
 *
 * Method: "6-view depth hull". The model is rendered with its normal materials by six orthographic cameras
 * (+-X, +-Y, +-Z) that frame the display volume exactly, into one small colour+depth atlas
 * (2x supersampled: 516 x 294 px for 129 x 49 x 49). A per-LED resolve pass then projects each LED into all six
 * views and lights it when it lies within `thickness` of a surface seen from any side, taking that surface's
 * colour. Cost: 6 renders of the model + 1 pass, independent of LED count - it works for anything three.js can
 * draw and needs no preprocessing. Limit: surfaces hidden from all six axis directions (deep cavities, nested
 * shells) are skipped. `solid` also fills the inside (visual hull of the 6 views).
 */
const SS = 2;

const BODY = /* glsl */`
#define SS ${SS}
uniform sampler2D uColor; uniform sampler2D uDepth;
uniform mat4 uVP[6]; uniform vec4 uRect[6]; uniform vec2 uCells[6]; uniform float uAxisCells[6];
uniform vec3 uContentSize; uniform float uThick, uSolid, uInterior, uGain;

// best depth match of point Pc in view vi -> (error in LEDs, texel); err = 1e9 if the view sees nothing there
float probe(int vi, vec3 Pc, out ivec2 bestPx, out float s, out float dmin) {
  vec4 clip = uVP[vi] * vec4(Pc, 1.0);
  vec3 ndc = clip.xyz / clip.w;
  vec2 uv = ndc.xy * 0.5 + 0.5;
  s = ndc.z * 0.5 + 0.5;
  ivec2 cell = clamp(ivec2(floor(uv * uCells[vi])), ivec2(0), ivec2(uCells[vi]) - 1);
  ivec2 base = ivec2(uRect[vi].xy) + cell * SS;
  float best = 1e9;
  dmin = 1.0;
  bestPx = base;
  for (int a = 0; a < SS; a++) for (int b = 0; b < SS; b++) {
    ivec2 px = base + ivec2(a, b);
    float d = texelFetch(uDepth, px, 0).r;
    if (d < 1.0) {
      dmin = min(dmin, d);
      float e = abs(d - s) * uAxisCells[vi];
      if (e < best) { best = e; bestPx = px; }
    }
  }
  return best;
}

vec4 layerColor(Voxel v) {
  vec3 Pc = (vec3(v.N.x, v.N.y, 1.0 - v.N.z) - 0.5) * uContentSize;  // LED position in content space
  float bestErr = 1e9; ivec2 bestPx = ivec2(0);
  vec3 acc = vec3(0.0); float nacc = 0.0;
  float s[6]; float dm[6];
  for (int vi = 0; vi < 6; vi++) {
    ivec2 px; float sv, dmv;
    float e = probe(vi, Pc, px, sv, dmv);
    s[vi] = sv; dm[vi] = dmv;
    if (e < bestErr) { bestErr = e; bestPx = px; }
    if (e < 1e8) { acc += texelFetch(uColor, px, 0).rgb; nacc += 1.0; }
  }
  if (bestErr <= uThick * 0.5) return vec4(min(texelFetch(uColor, bestPx, 0).rgb, vec3(1.0)) * uGain, 1.0);   // an LED clips at full drive
  if (uSolid > 0.5) {
    // inside if behind the first surface seen from both ends of every axis
    bool inside = true;
    for (int a = 0; a < 3; a++) inside = inside && dm[2 * a] < 1.0 && dm[2 * a + 1] < 1.0 && s[2 * a] > dm[2 * a] && s[2 * a + 1] > dm[2 * a + 1];
    if (inside && nacc > 0.0) return vec4(min(acc / nacc, vec3(1.0)) * uGain * uInterior, 1.0);
  }
  return vec4(0.0);
}`;

export class ModelLayer extends Layer {
  /**
   * @param {THREE.Object3D} object  e.g. gltf.scene
   * @param {THREE.AnimationClip[]} animations
   * @param {object} o { scale, spin, yaw, offset:Vector3, thickness, solid, interior, gain, animSpeed, fill }
   */
  constructor(object, animations = [], o = {}) {
    super({ name: o.name || 'model', blend: o.blend, intensity: o.intensity });
    this.object = object;
    this.opts = { scale: 1, spin: 0.15, yaw: 0, tilt: 0, offset: new THREE.Vector3(), thickness: 1.5, solid: false,
      interior: 0.25, gain: 1.0, animSpeed: 1, fill: 0.92, ...o };
    this.content = new THREE.Scene();
    this.content.add(new THREE.HemisphereLight(0xdfefff, 0x203040, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(4, 8, 10); this.content.add(key);
    const rim = new THREE.DirectionalLight(0x9fc8ff, 1.0); rim.position.set(-6, 3, -8); this.content.add(rim);
    this.pivot = new THREE.Group();
    this.inner = new THREE.Group();
    this.pivot.add(this.inner);
    this.inner.add(object);
    this.content.add(this.pivot);
    object.traverse((m) => {
      if (m.isMesh || m.isPoints || m.isLine) {
        m.frustumCulled = false;
        for (const mat of [].concat(m.material)) { mat.side = THREE.DoubleSide; mat.needsUpdate = true; }
      }
    });
    this.mixer = null;
    if (animations.length) {
      this.mixer = new THREE.AnimationMixer(object);
      for (const clip of animations) this.mixer.clipAction(clip).play();
    }
    this.spinAngle = 0;
    this.interactiveScale = 1;
    this.interactiveYaw = 0;
  }

  fitToBox(size, fill = this.opts.fill) {
    this.size = size.clone();
    // fit: centre the model and scale its bounding box into the volume
    const bb = this.opts.bounds || (this.bounds ??= new THREE.Box3().setFromObject(this.object, true));
    const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    this.modelSize = sz;
    this.inner.position.copy(c).negate();
    this.fitScale = Math.min(size.x / Math.max(sz.x, 1e-6), size.y / Math.max(sz.y, 1e-6), size.z / Math.max(sz.z, 1e-6)) * fill;
    this.fitScaleSpin = Math.min(size.y / Math.max(sz.y, 1e-6), Math.min(size.x, size.z) / Math.max(Math.hypot(sz.x, sz.z), 1e-6)) * fill;
  }

  attach(frame) {
    super.attach(frame);
    const { nx, ny, nz } = frame.lat;
    const S = frame.lat.box.size;
    this.fitToBox(S);
    // six orthographic views into one atlas: [front back] / [right left] / [top bottom]
    const m = 0.01;
    const W = S.x, H = S.y, D = S.z;
    const defs = [
      { pos: [0, 0, D / 2 + m], up: [0, 1, 0], w: W, h: H, depth: D, cells: [nx, nz], axis: ny, rect: [0, 0] },
      { pos: [0, 0, -D / 2 - m], up: [0, 1, 0], w: W, h: H, depth: D, cells: [nx, nz], axis: ny, rect: [nx, 0] },
      { pos: [W / 2 + m, 0, 0], up: [0, 1, 0], w: D, h: H, depth: W, cells: [ny, nz], axis: nx, rect: [0, nz] },
      { pos: [-W / 2 - m, 0, 0], up: [0, 1, 0], w: D, h: H, depth: W, cells: [ny, nz], axis: nx, rect: [ny, nz] },
      { pos: [0, H / 2 + m, 0], up: [0, 0, -1], w: W, h: D, depth: H, cells: [nx, ny], axis: nz, rect: [0, 2 * nz] },
      { pos: [0, -H / 2 - m, 0], up: [0, 0, -1], w: W, h: D, depth: H, cells: [nx, ny], axis: nz, rect: [nx, 2 * nz] },
    ];
    const aw = 2 * Math.max(nx, ny) * SS, ah = (2 * nz + ny) * SS;
    this.atlas = new THREE.WebGLRenderTarget(aw, ah, {
      type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false,
    });
    this.atlas.depthTexture = new THREE.DepthTexture(aw, ah, THREE.FloatType);
    this.views = defs.map((d) => {
      const cam = new THREE.OrthographicCamera(-d.w / 2, d.w / 2, d.h / 2, -d.h / 2, m, m + d.depth);
      cam.position.set(...d.pos);
      cam.up.set(...d.up);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
      const rect = new THREE.Vector4(d.rect[0] * SS, d.rect[1] * SS, d.cells[0] * SS, d.cells[1] * SS);
      return { cam, rect, vp: new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
        cells: new THREE.Vector2(...d.cells), axis: d.axis };
    });
    this.makeMaterial(frame, BODY, {
      uColor: { value: this.atlas.texture }, uDepth: { value: this.atlas.depthTexture },
      uVP: { value: this.views.map((v) => v.vp) }, uRect: { value: this.views.map((v) => v.rect) },
      uCells: { value: this.views.map((v) => v.cells) }, uAxisCells: { value: this.views.map((v) => v.axis) },
      uContentSize: { value: S.clone() }, uThick: { value: this.opts.thickness }, uSolid: { value: 0 },
      uInterior: { value: this.opts.interior }, uGain: { value: this.opts.gain },
    });
    this.apply();
  }

  /** Redraw while spinning / animating, or when a transform option changed since the last frame. */
  needsUpdate() {
    const o = this.opts;
    if (this.dirty || (this.motion !== false && (Math.abs(o.spin) > 1e-4 || (this.mixer && o.animSpeed > 0)))) return true;
    const sig = [o.scale, o.yaw, o.tilt, o.offset.x, o.offset.y, o.offset.z].join(',');
    if (sig !== this._sig) { this._sig = sig; return true; }
    return false;
  }

  apply() {
    this.dirty = true;
    const o = this.opts, u = this.uniforms;
    if (u.uThick) {
      u.uThick.value = o.thickness;
      u.uSolid.value = o.solid ? 1 : 0;
      u.uInterior.value = o.interior;
      u.uGain.value = o.gain;
    }
  }

  updatePose(dt) {
    const o = this.opts;
    if (this.motion !== false) {
      this.mixer?.update(dt * o.animSpeed);
      this.spinAngle += dt * o.spin;
    }
    const spinning = Math.abs(o.spin) > 1e-4;
    this.pivot.rotation.set(o.tilt, o.yaw + this.spinAngle + this.interactiveYaw, 0);
    this.pivot.scale.setScalar((spinning ? this.fitScaleSpin : this.fitScale) * o.scale * this.interactiveScale);
    this.pivot.position.copy(o.offset);
  }

  render(renderer, frame, dt) {
    this.updatePose(dt);
    this.content.updateMatrixWorld(true);

    renderer.setRenderTarget(this.atlas);
    renderer.setClearColor(0x000000, 0);
    this.atlas.scissorTest = false;
    this.atlas.viewport.set(0, 0, this.atlas.width, this.atlas.height);
    renderer.setRenderTarget(this.atlas);
    renderer.clear(true, true, false);
    for (const v of this.views) {
      this.atlas.viewport.copy(v.rect);
      this.atlas.scissor.copy(v.rect);
      this.atlas.scissorTest = true;
      renderer.setRenderTarget(this.atlas);
      renderer.render(this.content, v.cam);
    }
    this.atlas.scissorTest = false;
    this.atlas.viewport.set(0, 0, this.atlas.width, this.atlas.height);
    frame.drawPass(renderer, this.material);
  }

  /** Laptop source view: the model with its own materials and lights, seen by the same front camera
   *  that frames it on the LEDs (orthographic, exactly the lattice front), at full resolution. */
  drawSource(renderer, monitor) {
    if (!this.views) return;
    renderer.render(this.content, this.views[0].cam);
  }

  dispose() {
    super.dispose();
    this.atlas?.depthTexture?.dispose();
    this.atlas?.dispose();
    this.mixer?.stopAllAction();
    const geometries = new Set(), materials = new Set(), textures = new Set();
    this.object.traverse((item) => {
      if (item.geometry) geometries.add(item.geometry);
      if (item.material) for (const material of [].concat(item.material)) materials.add(material);
      if (item.isInstancedMesh) item.dispose();
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      for (const uniform of Object.values(material.uniforms || {})) {
        if (uniform.value?.isTexture) textures.add(uniform.value);
      }
      material.dispose();
    }
    for (const texture of textures) texture.dispose();
    for (const geometry of geometries) geometry.dispose();
  }
}
