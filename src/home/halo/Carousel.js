import * as THREE from 'three';
import { VoxelFrame, Layer } from './voxel/VoxelFrame.js';

/**
 * Keep the adjacent projects loaded and scroll them along a shared curve.
 *
 * In the LED room the visible slots are copied into the physical lattice.
 * The glass room places its native project meshes on the same curve.
 *
 * Projects are authored for the flat 129-column lattice, so each one renders into its own VoxelFrame on that
 * virtual flat lattice (`lat.flat`, the original box: positions, sizes and mappings are exactly as on the flat
 * display). The projects are laid side by side along the arc, `period` columns apart (129 + a 6-column dark
 * gap), and one pass (CarouselLayer) copies them onto the physical arc frame, shifted by the scroll position:
 *
 *   u = (i - centre column) + pos * period        the arc column i, unrolled into "project space"
 *   p = round(u / period)                         which project (unbounded; playlist[p mod n])
 *   x = u - p * period + 64                       its column (between two columns while moving: interpolated)
 *
 * Depth rows and heights map 1:1. The arc holds 225 columns, so the centred project plus parts of the projects
 * on each side are always lit: three slots are sampled (round(pos) - 1 .. + 1).
 *
 * Slots: projects within +-`preload` of the centre are loaded ahead; only the three on the display are rendered
 * (their videos play, the others are paused); slots further than `keep` are disposed. Content never notices:
 * a layer cannot tell a slot frame from the flat display's frame.
 *
 * Motion: `pos` is in projects (pos = 3 -> playlist[3] centred). Gestures drag it directly, then release() picks
 * the project to rest on and a critically damped spring glides there. step() / goTo() glide from code.
 */
const mod = (a, n) => ((a % n) + n) % n;

class CarouselLayer extends Layer {
  constructor(car) {
    super({ name: 'projects', blend: 'add' });
    this.car = car;
  }

  attach(frame) {
    super.attach(frame);
    const f = this.car.flat, a = frame.lat.arc;
    const tiles = Math.ceil(Math.sqrt(f.ny));                        // VoxelFrame atlas layout of a slot
    this.makeMaterial(frame, /* glsl */`
uniform sampler2D uS0, uS1, uS2;
uniform vec3 uOn;
uniform float uPos, uBase;
uniform vec4 uCar;                 // arc centre column, period, slot columns, slot atlas tiles per row
vec3 slotTexel(int s, int x, int j, int k) {
  int fx = int(uCar.z), tiles = int(uCar.w), nz = int(uGrid.z);
  ivec2 t = ivec2((j % tiles) * fx + x, (j / tiles) * nz + k);
  if (s == 0) return texelFetch(uS0, t, 0).rgb;
  if (s == 1) return texelFetch(uS1, t, 0).rgb;
  return texelFetch(uS2, t, 0).rgb;
}
vec4 layerColor(Voxel v) {
  float u = float(v.idx.x) - uCar.x + uPos * uCar.y;
  float p = floor(u / uCar.y + 0.5);
  int s = int(p - uBase) + 1;
  if (s < 0 || s > 2 || uOn[s] < 0.5) return vec4(0.0);
  float x = u - p * uCar.y + (uCar.z - 1.0) * 0.5;
  float x0 = floor(x), w = x - x0;
  int i0 = int(x0), last = int(uCar.z) - 1;
  vec3 c = vec3(0.0);
  if (i0 >= 0 && i0 <= last) c += (1.0 - w) * slotTexel(s, i0, v.idx.y, v.idx.z);
  if (w > 0.0 && i0 + 1 >= 0 && i0 + 1 <= last) c += w * slotTexel(s, i0 + 1, v.idx.y, v.idx.z);
  return vec4(c, 1.0);
}`, {
      uS0: { value: null }, uS1: { value: null }, uS2: { value: null }, uOn: { value: new THREE.Vector3() },
      uPos: { value: 0 }, uBase: { value: 0 },
      uCar: { value: new THREE.Vector4(a.center, a.period, f.nx, tiles) },
    });
  }
}

function videoOf(layer) {
  const v = layer?.texture?.image;
  return v instanceof HTMLVideoElement ? v : null;
}

export class Carousel {
  /**
   * @param {object} lattice     layout of the arc and its project slots
   * @param {object[]} playlist   catalog entries, in order
   * @param {function} createLayer  (entry, signal) -> Promise<Layer>
   */
  constructor(lattice, playlist, createLayer, { frame, createSlotFrame = () => new VoxelFrame(lattice.flat),
    onCurrent = () => {}, onLoad = () => {}, onError = () => {}, preload = 1, keep = 2, spring = 9, motion = true } = {}) {
    Object.assign(this, { frame, lattice, flat: lattice.flat, list: playlist, create: createLayer, createSlotFrame,
      onCurrent, onLoad, onError, preload, keep, spring });
    this.slots = new Map();                            // entry -> { entry, frame, layer, error, dead }
    this.visible = new Set();
    this.motion = motion;
    this.suspended = false;
    this.pos = 0; this.vel = 0; this.target = 0;
    this.mode = 'idle';                                // 'drag' (a finger moves pos) | 'settle' (spring) | 'idle'
    this.w = spring;
    this.base = null;                                  // round(pos) at the last recentre
    this._lastPos = NaN;
    this.layer = frame?.add(new CarouselLayer(this));
  }

