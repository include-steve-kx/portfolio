import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const vertexShader = /* glsl */`
varying vec2 vUv;
varying vec3 vPosition, vNormal;
void main() {
  vUv = uv;
  vPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPosition, 1.0);
}`;

const railPalette = /* glsl */`
uniform sampler2D uPalette;
uniform float uPaletteCount, uRailStart, uArcSpan;
uniform float uStopAngles[5];
vec3 railColor(float u) {
  float theta = (u * 2.0 - 1.0) * uArcSpan;
  float project = uRailStart;
  for (int i = 0; i < 4; i++) project += smoothstep(uStopAngles[i], uStopAngles[i + 1], theta);
  return texture2D(uPalette, vec2((project + 0.5) / uPaletteCount, 0.5)).rgb;
}`;

const paneFragment = /* glsl */`
${railPalette}
uniform sampler2D uRoughness, uPebbles;
uniform float uFront, uSeams, uPanelGap, uFrontOpacity, uRearOpacity, uReflection, uRoughnessBias, uRoomGlow;
uniform float uTextureScale, uStains, uSmudges, uGrain, uSmudgeSoftness, uPebbleScale, uTextureDepth;
uniform float uWireStrength, uWirePitch;
uniform vec3 uTint;
uniform vec2 uMetres;
varying vec2 vUv;
varying vec3 vPosition, vNormal;
#ifdef TRANSMISSION
uniform sampler2D uSceneColor, uSceneDepth;
uniform vec2 uSceneTexel;
uniform float uRefraction, uTransmissionBlur, uPixelRatio;
#endif

float reflectedLamp(vec3 normal, vec3 bumped, vec3 eye, vec3 source, float tightness) {
  vec3 halfAngle = normalize(eye + normalize(source - vPosition));
  float envelope = 1.0 - max(dot(normal, halfAngle), 0.0);
  float glint = 1.0 - max(dot(bumped, halfAngle), 0.0);
  return exp2(-tightness * glint - 210.0 * envelope);
}

void main() {
  #ifdef TRANSMISSION
    vec2 screenUv = gl_FragCoord.xy * uSceneTexel;
    if (texture2D(uSceneDepth, screenUv).r + 0.000002 < gl_FragCoord.z) discard;
  #endif

  // Each wall has three equal panes with radial joints mirrored at x = 0.
  float seamMetres = abs(fract((vUv.x - 0.5) * 3.0) - 0.5) * uMetres.x / 3.0;
  float halfGap = uPanelGap * 0.5;
  if (seamMetres < halfGap) discard;
  float bevel = (1.0 - smoothstep(halfGap, halfGap + 0.062, seamMetres)) * uSeams;

  vec2 metres = vUv * uMetres;
  vec2 patternedUv = metres * uPebbleScale + vec2(0.0, 0.27 * uFront);
  vec2 slope = texture2D(uPebbles, patternedUv).rg * 2.0 - 1.0;
  vec2 grain = texture2D(uPebbles, patternedUv * 2.19 + 0.57).rg * 2.0 - 1.0;
  slope += uGrain * grain;

  vec2 texUv = (vUv - 0.5) * vec2(1.08, 0.66) * uTextureScale + vec2(0.5, 0.58 + uFront * 0.17);
  vec4 surface = texture2D(uRoughness, texUv);
  float wipe = texture2D(uRoughness, texUv * vec2(1.42, 0.86) + vec2(0.11, 0.52), uSmudgeSoftness).b;
  float stain = smoothstep(0.11, 0.55, surface.r) * uStains;
  float smear = smoothstep(0.20, 0.64, wipe) * uSmudges;
  float marks = stain * 0.11 + smear * 0.10;
  float roughness = clamp(surface.g + uRoughnessBias + marks * 1.5, 0.0, 1.0);

  vec3 eye = normalize(cameraPosition - vPosition);
  vec3 normal = normalize(vNormal);
  if (dot(eye, normal) < 0.0) normal *= -1.0;
  vec3 tangent = vec3(normal.z, 0.0, -normal.x);
  vec3 relief = tangent * slope.x + vec3(0.0, slope.y, 0.0);
  vec3 bumped = normalize(normal + relief * uTextureDepth);
  float grazing = 1.0 - clamp(dot(normal, eye), 0.0, 1.0);
  float fresnel = 0.040 + 0.96 * pow(grazing, 5.0);
  float tightness = mix(240.0, 45.0, roughness);
  float key = reflectedLamp(normal, bumped, eye, vec3(-6.0, 6.7, 5.5), tightness);
  float fill = reflectedLamp(normal, bumped, eye, vec3(6.5, 4.0, 6.4), tightness * 0.85);
  vec3 reflection = (vec3(1.0, 0.93, 0.79) * key * 5.3 + vec3(0.64, 0.81, 1.0) * fill * 2.6)
    * fresnel * uReflection * mix(0.36, 1.0, uFront);
  vec3 rim = mix(vec3(0.31, 0.40, 0.43), railColor(vUv.x), 0.28);
  reflection += rim * (fresnel * grazing * 0.53 + bevel * 0.15) * uReflection;

  vec2 cells = metres / uWirePitch;
  vec2 footprint = max(fwidth(cells), vec2(0.0001));
  vec2 line = abs(fract(cells + 0.5) - 0.5);
  vec2 wireMask = 1.0 - smoothstep(vec2(0.014), vec2(0.014) + footprint, line);
  float wire = max(wireMask.x, wireMask.y) * (1.0 - smoothstep(0.22, 0.55, max(footprint.x, footprint.y))) * uWireStrength;
  float absorption = mix(uRearOpacity, uFrontOpacity, uFront) + marks + fresnel * 0.26;

  #ifdef TRANSMISSION
    vec2 offset = slope * uTextureDepth * uRefraction * (0.8 + 0.7 * grazing) * uSceneTexel * uPixelRatio;
    vec2 refracted = clamp(screenUv + offset, uSceneTexel, 1.0 - uSceneTexel);
    if (texture2D(uSceneDepth, refracted).r + 0.000002 < gl_FragCoord.z) refracted = screenUv;
    vec2 blur = vec2(0.81, 0.57) * uSceneTexel * uPixelRatio * uTransmissionBlur * (0.5 + roughness + marks * 4.0);
    vec3 throughGlass = texture2D(uSceneColor, refracted).rgb * 0.66;
    throughGlass += (texture2D(uSceneColor, refracted - blur).rgb + texture2D(uSceneColor, refracted + blur).rgb) * 0.17;
    vec3 transmitted = throughGlass * (1.0 - clamp(absorption + wire * 0.14, 0.0, 0.82));
    transmitted += uTint * (absorption * 0.33 + wire * 0.06);
    gl_FragColor = vec4(transmitted + reflection * uRoomGlow, 1.0);
  #else
    float alpha = clamp(absorption + wire * 0.18 + bevel * 0.20 + max(reflection.r, max(reflection.g, reflection.b)), 0.0, 0.78);
    gl_FragColor = vec4(uTint * 0.38 + reflection * uRoomGlow / max(alpha, 0.01), alpha);
  #endif
}`;

