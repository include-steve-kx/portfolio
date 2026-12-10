import * as THREE from 'three';
import { ModelLayer } from './ModelLayer.js';

/**
 * These pieces keep their own scene and time. The LED views and the desk
 * monitor render that same scene, after it is updated once by the carousel.
 */
export class LiveScene extends ModelLayer {
  constructor(object, options) {
    super(object, [], { spin: 0, fill: 0.97, ...options });
    this.kind = 'live';
    this.ray = new THREE.Raycaster();
    this.point = new THREE.Vector2();
  }

  hit(uv, object = this.object) {
    if (!uv) return null;
    if (uv.ray) this.ray.ray.copy(uv.ray);
    else {
      if (!this.views) return null;
      this.point.set(uv.x * 2 - 1, uv.y * 2 - 1);
      this.ray.setFromCamera(this.point, this.views[0].cam);
    }
    return this.ray.intersectObject(object, true)[0] || null;
  }
}
