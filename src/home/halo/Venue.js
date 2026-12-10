import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HAZE, hazeMaterial } from './Haze.js';

/**
 * Polished-concrete reflection: the mirrored scene (rendered at reduced resolution, mipmapped), blurred by a
 * LOW-FREQUENCY reflectivity map (broad wetter / duller zones a few metres across, no small speckle), streaked
 * vertically like a real glossy floor, and dimmed by the haze between the camera and the floor.
 */
const GlossyFloorShader = {
  name: 'GlossyFloor',
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    tRough: { value: null }, uStrength: { value: 1.0 }, uBlur: { value: 1.0 }, uMaxLod: { value: 7.0 },
    uTextureScale: { value: 1.0 }, uStains: { value: 0.74 }, uSmudges: { value: 0.38 },
    uGrain: { value: 0.18 }, uSmudgeSoftness: { value: 0.7 }, uRoughnessBias: { value: 0.0 },
    uFogDensity: { value: 0.0 },
  },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUvProj; varying vec2 vUv; varying vec3 vWorld;
    void main() {
      vUv = uv;
      vUvProj = textureMatrix * vec4(position, 1.0);
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform sampler2D tRough;
    uniform float uStrength, uBlur, uMaxLod, uFogDensity;
    uniform float uTextureScale, uStains, uSmudges, uGrain, uSmudgeSoftness, uRoughnessBias;
    varying vec4 vUvProj; varying vec2 vUv; varying vec3 vWorld;
    void main() {
      vec2 sourceUv = (vUv - 0.5) * uTextureScale + 0.5;
      vec4 surface = texture(tRough, sourceUv);
      float smudge = texture(tRough, sourceUv, uSmudgeSoftness).b;
      float rough = clamp(surface.g + uRoughnessBias + surface.r * uStains * 0.12
        + smudge * uSmudges * 0.09 + (surface.a - 0.5) * uGrain * 0.10, 0.0, 0.9);
      vec3 V = cameraPosition - vWorld;
      float dist = length(V);
      V /= dist;
      float F = 0.04 + 0.96 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
      vec2 uv = vUvProj.xy / vUvProj.w;
      float lod = clamp(uBlur * (1.2 + rough * 14.0), 0.0, uMaxLod);
      vec3 acc = vec3(0.0); float ws = 0.0;
      for (int t = -4; t <= 4; t++) {
        float o = float(t) * (0.003 + rough * 0.028) * uBlur;
        float w = exp(-float(t * t) * 0.18);
        acc += textureLod(tDiffuse, uv + vec2(0.0, o), lod).rgb * w;
        ws += w;
      }
      float polish = clamp(1.0 - (rough - 0.04) / 0.32, 0.25, 1.0);
      float T = exp(-uFogDensity * dist);
      gl_FragColor = vec4(acc / ws * F * polish * uStrength * T, 1.0);
    }`,
};

/** Packed surface detail for the concrete and glass: patches, roughness, smudges, and grain. */
function lowFrequencyRoughness(W = 24, size = 256, seed = 7) {
  const hash = (x, y) => {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const vnoise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const sx = Math.round(size * W / 24);
  const data = new Uint8Array(sx * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < sx; i++) {
    const x = (i / sx) * W, y = (j / size) * 32;                            // metres
    let n = 0.6 * vnoise(x / 6.0, y / 6.0) + 0.28 * vnoise(x / 2.6 + 17, y / 2.6 + 3) + 0.12 * vnoise(x / 1.2 + 5, y / 1.2 + 11);
    n = Math.min(1, Math.max(0, (n - 0.25) / 0.55));
    const rough = 0.05 + 0.17 * n * n * (3 - 2 * n);
    const patch = 0.56 * vnoise(x / 1.8 + 43, y / 1.4) + 0.29 * vnoise(x / 0.64, y / 0.53 + 9) + 0.15 * vnoise(x / 0.27, y / 0.34);
    const stain = Math.min(1, Math.max(0, (patch - 0.49) / 0.30));
    const drag = vnoise((x + y * 0.35) / 0.22, y / 1.7 + 16);
    const smear = Math.max(0, (drag - 0.33) / 0.67) * vnoise(x / 1.4 + 8, y / 1.05 + 91);
    const grain = vnoise(x / 0.12 + 24, y / 0.14 + 7);
    const o = (j * sx + i) * 4;
    data[o] = Math.round(stain * stain * 255);
    data[o + 1] = Math.round(rough * 255);
    data[o + 2] = Math.round(smear * 255);
    data[o + 3] = Math.round(grain * 255);
  }
  const t = new THREE.DataTexture(data, sx, size);
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const KEEP = new Set(['Floor', 'Laptop_Screen', 'Desk_Screen', 'Blink_LEDs']);    // meshes the app talks to; the rest is merged

function signature(m) {
  return [m.type, m.color?.getHexString(), m.roughness?.toFixed(2), m.metalness?.toFixed(2), m.emissive?.getHexString(),
    m.emissiveIntensity?.toFixed(2), m.map?.uuid, m.transparent].join('|');
}

/** Rough non-metals look the same with Lambert shading (no specular lobe) at a fraction of the cost. */
function cheapen(m) {
  if (!m.isMeshStandardMaterial || m.roughness < 0.75 || m.metalness > 0.25 || m.transparent) return m;
  return new THREE.MeshLambertMaterial({ name: m.name, color: m.color, map: m.map, emissive: m.emissive,
    emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity, side: m.side });
}

export async function loadVenue(url, renderer, { roomWidth = 24 } = {}) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const cameras = {};
  const meshes = [];
  root.traverse((o) => {
    if (o.isCamera) cameras[(o.name || o.parent?.name || 'cam').replace(/\.\d+$/, '')] = o;
    if (o.isMesh) meshes.push(o);
  });

  // ---- materials: front faces only, no env, dedupe identical ones, cheap shading where it does not show
  const canon = new Map();
  let floorSrc = null;
  for (const o of meshes) {
    let m = o.material;
    m.side = THREE.FrontSide;      // Blender exports everything double-sided; the floor's underside would hide the mirror view
    if (m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = 1.0;
    m.envMapIntensity = 0.0;
    if (o.name === 'Floor') {      // reflections come from the reflector; keep direct-light highlights broad and dim
      floorSrc = m;
      m.roughnessMap = null; m.roughness = 0.85; m.metalness = 0;
    }
    const key = signature(m);
    if (!canon.has(key)) canon.set(key, hazeMaterial(cheapen(m)));
    o.material = canon.get(key);
  }

  // ---- merge every static mesh into as few draws as possible (118 primitives -> ~35 draws):
  //   textured / emissive materials: one draw per material
  //   plain materials: one draw per (shading model, roughness step, metalness step), base colour moved to vertex colours
  const shared = new Map();
  const plainKey = (m) => {
    if (m.map || m.emissiveMap || (m.emissive && m.emissive.getHex() !== 0) || m.transparent) return null;
    if (m.isMeshLambertMaterial) return 'lambert';
    if (!m.isMeshStandardMaterial) return null;
    return `std|${Math.round(m.roughness * 10) / 10}|${m.metalness < 0.15 ? 0 : m.metalness < 0.6 ? 0.35 : 1}`;
  };
  const sharedMaterial = (key, m) => {
    if (!shared.has(key)) {
      const s = key === 'lambert' ? new THREE.MeshLambertMaterial({ vertexColors: true })
        : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: +key.split('|')[1], metalness: +key.split('|')[2], envMapIntensity: 0 });
      s.name = 'shared:' + key;
      shared.set(key, hazeMaterial(s));
    }
    return shared.get(key);
  };
  const groups = new Map(), kept = [];
  for (const o of meshes) {
    if (KEEP.has(o.name)) { kept.push(o); continue; }
    const pk = plainKey(o.material);
    const material = pk ? sharedMaterial(pk, o.material) : o.material;
    const want = pk ? ['position', 'normal'] : ['position', 'normal', 'uv'];
    const attrs = Object.keys(o.geometry.attributes).filter((k) => want.includes(k)).sort();
    if (pk) attrs.push('color');
    const key = material.uuid + '|' + attrs.join(',');
    if (!groups.has(key)) groups.set(key, { material, attrs, list: [] });
    groups.get(key).list.push(o);
  }
  const merged = new THREE.Group();
  merged.name = 'VenueMerged';
  for (const { material, attrs, list } of groups.values()) {
    const geos = list.map((o) => {
      let g = o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!attrs.includes(k)) g.deleteAttribute(k);
      if (attrs.includes('color')) {                     // the source material's colour, per vertex (linear)
        const n = g.attributes.position.count, c = o.material.color, col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
      if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
      g.morphAttributes = {};
      return g.applyMatrix4(o.matrixWorld);
    });
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!geo) { console.warn('merge failed for', material.name); continue; }
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = 'merged:' + material.name;
    mesh.matrixAutoUpdate = false;
    merged.add(mesh);
  }
  const scene = new THREE.Group();
  scene.name = 'Venue';
  scene.add(merged);
  for (const o of kept) scene.attach(o);
  for (const c of Object.values(cameras)) scene.attach(c);
  const floor = kept.find((o) => o.name === 'Floor') || null;
  // the operator's screen: the laptop (flat venue) or the desk monitor (arc venue)
  const laptopScreen = kept.find((o) => o.name === 'Desk_Screen') || kept.find((o) => o.name === 'Laptop_Screen') || null;
  const blink = kept.find((o) => o.name === 'Blink_LEDs');
  const blinkTime = blink ? blinkingLEDs(blink) : null;

  // ---- glossy floor
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const reflector = new Reflector(new THREE.PlaneGeometry(roomWidth, 32), {
    textureWidth: Math.round(size.x / 3), textureHeight: Math.round(size.y / 3), clipBias: 0.002, multisample: 0,
    shader: GlossyFloorShader,
  });
  reflector.name = 'FloorReflection';
  reflector.rotateX(-Math.PI / 2);
  reflector.position.y = 0.001;
  const rt = reflector.getRenderTarget();
  rt.texture.generateMipmaps = true;
  rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
  reflector.material.uniforms.tRough.value = lowFrequencyRoughness(roomWidth);
  reflector.material.uniforms.uBlur.value = 1.0;
  reflector.material.transparent = true;
  reflector.material.blending = THREE.AdditiveBlending;
  reflector.material.depthWrite = false;
  reflector.renderOrder = 5;
  scene.add(reflector);

  const stats = { draws: merged.children.length + kept.length, materials: new Set(merged.children.map((m) => m.material)).size + kept.length,
    sourcePrimitives: meshes.length, sourceMaterials: canon.size };
  return { root: scene, cameras, floor, laptopScreen, blinkTime, reflector, stats, floorSrc };
}

/**
 * Equipment LEDs (the server rack and the PC in the arc venue): one mesh of small quads whose uv says how each one
 * behaves - uv.x a random phase, uv.y the mode: 0 steady, 0.25 slow breathing (status), 0.5 disk activity (short
 * random bursts), 0.75 network (fast flicker). HDR blue, so the bloom picks them up. Returns the time uniform.
 */
const _v2 = new THREE.Vector2();
function blinkingLEDs(mesh) {
  const time = { value: 0 }, viewH = { value: 1000 };
  const g = mesh.geometry;
  g.setAttribute('aLed', g.attributes.uv);
  // each LED quad's centre and size, so the shader can keep it at least ~1.5 px wide: from the Start view a 4 mm
  // LED is under half a pixel and would drop in and out of the raster instead of reading as a small bright point
  const pos = g.attributes.position, n = pos.count, idx = g.index ? g.index.array : null;
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const tri = idx ? idx.length : n;
  for (let t = 0; t < tri; t += 3) {
    const v0 = idx ? idx[t] : t, r0 = find(v0);
    for (let k = 1; k < 3; k++) { const r = find(idx ? idx[t + k] : t + k); if (r !== r0) parent[r] = r0; }
  }
  const sum = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let e = sum.get(r);
    if (!e) sum.set(r, e = { x: 0, y: 0, z: 0, c: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] });
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    e.x += p[0]; e.y += p[1]; e.z += p[2]; e.c++;
    for (let k = 0; k < 3; k++) { e.min[k] = Math.min(e.min[k], p[k]); e.max[k] = Math.max(e.max[k], p[k]); }
  }
  const centre = new Float32Array(n * 3), size = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const e = sum.get(find(i));
    centre.set([e.x / e.c, e.y / e.c, e.z / e.c], i * 3);
    const d = [0, 1, 2].map((k) => e.max[k] - e.min[k]).sort((a, b) => b - a);
    size[i] = Math.max(1e-4, d[1]);                                     // the quad's short side
  }
  g.setAttribute('aCentre', new THREE.BufferAttribute(centre, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 0.42, 1.0).multiplyScalar(9) });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLedTime = time;
    sh.uniforms.uViewH = viewH;
    sh.vertexShader = 'attribute vec2 aLed;\nattribute vec3 aCentre;\nattribute float aSize;\nuniform float uViewH;\nvarying vec2 vLed;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vLed = aLed;
  {
    float depth = max(0.05, -(modelViewMatrix * vec4(aCentre, 1.0)).z);
    float px = 2.0 * depth / (projectionMatrix[1][1] * uViewH);       // one pixel, in metres, at the LED
    transformed = aCentre + (position - aCentre) * max(1.0, 1.5 * px / aSize);
  }`);
    sh.fragmentShader = /* glsl */`uniform float uLedTime;
varying vec2 vLed;
float ledHash(float x) { return fract(sin(x * 127.1 + 311.7) * 43758.5453); }
float ledLevel(vec2 l, float t) {
  float ph = l.x * 97.0;
  if (l.y < 0.125) return 1.0;                                                    // steady
  if (l.y < 0.375) return 0.35 + 0.65 * (0.5 + 0.5 * sin(t * 1.4 + ph));           // breathing
  if (l.y < 0.625) return mix(0.04, 1.0, step(0.62, ledHash(floor(t * 9.0 + ph) + ph)));          // disk bursts
  return mix(0.05, 1.0, step(0.4, ledHash(floor(t * 22.0 + ph * 3.0) * 1.37 + ph)));              // network
}
` + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * ledLevel( vLed, uLedTime ), opacity );');
  };
  m.customProgramCacheKey = () => 'blinking-leds';
  // the pixel size follows whatever is being drawn (the main view or the floor reflection)
  mesh.onBeforeRender = (r) => { const t = r.getRenderTarget(); viewH.value = t ? t.height : r.getDrawingBufferSize(_v2).y; };
  mesh.material = hazeMaterial(m);
  return time;
}

