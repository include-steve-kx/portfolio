import * as THREE from 'three';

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

function makeRing() {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 8, 160), new THREE.MeshBasicMaterial({
    color: 0x3e98f3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  ring.scale.set(7.4, 2.6, 1);
  return ring;
}

export class GalleryBackground {
  constructor(scene, gallery) {
    Object.assign(this, { scene, gallery });
    this.speed = 1;
    this.intensity = 1;
    this.time = 0;
  }

  set(preset) {
    this.dispose();
    if (preset === 'none') return;
    this.object = preset === 'stars' ? makeStars() : makeRing();
    const { centreY, centreZ, rearRadius } = this.gallery;
    this.object.position.set(0, centreY, centreZ - rearRadius - 0.75);
    this.object.renderOrder = -2;
    this.scene.add(this.object);
  }

  update(dt) {
    this.time += dt * this.speed;
    if (this.object?.isPoints) {
      this.object.material.opacity = this.intensity * (0.35 + 0.12 * Math.sin(this.time * 1.7));
    } else if (this.object) {
      this.object.material.opacity = this.intensity * (0.62 + 0.12 * Math.sin(this.time * 2));
      this.object.rotation.y = 0.5 + 0.25 * Math.sin(this.time * 0.4);
      this.object.rotation.z = this.time * 0.16;
    }
  }

  dispose() {
    if (this.object) {
      this.object.removeFromParent();
      this.object.geometry.dispose();
      this.object.material.dispose();
    }
    this.object = null;
  }
}