  get n() { return this.list.length; }
  entryAt(p) { return this.list[mod(p, this.n)]; }
  /** Playlist index of the centred project. */
  get index() { return mod(Math.round(this.pos), this.n); }
  get current() { return this.entryAt(Math.round(this.pos)); }
  get currentSlot() { return this.slots.get(this.current) || null; }

  // ---------------------------------------------------------------- motion
  /** Where the carousel will come to rest: the glide's target, or the project under the centre. */
  get heading() { return this.mode === 'settle' && Number.isInteger(this.target) ? this.target : Math.round(this.pos); }

  /** Direct manipulation (a finger): pos follows exactly. */
  grab() { this.mode = 'drag'; this.vel = 0; }
  dragTo(p) { if (this.n > 1) { this.mode = 'drag'; this.pos = p; } }

  /** Smoothed following of a moving goal (the wheel: notches and trackpad deltas glide instead of jumping). */
  follow(goal, w = 16) {
    if (this.n <= 1) return;
    this.target = goal; this.mode = 'settle'; this.w = w;
  }

  /**
   * End of a gesture that started from project `anchor` and was heading for `goal`: rest on the project the
   * motion was going to. A gesture that moved at all moves at least one project (one wheel notch = next);
   * further than that, the nearest project wins, biased 0.15 toward the motion. `vel` (projects / s) carries a
   * flick's speed into the glide.
   */
  release({ anchor = this.heading, goal = this.pos, dir = 0, vel = 0 } = {}) {
    const moved = goal - anchor;
    dir = dir || Math.sign(vel) || Math.sign(moved);
    let t = anchor;
    if (dir && (Math.abs(moved) >= 0.03 || Math.abs(vel) > 1.5)) {
      t = dir > 0 ? Math.ceil(goal - 0.15) : Math.floor(goal + 0.15);
      if (Math.sign(moved) !== -dir) t = dir > 0 ? Math.max(t, anchor + 1) : Math.min(t, anchor - 1);
    }
    if (Math.sign(t - this.pos) === Math.sign(vel)) this.vel = Math.max(-3, Math.min(3, vel));
    this.settleTo(t);
  }

  settleTo(t) {
    if (!this.motion || this.n <= 1) {
      this.pos = this.target = this.n <= 1 ? 0 : Math.round(t);
      this.vel = 0;
      this.mode = 'idle';
      return;
    }
    this.target = t; this.mode = 'settle'; this.w = this.spring;
  }

  /** Glide one project forward (+1) or back (-1) from where the carousel is heading. */
  step(dir) { this.settleTo(this.heading + dir); }

  /** Glide to an entry in the current filter, taking the shorter way round. */
  goTo(entry) {
    const i = this.list.indexOf(entry);
    if (i < 0) return;
    const from = this.heading;
    let d = mod(i - from, this.n);
    if (d > this.n / 2) d -= this.n;
    if (Math.abs(d) > 2) { this.pos = from + d - Math.sign(d); this.vel = 0; }
    this.settleTo(from + d);
  }

  setList(list, selected) {
    if (!list.length) return;
    this.list = list;
    this.pos = this.target = Math.max(0, list.indexOf(selected));
    this.vel = 0;
    this.mode = 'idle';
    this.base = null;
    this._lastPos = NaN;
    if (this.layer) this.layer.dirty = true;
    this._recentre();
  }

  reload(entry) {
    const slot = this.slots.get(entry);
    if (slot) this._dispose(slot);
    this._lastPos = NaN;
    this._recentre();
  }

  setMotion(motion, suspended = this.suspended) {
    const wasMoving = this.motion;
    this.motion = motion;
    this.suspended = suspended;
    if (wasMoving && !motion) this.settleTo(this.heading);
    for (const slot of this.slots.values()) {
      if (wasMoving !== motion && slot.layer) slot.layer.playVideo = undefined;
      this._syncVideo(slot);
    }
  }

  _syncVideo(slot) {
    const video = videoOf(slot.layer);
    if (!video) return;
    if ((slot.layer.playVideo ?? this.motion) && !this.suspended && this.visible.has(slot)) {
      if (video.paused) video.play().catch(() => {});
    } else if (!video.paused) video.pause();
  }

