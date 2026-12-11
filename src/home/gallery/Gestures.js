/**
 * ScrollGestures - continuous scrolling for the Carousel (the arc layout): the projects move with the gesture
 * and come to rest on one project when it ends.
 *
 *   wheel down / right, swipe up / left   -> toward the next project       (the other way: previous)
 *
 * Wheel: trackpad deltas move the goal continuously (`wheelPx` px = one project) and the carousel glides after it.
 * A wheel that reports line or page deltas moves one project per notch, at
 * most one per `notchMs`. A fading trackpad gesture settles early. Its remaining deltas are ignored briefly while
 * they keep shrinking in the same direction. A change in direction or speed starts a new gesture straight away.
 * Ctrl + wheel (pinch) stays the browser's.
 * Touch / pen: one finger pulls the projects along (vertical or horizontal, picked by the first 8 px); a flick
 * carries on, a short slow drag (a peek at the neighbour) springs back, a tap lets a glide carry on. A second
 * finger ends the drag where it is. Mouse drags never scroll.
 */
export class ScrollGestures {
  constructor(dom, car, { wheelTarget = dom, wheelPx = 420, idle = 110, notchMs = 35 } = {}) {
    Object.assign(this, { dom, car, wheelTarget, wheelPx, idle, notchMs });
    this.w = { last: -1e9, engaged: false, peak: 0, prev: 0, falling: 0, origin: 0, goal: 0, dir: 0, timer: 0,
      notched: false, lastNotch: -1e9, tailUntil: 0 };
    this.touch = null;
    this.down = new Set();
    this.listeners = new AbortController();
    this._listen();
  }

  cancel() {
    clearTimeout(this.w.timer);
    this.w.engaged = false;
    this.w.tailUntil = 0;
    this.touch = null;
    this.down.clear();
  }

  dispose() {
    this.cancel();
    this.listeners.abort();
  }

  _wheel(e) {
    if (e.ctrlKey || e.defaultPrevented || this.car.n < 2 ||
      e.target?.closest?.('#gallery-settings, #gallery-diagnostics, input, select, textarea, [contenteditable]')) return;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const d = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * k, a = Math.abs(d);
    if (!a) return;
    e.preventDefault();
    const w = this.w, now = e.timeStamp, dir = Math.sign(d);
    const sameDirection = dir === w.dir;
    if (w.engaged && (!sameDirection || now - w.last > this.idle)) this._endWheel();
    if (!w.engaged) {
      if (sameDirection && now < w.tailUntil && a <= w.prev) {
        w.prev = a;
        return;
      }
      this.car.grab();
      const origin = this.car.pos;
      Object.assign(w, { engaged: true, peak: 0, prev: 0, falling: 0, dir, origin, goal: origin,
        lastNotch: -1e9, tailUntil: 0, notched: e.deltaMode !== 0 });
    }
    w.falling = a < w.prev ? w.falling + 1 : 0;
    w.last = now; w.prev = a;
    w.peak = Math.max(w.peak, a);
    if (w.notched) {
      if (now - w.lastNotch >= this.notchMs) {
        w.goal = dir > 0 ? Math.floor(w.goal + 1e-6) + 1 : Math.ceil(w.goal - 1e-6) - 1;
        w.lastNotch = now;
        this.car.settleTo(w.goal);
      }
    } else {
      // A trackpad already emits momentum deltas. Bound queued travel if rendering falls behind.
      const position = this.car.pos;
      w.goal = Math.max(position - 2, Math.min(position + 2, w.goal + d / this.wheelPx));
      this.car.dragTo(w.goal);
    }
    clearTimeout(w.timer);
    if (w.falling >= 4 && a < w.peak * 0.35) {
      w.tailUntil = now + this.idle * 2;
      this._endWheel();
    } else w.timer = setTimeout(() => this._endWheel(), this.idle);
  }

  _endWheel() {
    const w = this.w;
    clearTimeout(w.timer);
    if (!w.engaged) return;
    w.engaged = false;
    if (!w.notched) this.car.release({ origin: w.origin, goal: w.goal, dir: w.dir });
  }

  _listen() {
    const el = this.dom;
    const options = { signal: this.listeners.signal };
    this.wheelTarget.addEventListener('wheel', e => this._wheel(e), { ...options, passive: false });
    const down = this.down;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      down.add(e.pointerId);
      if (down.size === 1) {
        this._endWheel();
        this.touch = {
          id: e.pointerId, x: e.clientX, y: e.clientY, s0: this.car.pos, heading: this.car.heading, axis: null,
          width: Math.max(1, el.clientWidth), height: Math.max(1, el.clientHeight),
          hist: [{ t: e.timeStamp, p: this.car.pos }],
        };
        this.car.grab();
      } else if (this.touch) {                                    // a second finger: let go where it is
        this._release(this.touch, false);
        this.touch = null;
      }
    }, options);
    el.addEventListener('pointermove', (e) => {
      const t = this.touch;
      if (!t || t.id !== e.pointerId) return;
      this._drag(t, e);
    }, options);
    const end = (e, cancel) => {
      down.delete(e.pointerId);
      const t = this.touch;
      if (!t || t.id !== e.pointerId) return;
      this.touch = null;
      if (!cancel) this._drag(t, e);
      this._release(t, !cancel, e.timeStamp);
    };
    el.addEventListener('pointerup', e => end(e, false), options);
    el.addEventListener('pointercancel', e => end(e, true), options);
    el.addEventListener('lostpointercapture', e => end(e, true), options);
  }

  _drag(t, event) {
    const dx = event.clientX - t.x, dy = event.clientY - t.y;
    if (!t.axis && Math.hypot(dx, dy) > 8) t.axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
    if (!t.axis) return;
    const vertical = t.axis === 'y';
    const travel = Math.min(this.wheelPx, 0.52 * (vertical ? t.height : t.width));
    const p = t.s0 - (vertical ? dy : dx) / travel;
    if (p === t.hist.at(-1).p) return;
    this.car.dragTo(p);
    t.hist.push({ t: event.timeStamp, p });
    while (t.hist.length > 2 && event.timeStamp - t.hist[0].t > 100) t.hist.shift();
  }

  _release(t, allowFlick, now) {
    const h = t.hist;
    let vel = 0;
    if (allowFlick && h.length >= 2 && now - h[h.length - 1].t < 80) {
      const a = h[0], b = h[h.length - 1];
      vel = (b.p - a.p) / Math.max((b.t - a.t) / 1000, 1e-3);
    }
    const goal = h.at(-1).p, moved = goal - t.s0, flick = Math.abs(vel) > 0.5;
    if (!t.axis) return this.car.settleTo(t.heading, { fromTouch: true });
    if (!flick && Math.abs(moved) < 0.2) return this.car.settleTo(Math.round(goal), { fromTouch: true });
    const dir = flick ? Math.sign(vel) : Math.sign(moved);
    // The release adds travel on faster swipes, just as momentum does on a trackpad.
    const coast = Math.sign(vel) * Math.min(2, Math.max(0, Math.abs(vel) - 1.5) * 0.22);
    this.car.release({ origin: t.s0, goal: goal + coast, dir, vel, fromTouch: true });
  }
}
