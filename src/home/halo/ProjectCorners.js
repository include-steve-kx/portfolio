import * as THREE from 'three';

const signs = [-1, 1];
const legRatio = 0.052;

export function makeProjectCorners() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3 * 2 * 3), 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xf4f4f0, opacity: 0.87, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
  });
  const outline = new THREE.LineSegments(geometry, material);
  outline.userData.size = new THREE.Vector3();
  outline.userData.halfSize = new THREE.Vector3();
  outline.renderOrder = 1;
  return outline;
}

export function fitProjectCorners(outline, width, height, depth = 0) {
  const size = outline.userData.size;
  if (size.x === width && size.y === height && size.z === depth) return;
  size.set(width, height, depth);
  const shortSide = Math.min(width, height);
  const leg = shortSide * legRatio;
  const padding = shortSide * 0.11;
  const halfW = (width + padding) / 2;
  const halfH = (height + padding) / 2;
  // Even a flat piece sits midway through a shallow frame with front and rear corners.
  const halfD = Math.max(depth + padding, shortSide * 0.26) / 2;
  outline.userData.halfSize.set(halfW, halfH, halfD);
  const position = outline.geometry.attributes.position;
  let i = 0;
  for (const sx of signs) {
    for (const sy of signs) {
      for (const sz of signs) {
        const x = sx * halfW, y = sy * halfH, z = sz * halfD;
        position.setXYZ(i++, x, y, z);
        position.setXYZ(i++, x - sx * leg, y, z);
        position.setXYZ(i++, x, y, z);
        position.setXYZ(i++, x, y - sy * leg, z);
        position.setXYZ(i++, x, y, z);
        position.setXYZ(i++, x, y, z - sz * leg);
      }
    }
  }
  position.needsUpdate = true;
  outline.geometry.computeBoundingSphere();
}

export class LedProjectCorners {
  constructor(lattice, scene) {
    this.lattice = lattice;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.slots = Array.from({ length: 3 }, () => {
      const root = new THREE.Group();
      const outline = makeProjectCorners();
      root.add(outline);
      this.group.add(root);
      return { root, outline };
    });
  }

  update(positions) {
    const { arc, flat } = this.lattice;
    const { size, center } = flat.box;
    this.slots.forEach(({ root, outline }, index) => {
      const current = positions[index];
      root.visible = Boolean(current);
      if (!current) return;
      const layer = current.slot.layer;
      const angle = current.offset * arc.period * arc.dTheta;
      const floor = Boolean(layer.uniforms.uOrient?.value);
      const plane = layer.opts.mode === 'plane';
      const depth = layer.modelSize || floor ? 0.5 : plane ? layer.opts.depth : 0.04;
      const radius = arc.r0 + depth * size.z;
      root.position.set(radius * Math.sin(angle), center.y, -arc.cy - radius * Math.cos(angle));
      root.rotation.y = -angle;
      if (layer.modelSize) {
        const { x, y, z } = layer.modelSize;
        const scale = layer.pivot.scale.x;
        fitProjectCorners(outline, x * scale, y * scale, z * scale);
        outline.position.copy(layer.pivot.position);
        outline.quaternion.copy(layer.pivot.quaternion);
      } else {
        const fit = layer.uniforms.uFit.value;
        const height = floor ? size.z : size.y;
        fitProjectCorners(outline, size.x / Math.max(1, fit.x), height / Math.max(1, fit.y));
        outline.position.set(0, floor ? ((plane ? layer.opts.depth : 0.08) - 0.5) * size.y : 0, 0);
        outline.rotation.set(floor ? -Math.PI / 2 : 0, 0, 0);
      }
    });
  }

  dispose() {
    for (const { outline } of this.slots) {
      outline.geometry.dispose();
      outline.material.dispose();
    }
    this.group.removeFromParent();
  }
}
