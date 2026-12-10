import * as THREE from 'three';
import { Layer, BLENDS, SOURCE_VERT } from './VoxelFrame.js';
import { blackKeyShader } from '../media-key.js';

/**
 * MediaLayer - any 2D source (image, video, canvas, webcam ... anything that is a THREE.Texture) mapped into
 * the volume. The texture is sampled directly on the GPU by the per-LED shader, so a 4K video costs the same as
 * a thumbnail: one fullscreen pass over 310k LEDs.
 *
 * mode
 *   'plane'    the image on one slab at `depth` (0 front .. 1 back), `thickness` LEDs thick
 *   'extrude'  the image through every slice, fading with depth (`falloff` LEDs) - a 2D wall seen from the front
 *   'relief'   2.5D: every pixel becomes a surface point at a depth taken from `depthSource`
 *              ('luma', 'alpha', 'map' = separate depth texture, 'sbs' = right half of a side-by-side RGB-D video)
 *              orientation 'front' (relief toward the viewer) or 'floor' (terrain, height = depth)
 *   'time'     slit-scan volume: slice j shows the frame from j frames ago (video only)
 */
const MODES = { plane: 0, extrude: 1, relief: 2, time: 3 };
const DEPTH_SRC = { luma: 0, alpha: 1, map: 2, sbs: 3 };

const KEYED_MEDIA = /* glsl */`
uniform vec2 uBlackKey;
uniform bool uVideoEncoded;
${blackKeyShader}
vec4 keyedSample(sampler2D source, vec2 uv) {
  vec4 c = texture(source, uv);
  c.a *= blackKeyOpacity(uVideoEncoded ? c.rgb : mediaKeyToSrgb(c.rgb), uBlackKey);
  return c;
}
`;

const BODY = /* glsl */`
${KEYED_MEDIA}
uniform sampler2D uMap; uniform sampler2D uDepthMap; uniform sampler2D uHist;
uniform int uMode, uOrient, uDepthSrc, uSolid, uInvert, uSbs;
uniform vec2 uFit; uniform float uPlane, uThick, uRelief, uFalloff, uGamma, uHead, uFlipX;

vec2 faceST(Voxel v) { return uOrient == 0 ? vec2(v.N.x, v.N.y) : vec2(v.N.x, 1.0 - v.N.z); }
vec2 toUV(vec2 st) { vec2 uv = (st - 0.5) * uFit + 0.5; if (uFlipX > 0.5) uv.x = 1.0 - uv.x; return uv; }
bool inside(vec2 uv) { return all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0))); }
vec4 colorAt(vec2 uv) { if (uSbs == 1) uv.x *= 0.5; vec4 c = keyedSample(uMap, uv); c.rgb = pow(max(c.rgb, 0.0), vec3(uGamma)); return c; }
float depthAt(vec2 uv) {
  float d;
  if (uDepthSrc == 0) d = luma(texture(uMap, uSbs == 1 ? vec2(uv.x * 0.5, uv.y) : uv).rgb);
  else if (uDepthSrc == 1) d = texture(uMap, uv).a;
  else if (uDepthSrc == 2) d = texture(uDepthMap, uv).r;
  else d = texture(uMap, vec2(0.5 + uv.x * 0.5, uv.y)).r;
  return uInvert == 1 ? 1.0 - d : d;
}
// position of the relief surface along the axis perpendicular to the image (0..1)
float surf(float d) { return uOrient == 0 ? (uPlane - 0.5 * uRelief) + (1.0 - d) * uRelief : d * uRelief; }

vec4 layerColor(Voxel v) {
  vec2 st = faceST(v);
  vec2 uv = toUV(st);
  if (!inside(uv)) return vec4(0.0);
  float z = uOrient == 0 ? v.N.z : v.N.y;               // axis through the image: depth, or height for 'floor'
  float n = uOrient == 0 ? uGrid.y : uGrid.z;            // LEDs along that axis
  if (uMode == 3) {                                       // time volume
    int ny = int(uGrid.y);
    int tile = int(mod(uHead - 1.0 - float(v.idx.y) + uGrid.y * 4.0, uGrid.y));
    int cols = int(uCols);
    ivec2 base = ivec2((tile % cols) * int(uGrid.x), (tile / cols) * int(uGrid.z));
    vec4 c = texelFetch(uHist, base + ivec2(v.idx.x, v.idx.z), 0);
    return vec4(c.rgb * c.a, c.a);
  }
  vec4 c = colorAt(uv);
  c.rgb *= c.a;
  if (uMode == 0) {                                       // plane
    float m = abs(z - uPlane) * n <= uThick * 0.5 ? 1.0 : 0.0;
    return vec4(c.rgb * m, c.a * m);
  }
  if (uMode == 1) {                                       // extrude
    float m = exp(-z * n / max(uFalloff, 0.01));
    return vec4(c.rgb * m, c.a * m);
  }
  // relief: close steep walls by testing against the depth range of the neighbouring pixels
  vec2 stp = uFit / (uOrient == 0 ? vec2(uGrid.x, uGrid.z) : vec2(uGrid.x, uGrid.y));
  float s0 = surf(depthAt(uv));
  float s1 = surf(depthAt(uv + vec2(stp.x, 0.0))), s2 = surf(depthAt(uv - vec2(stp.x, 0.0)));
  float s3 = surf(depthAt(uv + vec2(0.0, stp.y))), s4 = surf(depthAt(uv - vec2(0.0, stp.y)));
  float lo = min(s0, 0.5 * (s0 + min(min(s1, s2), min(s3, s4))));
  float hi = max(s0, 0.5 * (s0 + max(max(s1, s2), max(s3, s4))));
  float tol = 0.5 * uThick / n;
  bool shell = z >= lo - tol && z <= hi + tol;
  bool solid = uSolid == 1 && (uOrient == 0 ? z > s0 : z < s0);
  if (!(shell || solid)) return vec4(0.0);
  float k = shell ? 1.0 : 0.22;
  return vec4(c.rgb * k, c.a * k);
}`;