const railFragment = /* glsl */`
${railPalette}
uniform float uRailStrength, uRailWidth, uBeamWidth, uRoomGlow;
varying vec2 vUv;
void main() {
  float width = uBeamWidth * uRailWidth;
  float beam = 1.0 - smoothstep(width * 0.13, width, vUv.y);
  if (beam < 0.002 || uRailStrength * uRoomGlow < 0.001) discard;
  gl_FragColor = vec4(railColor(vUv.x) * uRailStrength, beam * 0.78 * uRoomGlow);
}`;

function makePebbles() {
  const size = 128, heights = new Float32Array(size * size);
  const grids = [11, 23, 47].map((frequency, band) => {
    const values = new Float32Array(frequency * frequency);
    let seed = 4229 + band * 381;
    for (let i = 0; i < values.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      values[i] = seed / 4294967296;
    }
    return { frequency, values };
  });
  function heightAt(x, y, { frequency: f, values }) {
    const px = x * f / size, py = y * f / size;
    const x0 = Math.floor(px), y0 = Math.floor(py);
    const x1 = (x0 + 1) % f, y1 = (y0 + 1) % f;
    const sx = THREE.MathUtils.smoothstep(px - x0, 0, 1);
    const sy = THREE.MathUtils.smoothstep(py - y0, 0, 1);
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(values[y0 * f + x0], values[y0 * f + x1], sx),
      THREE.MathUtils.lerp(values[y1 * f + x0], values[y1 * f + x1], sx), sy);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      heights[y * size + x] = 0.64 * heightAt(x, y, grids[0]) + 0.25 * heightAt(x, y, grids[1]) + 0.11 * heightAt(x, y, grids[2]);
    }
  }
  const data = new Uint8Array(size * size * 4);
  const height = (x, y) => heights[((y + size) % size) * size + (x + size) % size];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = 128 + 119 * THREE.MathUtils.clamp((height(x + 1, y) - height(x - 1, y)) * 6, -1, 1);
      data[i + 1] = 128 + 119 * THREE.MathUtils.clamp((height(x, y + 1) - height(x, y - 1)) * 6, -1, 1);
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function arcGeometry(radius, centreZ, span, bottom, top) {
  const geometry = new THREE.PlaneGeometry(1, 1, 144, 1);
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const theta = (uv.getX(i) * 2 - 1) * span;
    position.setXYZ(i, radius * Math.sin(theta), THREE.MathUtils.lerp(bottom, top, uv.getY(i)), centreZ - radius * Math.cos(theta));
    normal.setXYZ(i, -Math.sin(theta), 0, Math.cos(theta));
  }
  return geometry;
}

