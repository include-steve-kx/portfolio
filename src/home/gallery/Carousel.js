// The carousel owns native exhibit lifetimes and the continuous index used by room layout.
const mod = (a, n) => ((a % n) + n) % n;
const touchSpring = 10;
const touchFollowRate = 22;
const maxTouchStep = 1 / 30;

export class Carousel {
  constructor(playlist, createExhibit, { createSlotFrame, createPoster = () => null,
    onCurrent = () => {}, onLoad = () => {}, onError = () => {}, onPlaybackBlocked = () => {},
    lookAhead = false, keep = 2, spring = 16, motion = true } = {}) {
    Object.assign(this, { list: playlist, create: createExhibit, createSlotFrame, createPoster,
      onCurrent, onLoad, onError, onPlaybackBlocked, lookAhead, keep, spring });
    this.slots = new Map();                            // entry -> { entry, frame, layer, error, dead }
    this.visible = new Set();
    this.warmSlot = null;
    this.motion = motion;
    this.suspended = false;
    this.playbackBlocked = false;
    this.pos = 0; this.vel = 0; this.target = 0;
    this.mode = 'idle';                                // 'drag' (a finger moves pos) | 'settle' (spring) | 'idle'
    this.touchLanding = false;
    this.w = spring;
    this.base = null;                                  // round(pos) at the last recentre
    this._lastPos = NaN;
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

  /** Direct input takes over at the displayed position and clears the previous landing. */
  grab() {
    this.mode = 'drag';
    this.target = this.pos;
    this.vel = 0;
  }

  dragTo(position) {
    if (this.n <= 1) return;
    this.mode = 'drag';
    this.target = position;
  }

  /** Choose a resting project using the latest gesture's travel and, for touch, its flick speed. */
  release({ origin = this.pos, goal = this.pos, dir = 0, vel = 0, fromTouch = false } = {}) {
    const moved = goal - origin;
    dir ||= Math.sign(vel) || Math.sign(moved);
    let target = Math.round(goal);
    if (dir && (Math.abs(moved) >= 0.03 || Math.abs(vel) > 1.5)) {
      target = Math.round(goal + dir * 0.15);
      // A deliberate nudge from halfway between two projects can land on the one already ahead.
      if (Math.sign(moved) !== -dir) {
        const next = dir > 0 ? Math.floor(origin + 1e-6) + 1 : Math.ceil(origin - 1e-6) - 1;
        target = dir > 0 ? Math.max(target, next) : Math.min(target, next);
      }
    }
    this.settleTo(target || 0, { fromTouch, velocity: vel });
  }

  settleTo(t, { fromTouch = false, velocity = 0 } = {}) {
    const animate = fromTouch || this.motion;
    if (!animate || this.n <= 1) {
      this.pos = this.target = this.n <= 1 ? 0 : Math.round(t);
      this.vel = 0;
      this.mode = 'idle';
      return;
    }
    this.target = t;
    this.mode = 'settle';
    this.touchLanding = fromTouch;
    this.w = fromTouch ? touchSpring : this.spring;
    const delta = t - this.pos;
    const direction = Math.sign(delta);
    const speed = Math.min(velocity * direction, 3, this.w * Math.abs(delta));
    this.vel = speed > 0 ? direction * speed : 0;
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
    if (wasMoving && !motion && this.mode === 'settle' && !this.touchLanding) this.settleTo(this.heading);
    this._warmNext();
    for (const slot of this.slots.values()) {
      if (wasMoving !== motion && slot.layer) slot.layer.playVideo = undefined;
      this._syncVideo(slot);
    }
    this._reportPlayback();
  }

  _shouldPlay(slot) {
    return !this.suspended && !slot.dead && this.visible.has(slot) && (slot.layer?.playVideo ?? this.motion);
  }

  retryPlayback() {
    for (const slot of this.visible) {
      if (slot.blockedVideo) this._syncVideo(slot, true);
    }
  }

  _reportPlayback() {
    const blocked = [...this.visible].some(slot => slot.blockedVideo && this._shouldPlay(slot) &&
      slot.blockedVideo === (slot.layer?.video ?? slot.pendingVideo));
    if (blocked === this.playbackBlocked) return;
    this.playbackBlocked = blocked;
    this.onPlaybackBlocked(blocked);
  }

  _syncVideo(slot, retry = false) {
    const layer = slot.layer;
    const video = layer?.video ?? slot.pendingVideo;
    const play = this._shouldPlay(slot);
    const warm = slot === this.warmSlot && this.motion && !this.suspended;
    if (!play) {
      if (!warm) slot.recording?.abort();
      if (video && (!video.paused || slot.playRequest)) video.pause();
      slot.playRequest = null;
    }
    if (video) {
      if (slot.pendingVideo) {
        // A video with no poster still needs its first frame when previews are paused.
        const needsStill = !this.suspended && !slot.recording && this.visible.has(slot);
        video.preload = play || needsStill ? 'auto' : 'metadata';
      }
      if (play && video.paused && !slot.playRequest && (retry || slot.blockedVideo !== video)) {
        const request = slot.playRequest = { video };
        const finish = error => {
          if (slot.playRequest !== request) return;
          slot.playRequest = null;
          slot.blockedVideo = error?.name === 'NotAllowedError' ? video : null;
          this._reportPlayback();
        };
        video.play().then(() => finish(), finish);
      }
    } else if ((play || warm) && layer?.loadRecording && !slot.recording) {
      this._loadRecording(slot, layer, play ? 'auto' : 'metadata');
    }
  }

  _loadRecording(slot, layer, preload) {
    const controller = slot.recording = new AbortController();
    layer.activateRecording(controller.signal, video => this._setPendingVideo(slot, video), preload).then(() => {
      if (slot.dead) return;
      slot.frame.applyMediaView();
      this._syncVideo(slot);
      this.onLoad(slot.entry, slot);
    }).catch(error => {
      if (controller.signal.aborted) return;
      layer.loadRecording = null;
      console.warn(`${slot.entry.title}: showing the poster after a recording error.`, error);
    }).finally(() => {
      this._clearPendingVideo(slot);
      slot.recording = null;
      if (controller.signal.aborted && !slot.dead) this._syncVideo(slot);
      this._reportPlayback();
    });
  }

  _setPendingVideo(slot, video) {
    slot.pendingVideo = video;
    this._syncVideo(slot);
  }

  _clearPendingVideo(slot) {
    const video = slot.pendingVideo;
    slot.pendingVideo = null;
    if (!video || video === slot.layer?.video) return;
    if (slot.playRequest?.video === video) slot.playRequest = null;
    if (slot.blockedVideo === video) slot.blockedVideo = null;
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
    s = { entry, frame: this.createSlotFrame(entry), layer: null, error: null, dead: false, abort: new AbortController() };
    this.slots.set(entry, s);
    const poster = this.createPoster(entry);
    if (poster) s.layer = s.frame.add(poster);
    // A recording promotes its poster in place when the first frame is ready.
    if (poster?.loadRecording) return s;
    let initialVideo;
    this.create(entry, s.abort.signal, poster, video => {
      initialVideo = video;
      this._setPendingVideo(s, video);
    }).then((layer) => {
      if (s.dead) { layer.dispose?.(); return; }
      s.layer = s.frame.add(layer);
      this._syncVideo(s);
      this.onLoad(entry, s);
    }).catch((e) => {
      if (s.dead) return;
      s.error = e;
      this.onError(entry, e);
    }).finally(() => {
      if (initialVideo && s.pendingVideo === initialVideo) this._clearPendingVideo(s);
      this._reportPlayback();
    });
    return s;
  }

  _dispose(s) {
    s.dead = true;
    if (s === this.warmSlot) this.warmSlot = null;
    s.abort.abort();
    s.recording?.abort();
    s.frame.dispose();
    this.slots.delete(s.entry);
  }

  _recentre() {
    const base = this.base = Math.round(this.pos), n = this.n;
    // Build the centered position first so it starts playback before the sides.
    this.visible = new Set((n === 1 ? [0] : [0, -1, 1]).map(offset => this._slot(this.entryAt(base + offset))));
    for (const s of [...this.slots.values()]) {
      const i = this.list.indexOf(s.entry);
      let dist = i < 0 ? Infinity : mod(i - base, n);
      dist = Math.min(dist, n - dist);
      if (dist > this.keep) { this._dispose(s); continue; }
      this._syncVideo(s);
    }
    this._warmNext();
    const current = this.entryAt(base);
    this.onCurrent(current, this.slots.get(current), [...this.visible].map(slot => slot.entry));
    this._reportPlayback();
  }

  _warmNext() {
    if (!this.lookAhead) return;
    const travel = this.target - this.base;
    const direction = Math.sign(this.target - this.pos);
    const next = this.n > 3 && travel * direction > 0.25 && this.motion && !this.suspended
      ? this.entryAt(this.base + 2 * direction) : null;
    const previous = this.warmSlot;
    if ((previous?.entry ?? null) === next) return;
    // Prepare only one position beyond the visible three, in the direction of travel.
    this.warmSlot = next ? this._slot(next) : null;
    if (previous) this._syncVideo(previous);
    if (this.warmSlot) this._syncVideo(this.warmSlot);
  }

  /** Advance each visible exhibit at most once and report changes to the monitor. */
  update(dt, elapsed = dt) {
    const touchStep = Math.min(elapsed, maxTouchStep);
    if (this.mode === 'drag') {
      this.pos += (this.target - this.pos) * -Math.expm1(-touchFollowRate * touchStep);
    } else if (this.mode === 'settle') {               // critically damped spring, solved exactly
      // Preserve intermediate poses even if a phone takes longer to render a frame.
      const step = this.touchLanding ? touchStep : elapsed;
      const w = this.w, x0 = this.pos - this.target, B = this.vel + w * x0, e = Math.exp(-w * step);
      const displacement = x0 + B * step;
      this.pos = this.target + displacement * e;
      this.vel = (B - w * displacement) * e;
      if (Number.isInteger(this.target) && Math.abs(this.pos - this.target) < 5e-4 && Math.abs(this.vel) < 5e-3) {
        this.pos = this.target; this.vel = 0; this.mode = 'idle';
        this._normalize();
      }
    }
    if (Math.round(this.pos) !== this.base) this._recentre();
    else this._warmNext();
    let changed = this.pos !== this._lastPos;
    const current = this.current;
    for (const slot of this.visible) {
      const layer = slot.layer;
      if (!layer) continue;
      layer.motion = this.motion;
      layer.advance?.(dt * (layer.opts?.animSpeed ?? 1), { centered: slot.entry === current, motion: this.motion });
      slot.frame.update(dt);
      changed ||= slot.frame.updated;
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

  dispose() {
    for (const s of [...this.slots.values()]) this._dispose(s);
    this.visible.clear();
    this._reportPlayback();
  }
}