const HIST_BODY = /* glsl */`
${KEYED_MEDIA}
uniform sampler2D uMap; uniform vec4 uTile; uniform vec2 uFit; uniform float uGamma, uFlipX; uniform int uSbs;
varying vec2 vUv;
void main() {
  vec2 uv = (vUv - 0.5) * uFit + 0.5;
  if (uFlipX > 0.5) uv.x = 1.0 - uv.x;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) { gl_FragColor = vec4(0.0); return; }
  if (uSbs == 1) uv.x *= 0.5;
  vec4 c = keyedSample(uMap, uv);
  gl_FragColor = vec4(pow(max(c.rgb, 0.0), vec3(uGamma)), c.a);
}`;

// laptop source view: the picture itself, with the same fit / crop / flip as on the LED face
const SOURCE_BODY = /* glsl */`
${KEYED_MEDIA}
uniform sampler2D uMap; uniform vec2 uFit; uniform float uGamma, uFlipX, uIntensity; uniform int uSbs;
varying vec2 vUv;
void main() {
  vec2 uv = (vUv - 0.5) * uFit + 0.5;
  if (uFlipX > 0.5) uv.x = 1.0 - uv.x;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) { gl_FragColor = vec4(0.0); return; }
  if (uSbs == 1) uv.x *= 0.5;
  vec4 c = keyedSample(uMap, uv);
  gl_FragColor = vec4(pow(max(c.rgb, 0.0), vec3(uGamma)) * c.a * uIntensity, c.a);
}`;

export class MediaLayer extends Layer {
  /**
   * @param {THREE.Texture} texture  image / video / canvas texture (sRGB colour)
   * @param {object} o  { mode, orientation, depth, thickness, relief, falloff, depthSource, depthMap, invert,
   *                      solid, fit, sbs, flipX, gamma, aspect }
   */
  constructor(texture, o = {}) {
    super({ name: o.name || 'media', blend: o.blend, intensity: o.intensity });
    this.texture = texture;
    this.opts = {
      mode: 'extrude', orientation: 'front', depth: 0.5, thickness: 2, relief: 0.8, falloff: 12,
      depthSource: 'luma', invert: false, solid: false, fit: 'contain', sbs: false, flipX: false, gamma: 1.0,
      framesPerSlice: 1, keyThreshold: 0, keyFeather: 0.012, ...o,
    };
    this.blackKey = { value: new THREE.Vector2(this.opts.keyThreshold, this.opts.keyFeather) };
    this.videoEncoded = { value: Boolean(texture.isVideoTexture) };
    this.head = 0;
    this._tick = 0;
    // videos: redraw the LEDs only when the decoder presents a new frame (24/30 fps content on a 120 Hz screen)
    const v = texture.image;
    this.video = v instanceof HTMLVideoElement ? v : null;
    this._newFrame = true;
    if (this.video && this.video.requestVideoFrameCallback) {
      const cb = () => {
        this._newFrame = true;
        this._rvfc = this.video.requestVideoFrameCallback(cb);
      };
      this._rvfc = this.video.requestVideoFrameCallback(cb);
    }
  }

  needsUpdate() {
    if (this.dirty || this.texture.userData?.tick) return true;          // settings changed / self-drawing canvas
    if (!this.video) return false;                                        // still image
    if (this._rvfc) { const n = this._newFrame; this._newFrame = false; return n; }
    return !this.video.paused;
  }

