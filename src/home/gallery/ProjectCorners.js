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
