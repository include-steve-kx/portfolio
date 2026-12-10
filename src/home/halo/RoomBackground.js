import * as THREE from 'three';
import { Layer } from './voxel/VoxelFrame.js';

// The Halo Lattice preview's two background fields.
const fields = {
  halo: /* glsl */`
uniform float uSpeed;
vec4 layerColor(Voxel v) {
  float t = uTime * uSpeed;
  vec3 c = vec3(0.0, 6.0, 4.3);
  float tl = radians(38.0), a = 7.4, b = 2.6, tube = 0.9;
  vec3 q = v.B - c;
  float u = q.x, vv = q.y * cos(tl) + q.z * sin(tl), w = -q.y * sin(tl) + q.z * cos(tl);
  float r = sqrt((u / a) * (u / a) + (vv / b) * (vv / b));
  float g = sqrt(pow(u / (a * a), 2.0) + pow(vv / (b * b), 2.0)) / max(r, 1e-6);
  float din = (r - 1.0) / max(g, 1e-6);
  float d = length(vec2(din, w));
  vec3 B = v.B;
  float warp = (sin(1.3 * B.x + 0.7 * B.y + 0.4 * t) + sin(0.9 * B.y - 1.1 * B.z + 1.7 - 0.3 * t) + sin(1.7 * B.z + 0.6 * B.x + 0.4)) / 3.0;
  d += 0.35 * warp;
  float phi = atan(vv / b, u / a), psi = atan(w, din);
  float rib = 0.5 + 0.5 * sin(phi * 7.0 + psi * 2.0 + 0.8 - 0.8 * t);
  float shell = exp(-pow((d - tube) / 0.2, 2.0)) * (0.15 + 0.85 * rib * rib);
  float inner = 0.12 * exp(-pow(d / 0.3, 2.0));
  float br = pow(clamp(shell + inner, 0.0, 1.0), 1.1);
  float h = hash13(vec3(v.idx));
  float tw = 0.5 + 0.5 * sin(t * 2.0 + h * 60.0);
  float spark = h < 0.0015 ? mix(0.03, 0.09, fract(h * 977.0)) * tw : 0.0;
  float floorGlow = 0.0007 + 0.005 * exp(-(B.z - 0.7) / 0.45);
  br = max(br + spark, floorGlow);
  vec3 deep = vec3(0.05, 0.18, 1.0), cyan = vec3(0.12, 0.72, 1.0), blue = vec3(0.22, 0.35, 1.0), core = vec3(0.8, 0.92, 1.0);
  float t1 = clamp((br - 0.03) / 0.15, 0.0, 1.0), t2 = clamp((br - 0.7) / 0.3, 0.0, 1.0);
  float hue = 0.5 + 0.5 * sin(phi + 0.6);
  vec3 ribc = mix(blue, cyan, hue);
  vec3 col = mix(deep, mix(ribc, core, t2), t1);
  if (spark > 0.0 && t1 < 0.5) col = vec3(0.75, 0.88, 1.0);
  return vec4(col * br, 1.0);
}`,
  stars: /* glsl */`
uniform float uSpeed;
vec4 layerColor(Voxel v) {
  float h = hash13(vec3(v.idx) + 17.0);
  if (h > 0.002) return vec4(0.0);
  float tw = 0.5 + 0.5 * sin(uTime * uSpeed * 1.7 + h * 3000.0);
  return vec4(vec3(0.55, 0.75, 1.0) * 0.12 * tw * tw, 1.0);
}`,
};

class BackgroundField extends Layer {
  constructor(preset) {
    super({ name: preset, blend: 'max' });
    this.preset = preset;
    this.time = { value: 0 };
  }

  attach(frame) {
    super.attach(frame);
    // The field clock is independent of the frame clock so changing speed keeps the current phase.
    this.makeMaterial(frame, fields[this.preset], { uTime: this.time, uSpeed: { value: 1 } });
  }
}

function makeStars() {
  const random = THREE.MathUtils.seededRandom;
  random(6451);
  const vertices = new Float32Array(750 * 3);
  for (let i = 0; i < vertices.length; i += 3) {
    vertices[i] = (random() - 0.5) * 38;
    vertices[i + 1] = (random() - 0.5) * 8;
    vertices[i + 2] = random() - 0.5;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    color: 0x95c2ff, size: 0.05, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
}

function makeHalo() {
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 8, 160), new THREE.MeshBasicMaterial({
    color: 0x3e98f3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  halo.scale.set(7.4, 2.6, 1);
  return halo;
}

export class RoomBackground {
  constructor(scene, frame, lattice) {
    Object.assign(this, { scene, frame, lattice });
    this.speed = 1;
    this.intensity = 1;
    this.time = 0;
  }

  set(preset) {
    this.dispose();
    if (preset === 'none') return;
    if (this.frame) {
      this.layer = new BackgroundField(preset);
      this.layer.attach(this.frame);
      this.frame.layers.unshift(this.layer);
      this.frame.dirty = true;
    } else {
      const { arc, box } = this.lattice;
      this.object = preset === 'stars' ? makeStars() : makeHalo();
      this.object.position.set(0, box.center.y + 0.25, -arc.cy - arc.r0 - box.size.z - 1.6);
      this.object.renderOrder = -2;
      this.scene.add(this.object);
    }
  }

  update(dt) {
    this.time += dt * this.speed;
    if (this.layer) {
      if (this.layer.time.value !== this.time) this.layer.dirty = true;
      this.layer.time.value = this.time;
      const intensity = this.intensity * (this.layer.preset === 'halo' ? 0.35 : 1);
      if (intensity !== this.layer.intensity) this.layer.intensity = intensity;
    }
    if (this.object?.isPoints) {
      this.object.material.opacity = this.intensity * (0.35 + 0.12 * Math.sin(this.time * 1.7));
    } else if (this.object) {
      this.object.material.opacity = this.intensity * (0.62 + 0.12 * Math.sin(this.time * 2));
      this.object.rotation.y = 0.5 + 0.25 * Math.sin(this.time * 0.4);
      this.object.rotation.z = this.time * 0.16;
    }
  }

  dispose() {
    if (this.layer) this.frame.remove(this.layer);
    if (this.object) {
      this.object.removeFromParent();
      this.object.geometry.dispose();
      this.object.material.dispose();
    }
    this.layer = this.object = null;
  }
}
