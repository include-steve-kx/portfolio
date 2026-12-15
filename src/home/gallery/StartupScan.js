import { Color, HalfFloatType, MathUtils, Matrix4, Vector2, Vector3, WebGLRenderTarget } from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { galleryEnclosure } from './GalleryEnclosure.js';
import { createScanGlass } from './ScanGlass.js';
import { loadScanSettings } from './ScanSettings.js';

// The Wide camera sits outside the 48 x 32 m room. Travel quickly through
// the empty space, then spend most of the sweep on the desk and exhibits.
const approach = .07;
export function scanRadius(fraction, source) {
  const near = Math.max(0, source.z - 16);
  if (fraction < approach) return near * fraction / approach;
  const far = Math.hypot(24 + Math.abs(source.x), Math.max(source.y, 13.15 - source.y), 16 + Math.abs(source.z));
  const t = (fraction - approach) / (1 - approach);
  const progress = t + .54 * t * (1 - t) * (1 - 2 * t);
  return MathUtils.lerp(near, far + 4, progress);
}

const vertexShader = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

const fragmentShader = /* glsl */`
  uniform sampler2D tDiffuse, tDepth;
  uniform mat4 uClipToWorld;
  uniform vec3 uEye, uSource, uClayCenter, uScanColor;
  uniform vec2 uTexel;
  uniform float uRadius, uFade, uLineWidth, uLineBrightness, uTrail;
  uniform float uSpacing, uHalfSize, uHalfStroke, uCrossBrightness;
  uniform float uClayBrightness, uClayDetail, uExposure;
  uniform bool uGlass;
  varying vec2 vUv;

  vec3 worldAt(vec2 uv) {
    float depth = texture2D(tDepth, uv).x;
    vec4 p = uClipToWorld * vec4(uv * 2. - 1., depth * 2. - 1., 1.);
    return p.xyz / p.w;
  }

  // A centred difference stabilizes distant walls against depth quantization.
  // At a silhouette use only the neighbour on the same surface.
  vec3 tangentAt(vec2 uv, vec2 h, vec3 p) {
    vec3 a = p - worldAt(uv - h);
    vec3 b = worldAt(uv + h) - p;
    float left = dot(a, a), right = dot(b, b);
    if (max(left, right) < min(left, right) * 2.25) return a + b;
    return left < right ? a : b;
  }

  float contact(vec3 p, vec3 n, vec2 h) {
    vec3 v = worldAt(vUv + h) - p;
    float d = max(length(v), .001);
    return max(0., (dot(n, v) - .005) / d - .09) * (1. - smoothstep(.12, 1.7, d));
  }

  // Aer0lith's triplanar survey marks, scaled to the room's metre units.
  float plusMark(vec2 st) {
    vec2 cell = abs(fract(st / uSpacing + .5) - .5) * uSpacing;
    float aa = clamp(max(length(dFdx(st)), length(dFdy(st))) * .43, .001, .05);
    float bar = max(uHalfStroke, aa * .38);
    float d = max(max(cell.x, cell.y) - uHalfSize, min(cell.x, cell.y) - bar);
    return (1. - smoothstep(-aa, aa, d)) * (1. - smoothstep(.023, .05, aa));
  }

  vec3 survey(vec3 color, vec3 p) {
    vec3 eye = normalize(uEye - p);
    vec2 stepUv = uTexel * (1. + 2. * step(24., length(p - uEye)));
    vec3 dx = tangentAt(vUv, vec2(stepUv.x, 0.), p);
    vec3 dy = tangentAt(vUv, vec2(0., stepUv.y), p);
    vec3 n = normalize(cross(dx, dy) + eye * 1.e-10);
    if (dot(n, eye) < 0.) n = -n;

    vec3 w = pow(abs(n), vec3(8.));
    w /= max(dot(w, vec3(1.)), .001);
    float marks = dot(w, vec3(plusMark(p.yz), plusMark(p.xz), plusMark(p.xy)));
    float distanceM = length(p - uSource);
    float behind = uRadius - distanceM;
    float aa = clamp(fwidth(distanceM), .012, .1);
    float scanned = smoothstep(-aa, aa, behind);
    float front = 1. - smoothstep(.017 * uLineWidth, .041 * uLineWidth + aa, abs(behind));
    float trail = pow(max(0., 1. - max(behind, 0.) / (3.1 * uTrail)), 2.) * scanned;
    float after = (1. - smoothstep(.2, 7., behind / uTrail)) * scanned;

    // Independent studio lighting keeps the plaster readable while the actual
    // room lights warm up. Use depth for relief and short contact shadows.
    vec3 light = normalize(vec3(-8., 15., 6.) - p);
    float key = max(0., dot(n, light));
    float rim = pow(1. - clamp(dot(eye, n), 0., 1.), 3.);
    float occ = 0.;
    for (int i = 0; i < 8; ++i) {
      float a = float(i) * 2.39996;
      vec2 h = uTexel * vec2(cos(a), sin(a)) * (2. + float(i) * 1.85);
      occ += contact(p, n, h);
    }
    float cavity = max(.24, 1. - occ * .18);
    float detail = dot(color, vec3(.2126, .7152, .0722));
    float value = .032 + .29 * key + .075 * rim + .125 * uClayDetail * sqrt(clamp(detail, 0., 1.));
    vec3 clay = vec3(.91, .94, .99) * value * cavity * uClayBrightness;
    vec3 offset = p - uClayCenter;
    clay *= .23 + .77 * exp(-.0027 * dot(offset, offset));
    clay *= 1. - .58 * smoothstep(.23, .78, distance(vUv, vec2(.5)));
    // A replay can start at a very different exposure from a cold load.
    // Keep the plaster and probe stable and let the gallery meter its own light.
    float compensation = 1. / uExposure;
    vec3 surface = mix(clay * compensation, color, scanned);
    vec3 probe = uScanColor * uLineBrightness * (front * 1.34 + .18 * exp(-abs(behind) * 5.) + trail * .24);
    probe += uScanColor * uCrossBrightness * marks * after * 1.28;
    return mix(surface + probe * sqrt(compensation), color, uFade);
  }

  void main() {
    vec3 p = worldAt(vUv);
    vec3 color = survey(texture2D(tDiffuse, vUv).rgb, p);
    gl_FragColor = vec4(color, uGlass ? length(p - uEye) : 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class StartupScan extends Pass {
  constructor(settings = loadScanSettings()) {
    super();
    const { centreY, centreZ, radius } = galleryEnclosure;
    this.survey = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, tDepth: { value: null },
        uClipToWorld: { value: new Matrix4() }, uEye: { value: new Vector3() },
        uTexel: { value: new Vector2() }, uSource: { value: new Vector3() },
        uClayCenter: { value: new Vector3(0, centreY, centreZ - radius) },
        uRadius: { value: 0 }, uFade: { value: 0 }, uScanColor: { value: new Color() },
        uLineWidth: { value: 1 }, uLineBrightness: { value: 1 }, uTrail: { value: 1 },
        uSpacing: { value: 0 }, uHalfSize: { value: 0 }, uHalfStroke: { value: 0 },
        uCrossBrightness: { value: 1 }, uClayBrightness: { value: 1 }, uClayDetail: { value: 1 },
        uExposure: { value: 1 }, uGlass: { value: true },
      },
      vertexShader, fragmentShader,
    });
    this.survey.material.depthTest = this.survey.material.depthWrite = false;
    this.uniforms = this.survey.uniforms;
    this.glass = createScanGlass(this.survey);
    this.settings = settings;
    this.progress = settings.enabled ? 0 : 1;
    this.playing = false;
    this.captureSource = true;
    this.applySettings();
  }

  applySettings() {
    const u = this.uniforms, s = this.settings;
    u.uScanColor.value.set(s.color);
    u.uLineWidth.value = s.lineWidth;
    u.uLineBrightness.value = s.lineBrightness;
    u.uTrail.value = s.trail;
    // Controls show full centimetres. The shader works in metres from the
    // middle of each mark. Keep adjacent crosses separate at tight spacing.
    u.uSpacing.value = s.spacing / 100;
    u.uHalfSize.value = Math.min(s.crossSize, s.spacing * .95) / 200;
    u.uHalfStroke.value = Math.min(s.stroke / 200, u.uHalfSize.value);
    u.uCrossBrightness.value = s.crossBrightness;
    u.uClayBrightness.value = s.clayBrightness;
    u.uClayDetail.value = s.clayDetail;
    const glass = this.glass.uniforms;
    u.uGlass.value = s.glassEnabled;
    glass.uRefraction.value = s.refraction;
    glass.uDispersion.value = s.dispersion;
    glass.uSheen.value = s.sheen;
    glass.uFlutter.value = s.flutter;
    if (!s.glassEnabled) this.releaseTarget();
  }

  replay() {
    this.progress = 0;
    this.captureSource = true;
    this.playing = true;
  }

  seek(fraction) {
    if (this.progress === 1) this.captureSource = true;
    this.progress = MathUtils.clamp(fraction, 0, 1);
    this.playing = false;
  }

  finish() {
    this.progress = 1;
    this.playing = this.enabled = false;
    this.radius = null;
    this.releaseTarget();
  }

  update(dt, camera, buffer, startEye) {
    // Normalized progress lets a duration change preserve the current frame.
    if (!this.enabled && this.progress === 1) return;
    if (this.playing) this.progress += dt / this.settings.duration;
    if (this.progress >= 1) return this.finish();
    this.enabled = true;
    const u = this.uniforms;
    // A camera switch or resize shouldn't move a wave already in flight.
    if (this.captureSource) {
      u.uSource.value.copy(startEye);
      this.captureSource = false;
    }
    this.radius = scanRadius(this.progress, u.uSource.value);
    u.uRadius.value = this.radius;
    u.uFade.value = MathUtils.smoothstep(this.progress, .89, 1);
    u.tDepth.value = buffer.depthTexture;
    u.uTexel.value.set(1 / buffer.width, 1 / buffer.height);
    u.uEye.value.copy(camera.position);
    u.uClipToWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.glass.uniforms.uWorldToView.value.setFromMatrix4(camera.matrixWorldInverse);
    this.glass.uniforms.uPhase.value = this.progress * this.settings.flutterRate;
  }

  render(renderer, writeBuffer, readBuffer) {
    // Keep the clay and lit room in linear color until the final pass. The
    // glass samples the finished scan, including its crosses and depth edges.
    this.uniforms.uExposure.value = Math.max(.01, renderer.toneMappingExposure);
    if (!this.settings.glassEnabled) {
      this.survey.renderToScreen = this.renderToScreen;
      this.survey.render(renderer, writeBuffer, readBuffer);
      return;
    }
    this.target ??= new WebGLRenderTarget(readBuffer.width, readBuffer.height, {
      type: HalfFloatType, depthBuffer: false,
    });
    this.target.setSize(readBuffer.width, readBuffer.height);
    this.survey.renderToScreen = false;
    this.survey.render(renderer, this.target, readBuffer);
    this.glass.renderToScreen = this.renderToScreen;
    this.glass.render(renderer, writeBuffer, this.target);
  }

  releaseTarget() {
    this.target?.dispose();
    this.target = null;
    this.glass.uniforms.tDiffuse.value = null;
  }

  dispose() {
    this.releaseTarget();
    this.glass.dispose();
    this.survey.dispose();
  }
}
