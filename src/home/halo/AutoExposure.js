import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * AutoExposure - camera-style eye adaptation, as a composer pass right after the scene render.
 *
 * Metering: the linear HDR frame (before bloom and tone mapping, so the exposure itself never feeds back) is box-
 * averaged in two exact 8 x 8 stages (every pixel counts, so 1-px LED beads do not flicker in and out of the
 * samples) down to blocks of 64 x 64 px; those are stored as log2 luminance in 16 bits of an RGBA8 texel and read
 * back asynchronously, so the GPU never stalls. The blocks become one metering value in stops: a centre-weighted
 * average (the lattice sits in the middle of the frame) blended with the bright 95th percentile, so a large
 * blown-out area pulls the exposure down.
 *
 * Adaptation: compared with `ref` (-4.4 stops: the Halo content in the Start view, which looks right at the default
 * exposure), the exposure is compensated by `strength` x the difference, within -maxDown .. +maxUp stops, and
 * glides there like a camera: quickly when the frame gets brighter (`fall` s), slowly when it gets darker (`rise`
 * s). Differences under `deadband` stops are ignored, so flickering video does not make the picture breathe.
 * Measured: the darkest catalog models meter about -8 (+3 EV, the limit), LEDs at brightness 150 about -1.9 (-2 EV,
 * the limit).
 * Exposure is renderer.toneMappingExposure = base * 2^ev, so `base` is what the exposure slider sets.
 */
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// 8 x 8 box average: 4 x 4 bilinear taps, each on the corner shared by 4 source pixels
const BOX = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uSrcSize;
float lum(vec2 px) {
  vec3 c = texture2D(tSrc, px / uSrcSize).rgb;
#ifdef FIRST
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
#else
  return c.r;
#endif
}
void main() {
  vec2 base = floor(gl_FragCoord.xy) * 8.0;
  float acc = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) acc += lum(base + vec2(1.0 + 2.0 * float(x), 1.0 + 2.0 * float(y)));
  acc /= 16.0;
#ifdef FIRST
  gl_FragColor = vec4(acc, 0.0, 0.0, 1.0);
#else
  float v = clamp((log2(max(acc, 1.0 / 65536.0)) + 16.0) / 24.0, 0.0, 1.0) * 65535.0;   // log2 L in -16..+8
  gl_FragColor = vec4(floor(v / 256.0) / 255.0, mod(v, 256.0) / 255.0, 0.0, 1.0);
#endif
}`;

const boxMaterial = (first) => new THREE.ShaderMaterial({
  uniforms: { tSrc: { value: null }, uSrcSize: { value: new THREE.Vector2(1, 1) } },
  vertexShader: VERT, fragmentShader: BOX, defines: first ? { FIRST: '' } : {}, depthTest: false, depthWrite: false,
});

export class AutoExposure extends Pass {
  constructor({ base = 0.8, auto = true, strength = 1, ref = -4.4, maxUp = 3, maxDown = 2, rise = 1.6, fall = 0.6, deadband = 0.08, every = 3 } = {}) {
    super();
    this.needsSwap = false;
    Object.assign(this, { base, auto, strength, ref, maxUp, maxDown, rise, fall, deadband, every });
    const opts = { depthBuffer: false, generateMipmaps: false };
    this.half = new THREE.WebGLRenderTarget(1, 1, { ...opts, type: THREE.HalfFloatType });
    this.blocks = new THREE.WebGLRenderTarget(1, 1, { ...opts, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.m1 = boxMaterial(true);
    this.m2 = boxMaterial(false);
    this.quad = new FullScreenQuad(this.m1);
    this.meter = null;        // metering value, log2 luminance (stops)
    this.want = 0;            // compensation the last metering asks for, stops
    this.ev = 0;              // current compensation, stops
    this.n = 0;
    this.pending = false;
    this.hold = false;        // true while the content switches: no metering, no adaptation
  }

  render(renderer, writeBuffer, readBuffer) {
    if (!this.auto || this.hold || this.pending || this.n++ % this.every) return;
    const W = readBuffer.width, H = readBuffer.height;
    const w1 = Math.ceil(W / 8), h1 = Math.ceil(H / 8), w2 = Math.ceil(w1 / 8), h2 = Math.ceil(h1 / 8);
    if (this.half.width !== w1 || this.half.height !== h1) this.half.setSize(w1, h1);
    if (this.blocks.width !== w2 || this.blocks.height !== h2) this.blocks.setSize(w2, h2);
    this.m1.uniforms.tSrc.value = readBuffer.texture;
    this.m1.uniforms.uSrcSize.value.set(W, H);
    this.quad.material = this.m1;
    renderer.setRenderTarget(this.half);
    this.quad.render(renderer);
    this.m2.uniforms.tSrc.value = this.half.texture;
    this.m2.uniforms.uSrcSize.value.set(w1, h1);
    this.quad.material = this.m2;
    renderer.setRenderTarget(this.blocks);
    this.quad.render(renderer);
    this.pending = true;
    const buf = new Uint8Array(w2 * h2 * 4);
    renderer.readRenderTargetPixelsAsync(this.blocks, 0, 0, w2, h2, buf)
      .then(() => this._meter(buf, w2, h2, W / 64, H / 64)).catch(() => {}).finally(() => { this.pending = false; });
  }

  // cw, ch: the frame size in blocks (the last row and column of blocks reach past the frame edge)
  _meter(buf, cols, rows, cw, ch) {
    const vals = new Float32Array(cols * rows);
    let s = 0, sw = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const v = ((buf[k * 4] * 256 + buf[k * 4 + 1]) / 65535) * 24 - 16;
      vals[k] = v;
      const du = Math.min(i + 0.5, cw) / cw - 0.5, dv = Math.min(j + 0.5, ch) / ch - 0.55;   // rows count from the bottom
      const w = 0.2 + Math.exp(-(du * du + dv * dv) / (2 * 0.22 * 0.22));
      s += w * v; sw += w;
    }
    vals.sort();
    this.avg = s / sw;
    this.p95 = vals[Math.floor(vals.length * 0.95)];
    this.meter = 0.75 * this.avg + 0.25 * this.p95;
  }

  /** Call once per frame before rendering: glides the exposure toward the compensation for the last metering. */
  update(renderer, dt) {
    if (this.hold) { renderer.toneMappingExposure = this.base * Math.pow(2, this.ev); return; }   // keep the exposure
    this.want = this.auto && this.meter !== null
      ? THREE.MathUtils.clamp(this.strength * (this.ref - this.meter), -this.maxDown, this.maxUp) : 0;
    const d = this.want - this.ev, tau = d < 0 ? this.fall : this.rise;
    this.ev += Math.sign(d) * Math.max(Math.abs(d) - this.deadband, 0) * (1 - Math.exp(-dt / tau));
    renderer.toneMappingExposure = this.base * Math.pow(2, this.ev);
  }

  dispose() { this.half.dispose(); this.blocks.dispose(); this.m1.dispose(); this.m2.dispose(); this.quad.dispose(); }
}
