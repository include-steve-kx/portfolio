import * as THREE from 'three';

/**
 * VoxelFrame - the LED frame buffer, on the GPU.
 *
 * One RGBA half-float texel per LED. The nx * ny * nz volume is stored as a 2D atlas of depth slices:
 * slice j (front -> back) is an nx * nz tile; tiles are laid out cols x rows. For the 129 x 49 x 49 lattice
 * that is a 903 x 343 texture (~2.5 MB) - tiny, so every content source can rewrite it every frame.
 *
 * Content sources are Layers. Each layer is ONE fullscreen draw over the atlas whose fragment shader is
 * evaluated once per LED (it gets the LED's grid index, normalised position, world position) and returns
 * a colour; layers are composited with add / max / over blending. Layers that need pre-passes
 * (3D models: 6 orthographic depth views; video time-volumes: a frame history) do them first.
 *
 * Nothing about the LEDs is ever touched on the CPU: the bead renderer reads this texture with texelFetch,
 * and readLEDs() is the single place where the frame comes back to the CPU (for real hardware / export).
 */
export class VoxelFrame {
  constructor(lat) {
    this.lat = lat;
    const { nx, ny, nz } = lat;
    this.cols = Math.ceil(Math.sqrt(ny));
    this.rows = Math.ceil(ny / this.cols);
    this.width = nx * this.cols;
    this.height = nz * this.rows;
    this.target = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthBuffer: false, generateMipmaps: false,
    });
    this.target.texture.name = 'LEDFrame';
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.layers = [];
    this.time = 0;
    this.dirty = true;
    this.updated = true;
    // uniforms shared by every layer shader (same objects -> updated once)
    this.shared = {
      uGrid: { value: new THREE.Vector3(nx, ny, nz) },
      uCols: { value: this.cols },
      uBoxMin: { value: lat.box.min.clone() },
      uBoxSize: { value: lat.box.size.clone() },
      uOriginB: { value: new THREE.Vector3(...lat.originBlender) },
      uPitch: { value: lat.pitch },
      uTime: { value: 0 },
    };
  }

  add(layer) { this.layers.push(layer); layer.attach(this); this.dirty = true; return layer; }
  remove(layer) { this.layers = this.layers.filter((l) => l !== layer); layer.dispose?.(); this.dirty = true; }
  clear() { for (const l of this.layers) l.dispose?.(); this.layers = []; this.dirty = true; }
  dispose() {
    this.clear();
    this.quad.geometry.dispose();
    this.target.dispose();
    this._export?.dispose();
    this._exportMat?.dispose();
  }

  /**
   * Rebuild the LED frame - but only when some layer has new content (animated field, new video frame, moving
   * model, changed settings). Static content costs nothing after its first frame. Returns true if it redrew.
   */
  render(renderer, dt) {
    this.time += dt;
    this.shared.uTime.value = this.time;
    let need = this.dirty;
    for (const l of this.layers) if (l.enabled && l.needsUpdate(this)) need = true;
    this.updated = need;
    if (!need) return false;
    this.dirty = false;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    for (const layer of this.layers) {
      if (layer.enabled) layer.render(renderer, this, this.time - (layer._t ?? this.time - dt));
      layer._t = this.time;
      layer.dirty = false;
    }
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAutoClear;
    return true;
  }

  /** Draw one fullscreen pass of `material` into the frame (used by layers). */
  drawPass(renderer, material) {
    renderer.setRenderTarget(this.target);
    this.quad.material = material;
    renderer.render(this.scene, this.camera);
  }

  /** Read the frame back as 8-bit RGB in bead order ((i*ny + j)*nz + k) - what a hardware controller wants. */
  readLEDs(renderer, gain = 1, gamma = 2.2) {
    const { nx, ny, nz } = this.lat;
    if (!this._export) {
      this._export = new THREE.WebGLRenderTarget(this.width, this.height, { depthBuffer: false });
      this._exportMat = new THREE.ShaderMaterial({
        uniforms: { uSrc: { value: this.target.texture }, uGain: { value: 1 }, uGamma: { value: 2.2 } },
        vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D uSrc; uniform float uGain, uGamma;
          void main(){ vec3 c = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0).rgb * uGain;
            gl_FragColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / uGamma)), 1.0); }`,
      });
    }
    this._exportMat.uniforms.uGain.value = gain;
    this._exportMat.uniforms.uGamma.value = gamma;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this._export);
    this.quad.material = this._exportMat;
    renderer.render(this.scene, this.camera);
    const px = new Uint8Array(this.width * this.height * 4);
    renderer.readRenderTargetPixels(this._export, 0, 0, this.width, this.height, px);
    renderer.setRenderTarget(prev);
    const out = new Uint8Array(nx * ny * nz * 3);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      const ax = (j % this.cols) * nx + i, ay = Math.floor(j / this.cols) * nz + k;
      const src = (ay * this.width + ax) * 4, dst = ((i * ny + j) * nz + k) * 3;
      out[dst] = px[src]; out[dst + 1] = px[src + 1]; out[dst + 2] = px[src + 2];
    }
    return out;
  }
}

/**
 * GLSL shared by every layer. A layer supplies:   vec4 layerColor(Voxel v)
 *   v.idx = ivec3(i, j, k)   grid index (x, depth front->back, height)
 *   v.N   = vec3 in 0..1     (x, up, depth front->back), cell centres
 *   v.P   = three.js world position (unjittered), metres
 *   v.B   = Blender-space position (x, y depth, z up), metres
 * and returns linear RGB + alpha (alpha = weight for 'over' blending).
 */
export const LAYER_PRELUDE = /* glsl */`
uniform vec3 uGrid; uniform float uCols; uniform vec3 uBoxMin; uniform vec3 uBoxSize;
uniform vec3 uOriginB; uniform float uPitch; uniform float uTime; uniform float uIntensity;
struct Voxel { ivec3 idx; vec3 N; vec3 P; vec3 B; };
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