  attach(frame) {
    super.attach(frame);
    const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    black.needsUpdate = true;
    this.emptyDepthMap = black;
    this.hist = new THREE.WebGLRenderTarget(frame.width, frame.height, { depthBuffer: false });
    this.makeMaterial(frame, BODY, {
      uMap: { value: this.texture }, uDepthMap: { value: this.opts.depthMap || black }, uHist: { value: this.hist.texture },
      uBlackKey: this.blackKey, uVideoEncoded: this.videoEncoded,
      uMode: { value: 1 }, uOrient: { value: 0 }, uDepthSrc: { value: 0 }, uSolid: { value: 0 }, uInvert: { value: 0 },
      uSbs: { value: 0 }, uFit: { value: new THREE.Vector2(1, 1) }, uPlane: { value: 0.5 }, uThick: { value: 2 },
      uRelief: { value: 0.8 }, uFalloff: { value: 12 }, uGamma: { value: 1 }, uHead: { value: 0 }, uFlipX: { value: 0 },
    });
    this.histMat = new THREE.ShaderMaterial({
      uniforms: { uMap: this.uniforms.uMap, uFit: this.uniforms.uFit, uGamma: this.uniforms.uGamma,
        uFlipX: this.uniforms.uFlipX, uSbs: this.uniforms.uSbs, uTile: { value: new THREE.Vector4() },
        uBlackKey: this.blackKey, uVideoEncoded: this.videoEncoded },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: HIST_BODY, depthTest: false, depthWrite: false,
    });
    this.apply();
  }

  /** Push this.opts into uniforms (call after changing opts). */
  apply() {
    this.dirty = true;
    const o = this.opts, u = this.uniforms, lat = this.frame.lat;
    u.uMode.value = MODES[o.mode] ?? 1;
    u.uOrient.value = o.orientation === 'floor' && o.mode !== 'time' ? 1 : 0;
    u.uDepthSrc.value = DEPTH_SRC[o.depthSource] ?? 0;
    u.uSolid.value = o.solid ? 1 : 0;
    u.uInvert.value = o.invert ? 1 : 0;
    u.uSbs.value = o.sbs || o.depthSource === 'sbs' ? 1 : 0;
    u.uPlane.value = o.depth;
    u.uThick.value = o.thickness;
    u.uRelief.value = o.relief;
    u.uFalloff.value = o.falloff;
    u.uGamma.value = o.gamma;
    u.uFlipX.value = o.flipX ? 1 : 0;
    u.uDepthMap.value = o.depthMap || this.emptyDepthMap;
    // aspect fit of the image on the face it is mapped to
    const img = this.texture.image;
    let tw = img?.videoWidth || img?.width || 1, th = img?.videoHeight || img?.height || 1;
    if (u.uSbs.value) tw /= 2;
    const ta = o.aspect || tw / th;
    const s = lat.box.size;
    const fa = u.uOrient.value ? s.x / s.z : s.x / s.y;
    const fit = u.uFit.value;
    if (o.fit === 'stretch') fit.set(1, 1);
    else if ((o.fit === 'contain') === (ta > fa)) fit.set(1, ta / fa);
    else fit.set(fa / ta, 1);
  }

  sourceAspect(frame) {
    const s = frame.lat.box.size;
    return this.opts.orientation === 'floor' ? s.x / s.z : s.x / s.y;
  }

  drawSource(renderer, monitor) {
    if (!this._srcMat) {
      const u = this.uniforms;
      this._srcMat = new THREE.ShaderMaterial({
        uniforms: { uMap: u.uMap, uFit: u.uFit, uGamma: u.uGamma, uFlipX: u.uFlipX, uSbs: u.uSbs, uIntensity: u.uIntensity,
          uBlackKey: this.blackKey, uVideoEncoded: this.videoEncoded },
        vertexShader: SOURCE_VERT, fragmentShader: SOURCE_BODY,
        depthTest: false, depthWrite: false, transparent: true, ...BLENDS[this.blend],
      });
    }
    monitor.drawQuad(renderer, this._srcMat);
  }

  render(renderer, frame, dt) {
    this.texture.userData?.tick?.(frame.time);          // self-drawing canvases
    if (this.opts.mode === 'time') this._pushHistory(renderer, frame);
    frame.drawPass(renderer, this.material);
  }

  _pushHistory(renderer, frame) {
    this._tick = (this._tick + 1) % Math.max(1, this.opts.framesPerSlice | 0);
    if (this._tick !== 0) return;
    const { nx, ny, nz } = frame.lat;
    const t = this.head % ny;
    const x = (t % frame.cols) * nx, y = Math.floor(t / frame.cols) * nz;
    this.hist.viewport.set(x, y, nx, nz);
    this.hist.scissor.set(x, y, nx, nz);
    this.hist.scissorTest = true;
    renderer.setRenderTarget(this.hist);
    frame.quad.material = this.histMat;
    renderer.render(frame.scene, frame.camera);
    this.hist.scissorTest = false;
    this.hist.viewport.set(0, 0, frame.width, frame.height);
    this.head = (this.head + 1) % ny;
    this.uniforms.uHead.value = this.head;
  }

  dispose() {
    this._disposed = true;
    if (this._rvfc) this.video.cancelVideoFrameCallback(this._rvfc);
    super.dispose();
    this.emptyDepthMap?.dispose();
    this.localDepthMap?.dispose();
    this.hist?.dispose();
    this.histMat?.dispose();
    const v = this.texture?.image;
    if (v instanceof HTMLVideoElement) { v.pause(); if (v.srcObject) v.srcObject.getTracks().forEach((tr) => tr.stop()); v.removeAttribute('src'); v.load(); }
    this.texture?.dispose();
  }
}