/** Composite transmission from the existing color and depth buffers with two draws. */
export class PaneTransmission extends Pass {
  constructor(pane, camera) {
    super();
    this.camera = camera;
    this.scene = new THREE.Scene();
    this.scene.add(pane);
    this.uniforms = pane.material.uniforms;
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms),
      vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    }));
  }

  render(renderer, writeBuffer, readBuffer) {
    this.copy.material.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.uSceneColor.value = readBuffer.texture;
    this.uniforms.uSceneDepth.value = readBuffer.depthTexture;
    this.uniforms.uSceneTexel.value.set(1 / readBuffer.width, 1 / readBuffer.height);
    this.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(writeBuffer);
    this.copy.render(renderer);
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
  }

  dispose() { this.copy.material.dispose(); this.copy.dispose(); }
}

export class PaneSurface {
  constructor(roughness, layout, lighting, span, roomGlow) {
    this.span = span;
    this.uniforms = {
      uRoughness: { value: roughness }, uPebbles: { value: makePebbles() },
      uPalette: lighting.palette, uPaletteCount: lighting.count, uRoomGlow: roomGlow,
      uStopAngles: { value: layout.angles }, uRailStart: { value: 0 }, uArcSpan: { value: span },
      uRailStrength: { value: 0.5 }, uRailWidth: { value: 0.15 }, uSeams: { value: 0 }, uPanelGap: { value: 0.036 },
      uFrontOpacity: { value: 0.014 }, uRearOpacity: { value: 0.055 },
      uReflection: { value: 0.86 }, uRoughnessBias: { value: 0.09 }, uTint: { value: new THREE.Color('#76919a') },
      uTextureScale: { value: 0.25 }, uStains: { value: 0.20 }, uSmudges: { value: 0.15 },
      uGrain: { value: 2 }, uSmudgeSoftness: { value: 0.65 },
      uPebbleScale: { value: 2.5 }, uTextureDepth: { value: 0.15 },
      uWireStrength: { value: 0.35 }, uWirePitch: { value: 0.08 },
      uRefraction: { value: 3.8 }, uTransmissionBlur: { value: 0.72 },
    };
    this.meshes = [];
  }

  pane(radius, centreZ, bottom, top, front) {
    const geometry = arcGeometry(radius, centreZ, this.span, bottom, top);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...this.uniforms, uFront: { value: Number(front) },
        uMetres: { value: new THREE.Vector2(radius * this.span * 2, top - bottom) },
        uSceneColor: { value: null }, uSceneDepth: { value: null }, uSceneTexel: { value: new THREE.Vector2() },
        uPixelRatio: { value: 1 },
      },
      defines: front ? { TRANSMISSION: 1 } : {},
      vertexShader, fragmentShader: paneFragment, side: THREE.DoubleSide,
      depthWrite: false, depthTest: !front, transparent: !front,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = front ? 'Front wired glass' : 'Rear wired glass';
    mesh.renderOrder = -1;
    this.meshes.push(mesh);
    return mesh;
  }

  rails(radius, centreZ, bottom, top, front) {
    const band = (top - bottom) * 0.053;
    const lower = arcGeometry(radius, centreZ, this.span, bottom, bottom + band);
    const upper = arcGeometry(radius, centreZ, this.span, top - band, top);
    const { uv } = upper.attributes;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const geometry = mergeGeometries([lower, upper]);
    lower.dispose();
    upper.dispose();
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uBeamWidth: { value: front ? 0.20 : 0.12 } },
      vertexShader, fragmentShader: railFragment, side: THREE.DoubleSide,
      transparent: true, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = front ? 'Front glass light strips' : 'Rear glass light strips';
    mesh.renderOrder = front ? 3 : 0;
    this.meshes.push(mesh);
    return mesh;
  }

  dispose() {
    this.uniforms.uPebbles.value.dispose();
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