  /** Keep pos small (the mapping repeats every n projects, so this changes nothing on the display). */
  _normalize() {
    const k = Math.floor(Math.round(this.pos) / this.n) * this.n;
    if (!k) return;
    this.pos -= k; this.target -= k;
    if (this.base !== null) this.base -= k;
  }

  // ---------------------------------------------------------------- slots
  _slot(entry) {
    let s = this.slots.get(entry);
    if (s) return s;
    s = { entry, frame: this.createSlotFrame(), layer: null, error: null, dead: false, abort: new AbortController() };
    this.slots.set(entry, s);
    this.create(entry, s.abort.signal).then((layer) => {
      if (s.dead) { layer.dispose?.(); return; }
      layer.level = layer.intensity;
      s.layer = s.frame.add(layer);
      this._syncVideo(s);
      this.onLoad(entry, s);
    }).catch((e) => {
      s.error = e;
      if (!s.dead) this.onError(entry, e);
    });
    return s;
  }

  _dispose(s) {
    s.dead = true;
    s.abort.abort();
    s.frame.dispose();
    this.slots.delete(s.entry);
  }

  _recentre() {
    const base = this.base = Math.round(this.pos), n = this.n;
    // Load the centered slot first. In a one-project filter keep its neighbors dark.
    this._slot(this.entryAt(base));
    for (let d = 1; d <= this.preload && d < n; d++) {
      this._slot(this.entryAt(base - d));
      this._slot(this.entryAt(base + d));
    }
    this.visible = new Set((n === 1 ? [0] : [-1, 0, 1]).map((d) => this.slots.get(this.entryAt(base + d))));
    for (const s of [...this.slots.values()]) {
      const i = this.list.indexOf(s.entry);
      let dist = i < 0 ? Infinity : mod(i - base, n);
      dist = Math.min(dist, n - dist);
      if (dist > this.keep) { this._dispose(s); continue; }
      this._syncVideo(s);
    }
    this.onCurrent(this.entryAt(base), this.slots.get(this.entryAt(base)));
  }

  /** Move, render the slots on the display, and mark the arc frame for redraw when anything changed. */
  update(renderer, dt) {
    if (this.mode === 'settle') {                      // critically damped spring, solved exactly
      const w = this.w, x0 = this.pos - this.target, B = this.vel + w * x0, e = Math.exp(-w * dt);
      this.pos = this.target + (x0 + B * dt) * e;
      this.vel = (B - w * (x0 + B * dt)) * e;
      if (Number.isInteger(this.target) && Math.abs(this.pos - this.target) < 5e-4 && Math.abs(this.vel) < 5e-3) {
        this.pos = this.target; this.vel = 0; this.mode = 'idle';
        this._normalize();
      }
    }
    if (Math.round(this.pos) !== this.base) this._recentre();
    const base = this.base, u = this.layer?.uniforms;
    let changed = this.pos !== this._lastPos;
    const rendered = new Set();
    [-1, 0, 1].forEach((d, k) => {
      const s = this.n === 1 && d !== 0 ? null : this.slots.get(this.entryAt(base + d));
      const on = !!(s && s.layer);
      if (on && !rendered.has(s)) {
        rendered.add(s);
        s.layer.motion = this.motion;
        s.layer.advance?.(dt * (s.layer.opts?.animSpeed ?? 1), { centered: s.entry === this.current, motion: this.motion });
        s.frame.render(renderer, dt);
        if (s.frame.updated) changed = true;
      }
      if (!u) return;
      const tex = on ? s.frame.target.texture : null;
      if (u['uS' + k].value !== tex || u.uOn.value.getComponent(k) !== +on) changed = true;
      u['uS' + k].value = tex;
      u.uOn.value.setComponent(k, +on);
    });
    if (u && changed) {
      u.uPos.value = this.pos;
      u.uBase.value = base;
      this.layer.dirty = true;
    }
    this._lastPos = this.pos;
    return changed;
  }

  visiblePositions() {
    if (this.base === null) return [];
    return (this.n === 1 ? [0] : [0, -1, 1]).map(offset => {
      const index = this.base + offset;
      return { offset: index - this.pos, slot: this.slots.get(this.entryAt(index)) };
    }).filter(({ slot }) => slot?.layer);
  }

  /** Where each project on the display sits, for the operator's monitor: its layers and its left / right edge as
   *  fractions of the arc's width (column cells i - 0.5 .. i + 0.5 over 0 .. nx). */
  stripParts() {
    const { arc, nx } = this.lattice;
    const half = this.flat.nx / 2;
    return this.visiblePositions().map(({ offset, slot }) => {
      const cp = arc.center + offset * arc.period;
      return { layers: slot.frame.layers.filter(layer => layer.enabled), x0: (cp - half + 0.5) / nx, x1: (cp + half + 0.5) / nx };
    });
  }

  dispose() {
    for (const s of [...this.slots.values()]) this._dispose(s);
    this.frame?.remove(this.layer);
  }
}
