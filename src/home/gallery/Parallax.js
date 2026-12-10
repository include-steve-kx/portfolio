import * as THREE from 'three';

/**
 * ParallaxInput - where the viewer's eye is, as x, y in -1..1: from the mouse on desktop, from the gyroscope on
 * phones and tablets. It uses no clicks, drags, wheel or touch gestures, so those stay free for the app.
 *
 * Mouse: the pointer position over the window (mouse pointers only, touches are ignored); back to 0 when the
 *   pointer leaves the window.
 * Gyro: the phone is a window into the scene. Turning or tilting it away from the pose it was held in moves the
 *   viewpoint the way your eye moves relative to the screen: right edge away from you -> you look in from the left
 *   and see more of the right side; top edge away -> you look in from below. `range` degrees gives full parallax.
 *   The first sample sets the reference pose. Rotating the display or returning to the page sets a new reference.
 *   Browsers that ask for permission need to enable tilt from a user gesture.
 */
const D2R = Math.PI / 180;

export class ParallaxInput {
  constructor({ range = 18, onGyroscopeState = () => {} } = {}) {
    this.range = range;
    this.onGyroscopeState = onGyroscopeState;
    this.supported = Boolean(window.isSecureContext && window.DeviceOrientationEvent);
    this.requiresPermission = this.supported && typeof window.DeviceOrientationEvent.requestPermission === 'function';
    this.explicitTilt = false;
    this.mouse = { x: 0, y: 0 };
    this.gyro = { x: 0, y: 0, state: this.supported ? 'Off' : 'Unavailable' };
    this.x = 0;
    this.y = 0;
    this._q = new THREE.Quaternion();
    this._base = null;
    this._rel = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._toBack = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));   // device frame -> looking out of the screen
    this._screen = new THREE.Quaternion();
    this._z = new THREE.Vector3(0, 0, 1);
    this.listeners = new AbortController();
    const options = { signal: this.listeners.signal };
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.mouse.x = (e.clientX / innerWidth) * 2 - 1;
      this.mouse.y = -((e.clientY / innerHeight) * 2 - 1);
    }, options);
    document.documentElement.addEventListener('mouseleave', () => { this.mouse.x = 0; this.mouse.y = 0; }, options);
    const reset = () => this.resetGyroscope();
    if (screen.orientation?.addEventListener) screen.orientation.addEventListener('change', reset, options);
    else addEventListener('orientationchange', reset, options);
  }

  /** Call once per frame. Returns { x, y } in screen axes, each axis in -1..1. */
  update({ mouse, tilt }) {
    const g = this.gyro;
    if (tilt && this._base) {
      this._rel.copy(this._base).invert().multiply(this._q);              // rotation since the rest pose, screen axes
      const s = (this._rel.w < 0 ? -2 : 2) / (this.range * D2R);           // small-angle rotation vector / range
      g.x = Math.tanh(-this._rel.y * s);     // about the screen's vertical axis: right edge away -> eye to the left
      g.y = Math.tanh(this._rel.x * s);      // about the screen's horizontal axis: top edge away -> eye lower
    }
    this.x = THREE.MathUtils.clamp((mouse ? this.mouse.x : 0) + (tilt ? g.x : 0), -1, 1);
    this.y = THREE.MathUtils.clamp((mouse ? this.mouse.y : 0) + (tilt ? g.y : 0), -1, 1);
    return this;
  }

  resetGyroscope() {
    this._base = null;
    this.gyro.x = this.gyro.y = 0;
  }

  _setGyroscopeState(state) {
    if (state === this.gyro.state) return;
    this.gyro.state = state;
    this.onGyroscopeState(state);
  }

  _onOrientation(e) {
    if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;
    const orient = (screen.orientation?.angle ?? window.orientation ?? 0) * D2R;
    this._euler.set(e.beta * D2R, (e.alpha ?? 0) * D2R, -e.gamma * D2R, 'YXZ');
    this._q.setFromEuler(this._euler).multiply(this._toBack).multiply(this._screen.setFromAxisAngle(this._z, -orient));
    if (!this._base || orient !== this._orient) { this._base = this._q.clone(); this._orient = orient; }
    this._setGyroscopeState('On');
  }

  async enableGyroscope({ explicit = true } = {}) {
    if (!this.supported) return;
    if (explicit) this.explicitTilt = true;
    if (this.gyro.state !== 'Off' && this.gyro.state !== 'Denied') return;
    this._setGyroscopeState('Enabling');
    try {
      if (this.requiresPermission && await window.DeviceOrientationEvent.requestPermission() !== 'granted') {
        this._setGyroscopeState('Denied');
        return;
      }
      if (this.listeners.signal.aborted) return;
      addEventListener('deviceorientation', e => this._onOrientation(e), { signal: this.listeners.signal });
      this._setGyroscopeState('Waiting for sensor');
    } catch {
      this._setGyroscopeState('Denied');
    }
  }

  dispose() { this.listeners.abort(); }
}