/**
 * Lights that follow the content: the LED frame is reduced on the GPU to RX x RY regional averages, read back
 * asynchronously (no pipeline stall), and drives point lights placed inside the lattice. The hall, floor and the
 * figure's rim are lit by whatever the display shows. The same averages colour the haze (4 columns).
 */
export class ContentLights {
  constructor(scene, frame, { rx = 4, ry = 2, gain = 2500, beadGain = () => 1 } = {}) {
    this.frame = frame;
    this.rx = rx; this.ry = ry; this.gain = gain;
    this.beadGain = beadGain;
    this.hazeGlow = 3;
    this.enabled = true;
    const lat = frame.lat, box = lat.box;
    // a point in the volume from fractions (across, up, front -> back): box, or along the arc
    const at = (u, v, w, out) => (lat.arc
      ? out.copy(lat.arc.point(u * (lat.nx - 1), w * (lat.ny - 1), v * (lat.nz - 1)))
      : out.set(box.min.x + u * box.size.x, box.min.y + v * box.size.y, box.max.z - w * box.size.z));
    this.lights = [];
    for (let y = 0; y < ry; y++) for (let x = 0; x < rx; x++) {
      const l = new THREE.PointLight(0xffffff, 0, 0, 2);
      at((x + 0.5) / rx, (y + 0.5) / ry, 0.25, l.position);
      scene.add(l);
      this.lights.push(l);
    }
    for (let x = 0; x < 4; x++) {                // haze sources: 4 columns through the middle of the volume
      at((x + 0.5) / 4, 0.5, 0.5, HAZE.uHazePos.value[x]);
    }
    HAZE.uHazeSoft.value = Math.max(box.size.y, box.size.z) * 0.35;
    this.rt = new THREE.WebGLRenderTarget(rx * ry, 1, { depthBuffer: false });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uFrame: { value: frame.target.texture }, uGrid: frame.shared.uGrid, uCols: frame.shared.uCols,
        uR: { value: new THREE.Vector2(rx, ry) } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        uniform sampler2D uFrame; uniform vec3 uGrid; uniform float uCols; uniform vec2 uR;
        void main() {
          int r = int(gl_FragCoord.x);
          int rx = int(uR.x), ry = int(uR.y), nx = int(uGrid.x), ny = int(uGrid.y), nz = int(uGrid.z), cols = int(uCols);
          int x0 = (r % rx) * nx / rx, x1 = ((r % rx) + 1) * nx / rx;
          int k0 = (r / rx) * nz / ry, k1 = ((r / rx) + 1) * nz / ry;
          vec3 acc = vec3(0.0); float n = 0.0;
          for (int j = 0; j < 64; j += 2) { if (j >= ny) break;
            for (int i = x0; i < x1; i += 2) for (int k = k0; k < k1; k += 2) {
              acc += texelFetch(uFrame, ivec2((j % cols) * nx + i, (j / cols) * nz + k), 0).rgb; n += 1.0; } }
          gl_FragColor = vec4(clamp(acc / max(n, 1.0) * 4.0, 0.0, 1.0), 1.0);   // x4 headroom for 8-bit readback
        }`,
    });
    this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.buf = new Uint8Array(rx * ry * 4);
    this.pending = false;
    this.n = 0;
    this.target = this.lights.map(() => new THREE.Color(0, 0, 0));
    this.smooth = this.lights.map(() => new THREE.Color(0, 0, 0));
  }

  update(renderer) {
    if (!this.enabled) { for (const l of this.lights) l.intensity = 0; HAZE.uHazeCol.value.forEach((v) => v.set(0, 0, 0)); return; }
    this.n++;
    if (!this.pending && this.n % 3 === 0) {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(this.rt);
      renderer.render(this.scene, this.cam);
      renderer.setRenderTarget(prev);
      this.pending = true;
      renderer.readRenderTargetPixelsAsync(this.rt, 0, 0, this.rx * this.ry, 1, this.buf).then(() => {
        this.pending = false;
        this.lights.forEach((l, i) => this.target[i].setRGB(this.buf[i * 4] / 1020, this.buf[i * 4 + 1] / 1020, this.buf[i * 4 + 2] / 1020));
      }).catch(() => { this.pending = false; });
    }
    this.lights.forEach((l, i) => {
      const t = this.target[i];
      this.smooth[i].lerp(t, 0.25);
      const s = this.smooth[i];
      const lum = Math.max(s.r, s.g, s.b);
      if (lum > 1e-5) l.color.setRGB(s.r / lum, s.g / lum, s.b / lum);
      l.intensity = lum * this.gain;
    });
    // haze: column x = average of its regions, scaled like the beads (frame value x bead gain)
    const k = 0.03 * this.hazeGlow * this.beadGain();
    for (let x = 0; x < 4; x++) {
      const v = HAZE.uHazeCol.value[x].set(0, 0, 0);
      let n = 0;
      for (let y = 0; y < this.ry; y++) for (let xx = 0; xx < this.rx; xx++) {
        if (Math.floor(xx * 4 / this.rx) !== x) continue;
        const s = this.smooth[y * this.rx + xx];
        v.x += s.r; v.y += s.g; v.z += s.b; n++;
      }
      v.multiplyScalar(k / Math.max(n, 1));
    }
  }
}