const LAYER_MAIN = /* glsl */`
void main() {
  ivec2 fc = ivec2(gl_FragCoord.xy);
  int nx = int(uGrid.x), ny = int(uGrid.y), nz = int(uGrid.z), cols = int(uCols);
  int col = fc.x / nx, row = fc.y / nz;
  int j = row * cols + col;
  if (j >= ny) discard;
  Voxel v;
  v.idx = ivec3(fc.x - col * nx, j, fc.y - row * nz);
  v.N = (vec3(v.idx.x, v.idx.z, v.idx.y) + 0.5) / vec3(uGrid.x, uGrid.z, uGrid.y);
  v.P = uBoxMin + vec3(v.N.x, v.N.y, 1.0 - v.N.z) * uBoxSize;
  v.B = uOriginB + vec3(v.idx) * uPitch;
  vec4 c = layerColor(v);
  gl_FragColor = vec4(c.rgb * uIntensity, c.a);
}`;

/**
 * The laptop "source" view of a layer: the same layerColor() evaluated at continuous positions instead of LED
 * centres, summed front -> back through the volume, drawn into the monitor's viewport (which has the aspect of
 * the lattice front, so framing matches the LEDs exactly). vUv = 0..1 across that viewport.
 */
export const SOURCE_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const SOURCE_MAIN = /* glsl */`
varying vec2 vUv;
uniform float uSrcGain;
void main() {
  vec3 acc = vec3(0.0); float aacc = 0.0;
  ivec3 hi = ivec3(int(uGrid.x) - 1, int(uGrid.y) - 1, int(uGrid.z) - 1);
  for (int s = 0; s < SRC_STEPS; s++) {
    float z = (float(s) + 0.5) / float(SRC_STEPS);
    vec3 g = vec3(vUv.x * uGrid.x, z * uGrid.y, vUv.y * uGrid.z) - 0.5;    // continuous (i, j, k)
    Voxel v;
    v.idx = clamp(ivec3(floor(g + 0.5)), ivec3(0), hi);                     // nearest LED, for per-LED hashes
    v.N = vec3(vUv.x, vUv.y, z);
    v.P = uBoxMin + vec3(v.N.x, v.N.y, 1.0 - v.N.z) * uBoxSize;
    v.B = uOriginB + g * uPitch;
    vec4 c = layerColor(v);
    acc += c.rgb; aacc += c.a;
  }
  float w = uGrid.y / float(SRC_STEPS);
  gl_FragColor = vec4(1.0 - exp(-acc * w * uIntensity * uSrcGain), clamp(aacc * w * 0.2, 0.0, 1.0));
}`;

export const BLENDS = {
  add: { blending: THREE.AdditiveBlending },
  over: { blending: THREE.NormalBlending },
  max: { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor },
};

/** Base class for content layers. */
export class Layer {
  constructor({ blend = 'add', intensity = 1, name = 'layer' } = {}) {
    this.enabled = true;
    this.name = name;
    this._blend = blend;
    this.uniforms = { uIntensity: { value: intensity } };
    this.material = null;
    this.dirty = true;
  }
  get intensity() { return this.uniforms.uIntensity.value; }
  set intensity(v) { this.uniforms.uIntensity.value = v; this.dirty = true; }
  get blend() { return this._blend; }
  set blend(b) {
    this._blend = b; this.dirty = true;
    for (const m of [this.material, this._srcMat]) if (m) { Object.assign(m, BLENDS[b]); m.needsUpdate = true; }
  }

  /** Does this layer have new content this frame? Animated layers override; static ones only redraw when dirty. */
  needsUpdate(frame) { return this.dirty; }

  attach(frame) { this.frame = frame; }

  /** Build the per-LED shader. `body` must define vec4 layerColor(Voxel v). */
  makeMaterial(frame, body, uniforms = {}, defines = {}) {
    Object.assign(this.uniforms, uniforms);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...frame.shared, ...this.uniforms },
      defines,
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: LAYER_PRELUDE + body + LAYER_MAIN,
      depthTest: false, depthWrite: false, transparent: true,
      ...BLENDS[this._blend],
    });
    this.material = mat;
    this._body = body;
    this._defines = defines;
    return mat;
  }

  /** Aspect (width / height) of the face this layer is framed on; the laptop viewport uses it. */
  sourceAspect(frame) { const s = frame.lat.box.size; return s.x / s.y; }

  /** Draw this layer's source into the laptop monitor's viewport. Media and model layers override it. */
  drawSource(renderer, monitor) {
    if (!this._body) return;
    if (!this._srcMat) {
      this._srcMat = new THREE.ShaderMaterial({
        uniforms: { ...this.frame.shared, ...this.uniforms, ...monitor.uniforms },
        defines: { ...this._defines, SRC_STEPS: 40 },
        vertexShader: SOURCE_VERT,
        fragmentShader: LAYER_PRELUDE + this._body + SOURCE_MAIN,
        depthTest: false, depthWrite: false, transparent: true,
        ...BLENDS[this._blend],
      });
    }
    monitor.drawQuad(renderer, this._srcMat);
  }

  render(renderer, frame) { frame.drawPass(renderer, this.material); }
  dispose() { this.material?.dispose(); this._srcMat?.dispose(); }
}
