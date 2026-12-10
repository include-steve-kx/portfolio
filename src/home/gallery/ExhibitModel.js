import * as THREE from 'three';

/** One native model and its animation, shared by the gallery and the desk monitor. */
export class ExhibitModel {
  constructor(object, options = {}, animations = []) {
    this.kind = 'live';
    this.object = object;
    this.opts = { scale: 1, spin: 0, yaw: 0, tilt: 0, offset: new THREE.Vector3(), animSpeed: 1, fill: 1, lightIntensity: 1, ...options };
    this.lightIntensity = { value: 1 };
    this.unlitColors = new Map();
    this.pivot = new THREE.Group();
    this.pivot.name = options.name || 'Exhibit';
    this.inner = new THREE.Group();
    this.pivot.add(this.inner);
    this.inner.add(object);
    object.traverse(mesh => {
      if (!mesh.material) return;
      mesh.frustumCulled = false;
      for (const material of [].concat(mesh.material)) {
        material.side = THREE.DoubleSide;
        material.fog = false;
        if (material.uniforms?.uExhibitLight) material.uniforms.uExhibitLight = this.lightIntensity;
        if (material.isMeshBasicMaterial && !this.unlitColors.has(material)) this.unlitColors.set(material, material.color.clone());
      }
    });
    if (animations.length) {
      this.mixer = new THREE.AnimationMixer(object);
      for (const clip of animations) this.mixer.clipAction(clip).play();
    }
    this.spinAngle = 0;
    this.interactiveScale = 1;
    this.interactiveYaw = 0;
    this.motion = true;
    this.faceScreen = false;
    this.dirty = true;
    this.ray = new THREE.Raycaster();
  }

  fitToBox(size) {
    const bounds = this.opts.bounds ?? (this.bounds ??= new THREE.Box3().setFromObject(this.object, true));
    const modelSize = bounds.getSize(new THREE.Vector3());
    this.modelSize = modelSize;
    bounds.getCenter(this.inner.position).negate();
    const { x, y, z } = modelSize;
    const { fill } = this.opts;
    this.fitScale = Math.min(size.x / Math.max(x, 1e-6), size.y / Math.max(y, 1e-6), size.z / Math.max(z, 1e-6)) * fill;
    this.fitScaleSpin = Math.min(size.y / Math.max(y, 1e-6), Math.min(size.x, size.z) / Math.max(Math.hypot(x, z), 1e-6)) * fill;
    this.dirty = true;
  }

  get baseScale() {
    return (Math.abs(this.opts.spin) > 1e-4 ? this.fitScaleSpin : this.fitScale) * this.opts.scale;
  }

  needsUpdate() {
    return this.dirty || (this.motion && (Math.abs(this.opts.spin) > 1e-4 || (this.mixer && this.opts.animSpeed > 0)));
  }

  updatePose(dt) {
    const { animSpeed, spin, yaw, tilt, offset, lightIntensity } = this.opts;
    if (this.lightIntensity.value !== lightIntensity) {
      this.lightIntensity.value = lightIntensity;
      for (const [material, color] of this.unlitColors) material.color.copy(color).multiplyScalar(lightIntensity);
    }
    if (this.motion) {
      this.mixer?.update(dt * animSpeed);
      this.spinAngle += dt * spin;
    }
    this.pivot.rotation.set(tilt, yaw + this.spinAngle + this.interactiveYaw, 0);
    this.pivot.scale.setScalar(this.baseScale * this.interactiveScale);
    this.pivot.position.copy(offset);
  }

  hit(uv, object = this.object) {
    if (!uv?.ray) return null;
    this.ray.ray.copy(uv.ray);
    return this.ray.intersectObject(object, true)[0] || null;
  }

  dispose() {
    this.mixer?.stopAllAction();
    const geometries = new Set(), materials = new Set(), textures = new Set();
    this.object.traverse(mesh => {
      if (mesh.geometry) geometries.add(mesh.geometry);
      if (mesh.material) for (const material of [].concat(mesh.material)) materials.add(material);
      if (mesh.isInstancedMesh) mesh.dispose();
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      for (const uniform of Object.values(material.uniforms || {})) if (uniform.value?.isTexture) textures.add(uniform.value);
      material.dispose();
    }
    for (const texture of textures) texture.dispose();
    for (const geometry of geometries) geometry.dispose();
  }
}
