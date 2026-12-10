import { Box3, Matrix4, MathUtils, Vector3 } from 'three';

const radius = 29.528;
const halfDepth = 7.65;

export const galleryEnclosure = {
  centreZ: 23.6,
  centreY: 4.78,
  radius,
  frontRadius: radius - halfDepth,
  rearRadius: radius + halfDepth,
  halfSpan: 1.24,
  bottom: 0.06,
  top: 9.63,
};

// Dimensions of the baked Truss, Thread_Grid and hoist housings in venue.glb.
const originalRig = { front: 25.75, rear: 33.45, halfSpan: 17.05 / 26, bottom: 8.06 };
const originalHousing = { bottom: 8.542, top: 8.902 };

function reshape(object, remap) {
  object?.traverse(mesh => {
    if (!mesh.isMesh) return;
    const inverse = new Matrix4().copy(mesh.matrixWorld).invert();
    const point = new Vector3();
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      remap(point);
      point.applyMatrix4(inverse);
      positions.setXYZ(i, point.x, point.y, point.z);
    }
    positions.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  });
}

/** Put the existing rig above the panes, keeping the hangers attached to the ceiling beams. */
export function fitGalleryRig(root, roomWidth) {
  const { centreZ, frontRadius, rearRadius, halfSpan, top } = galleryEnclosure;
  const front = frontRadius + 0.24;
  const rear = rearRadius - 0.24;
  const lift = top + 0.08 - originalRig.bottom;
  const halfRoom = roomWidth / 2 - 0.35;

  function fitArc(point) {
    const depth = centreZ - point.z;
    const oldRadius = Math.hypot(point.x, depth);
    const t = (oldRadius - originalRig.front) / (originalRig.rear - originalRig.front);
    const ring = MathUtils.lerp(front, rear, t);
    const span = Math.min(halfSpan, Math.asin(Math.min(1, halfRoom / ring)));
    const theta = Math.atan2(point.x, depth) * span / originalRig.halfSpan;
    point.x = ring * Math.sin(theta);
    point.z = centreZ - ring * Math.cos(theta);
  }

  for (const name of ['Truss', 'Thread_Grid']) {
    reshape(root.getObjectByName(name), point => {
      fitArc(point);
      point.y += lift;
    });
  }
  reshape(root.getObjectByName('Floor_Tape'), fitArc);

  const loom = root.getObjectByName('Loom_Drop');
  if (loom) {
    const height = new Box3().setFromObject(loom).max.y;
    reshape(loom, point => {
      fitArc(point);
      point.y *= (height + lift) / height;
    });
  }

  // The center hoist hangs from Beam_0, close enough to read above the front truss.
  const mounts = [[-1, rear, -6], [-1, front, 6], [0, centreZ, 0], [1, front, 6], [1, rear, -6]];
  mounts.forEach(([side, ring, beamZ], index) => {
    const hanger = root.getObjectByName(`Hoist_${index}`);
    if (!hanger) return;
    const bounds = new Box3().setFromObject(hanger);
    const anchor = bounds.getCenter(new Vector3());
    const beamDepth = centreZ - beamZ;
    const beamX = side * Math.sqrt(Math.max(0, ring * ring - beamDepth * beamDepth));
    const foot = bounds.min.y + lift;
    const housingBottom = foot + 0.62;
    const housingTop = housingBottom + 0.44;
    const profileScale = 1.85;
    reshape(hanger, point => {
      point.x = beamX + (point.x - anchor.x) * profileScale;
      point.z = beamZ + (point.z - anchor.z) * profileScale;
      if (point.y <= originalHousing.bottom) {
        point.y = MathUtils.mapLinear(point.y, bounds.min.y, originalHousing.bottom, foot, housingBottom);
      } else if (point.y <= originalHousing.top) {
        point.y = MathUtils.mapLinear(point.y, originalHousing.bottom, originalHousing.top, housingBottom, housingTop);
      } else {
        point.y = MathUtils.mapLinear(point.y, originalHousing.top, bounds.max.y, housingTop, bounds.max.y);
      }
    });
  });
}

export function easeToTravelLimit(distance, limit) {
  if (limit <= 0) return 0;
  const start = limit * 0.8;
  if (distance <= start) return distance;
  const remaining = limit - start;
  return start - remaining * Math.expm1((start - distance) / remaining);
}
