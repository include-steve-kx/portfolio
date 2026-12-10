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
 *   The rest pose follows the phone slowly (`recentre` s), so holding it at a new angle drifts back to the centre.
 *   iOS asks for permission on the first tap (requestPermission needs a user gesture). Android sends sensor events
 *   only to secure pages (https or localhost).
 */
const D2R = Math.PI / 180;

export class ParallaxInput {
  constructor({ range = 18, recentre = 3, useGyroscope = true } = {}) {
    this.range = range;
    this.recentre = recentre;
    this.useGyroscope = useGyroscope;
    this.mouse = { x: 0, y: 0 };
    this.gyro = { x: 0, y: 0, state: 'no sensor' };      // no sensor | tap to enable | on | denied
    this.x = 0;
    this.y = 0;
    this._q = new THREE.Quaternion();
    this._base = null;
    this._rel = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._toBack = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));   // device frame -> looking out of the screen
    this._screen = new THREE.Quaternion();
    this._z = new THREE.Vector3(0, 0, 1);
    this._listen();
  }

  /** Call once per frame. Returns { x, y }: mouse and gyro combined, each axis in -1..1. */
  update(dt) {
    const g = this.gyro;
    if (this._base) {
      this._base.slerp(this._q, 1 - Math.exp(-dt / this.recentre));       // the rest pose follows slowly
      this._rel.copy(this._base).invert().multiply(this._q);              // rotation since the rest pose, screen axes
      const s = (this._rel.w < 0 ? -2 : 2) / (this.range * D2R);           // small-angle rotation vector / range
      g.x = Math.tanh(-this._rel.y * s);     // about the screen's vertical axis: right edge away -> eye to the left
      g.y = Math.tanh(this._rel.x * s);      // about the screen's horizontal axis: top edge away -> eye lower
    }
    this.x = THREE.MathUtils.clamp(this.mouse.x + g.x, -1, 1);
    this.y = THREE.MathUtils.clamp(this.mouse.y + g.y, -1, 1);
    return this;
  }

  _onOrientation(e) {
    if (e.beta == null || e.gamma == null) return;                         // a device without the sensor
    const orient = (screen.orientation?.angle ?? window.orientation ?? 0) * D2R;
    this._euler.set(e.beta * D2R, (e.alpha ?? 0) * D2R, -e.gamma * D2R, 'YXZ');
    this._q.setFromEuler(this._euler).multiply(this._toBack).multiply(this._screen.setFromAxisAngle(this._z, -orient));
    if (!this._base || orient !== this._orient) { this._base = this._q.clone(); this._orient = orient; }
    this.gyro.state = 'on';
  }

  _listen() {
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.mouse.x = (e.clientX / innerWidth) * 2 - 1;
      this.mouse.y = -((e.clientY / innerHeight) * 2 - 1);
    });
    document.documentElement.addEventListener('mouseleave', () => { this.mouse.x = 0; this.mouse.y = 0; });
    screen.orientation?.addEventListener?.('change', () => { this._base = null; });

    if (!this.useGyroscope) return;
    const DOE = window.DeviceOrientationEvent;
    if (!DOE) return;
    // listen right away: browsers that need no permission (Android, most others) start sending events at once
    const onOri = (e) => this._onOrientation(e);
    addEventListener('deviceorientation', onOri);
    // iOS sends nothing until requestPermission() is called from a tap. Chrome has the function too and grants
    // without a prompt. Only touch devices are asked; a desktop has no sensor.
    if (typeof DOE.requestPermission !== 'function' || !matchMedia('(pointer: coarse)').matches) return;
    if (this.gyro.state !== 'on') this.gyro.state = 'tap to enable';
    const ask = () => {
      removeEventListener('touchend', ask);
      removeEventListener('click', ask);
      if (this.gyro.state === 'on') return;                                 // already receiving, no need to ask
      DOE.requestPermission()
        .then((r) => {
          if (r !== 'granted') { this.gyro.state = 'denied'; return; }
          removeEventListener('deviceorientation', onOri);                  // register again after the grant, so
          addEventListener('deviceorientation', onOri);                     // Safari starts the sensor for it
          if (this.gyro.state !== 'on') this.gyro.state = 'no sensor';
        })
        .catch(() => { this.gyro.state = 'denied'; });
    };
    addEventListener('touchend', ask);
    addEventListener('click', ask);
  }
}
