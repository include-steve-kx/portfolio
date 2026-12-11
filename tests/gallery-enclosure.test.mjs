import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { easeToTravelLimit, fitGalleryRig, galleryEnclosure } from '../src/home/gallery/GalleryEnclosure.js';

function addRigPart(root, name, size, position) {
  const part = new Mesh(new BoxGeometry(...size));
  part.name = name;
  part.position.fromArray(position);
  root.add(part);
  return part;
}

test('the exposed hoist housings clear the truss and the cables still reach their beams', () => {
  const root = new Group();
  const front = addRigPart(root, 'Truss', [0.2, 0.34, 0.2], [0, 8.242, -2.15]);
  const grid = addRigPart(root, 'Thread_Grid', [0.2, 0.02, 0.2], [0, 8.07, -2.4]);
  const left = addRigPart(root, 'Hoist_1', [0.26, 4.428, 0.34], [-10.301, 10.336, 6]);
  const right = addRigPart(root, 'Hoist_3', [0.26, 4.428, 0.34], [10.301, 10.336, 6]);
  const center = new Group();
  center.name = 'Hoist_2';
  root.add(center);
  const housing = addRigPart(center, 'Housing', [0.26, 0.36, 0.34], [0, 8.722, -6]);
  addRigPart(center, 'Cable', [0.02, 4.428, 0.02], [0, 10.336, -6]);
  root.updateMatrixWorld(true);
  fitGalleryRig(root, 48);

  const top = galleryEnclosure.top;
  assert.ok(new Box3().setFromObject(front).min.y > top);
  assert.ok(new Box3().setFromObject(grid).min.y > top);
  const sideAnchors = [left, right].map(hanger => {
    const hanging = new Box3().setFromObject(hanger);
    assert.ok(hanging.min.y > top);
    assert.ok(Math.abs(hanging.max.y - 12.55) < 1e-5);
    return hanging.getCenter(new Vector3());
  });
  assert.ok(sideAnchors[0].x < -7.1 && sideAnchors[1].x > 7.1);
  assert.ok(Math.abs(sideAnchors[0].x + sideAnchors[1].x) < 1e-5);
  assert.ok(sideAnchors.every(anchor => Math.abs(anchor.z) < 1e-5));
  const casing = new Box3().setFromObject(housing);
  assert.ok(casing.min.y > new Box3().setFromObject(front).max.y + 0.3);
  assert.ok(casing.getSize(new Vector3()).x > 0.45);
  assert.ok(Math.abs(casing.getCenter(new Vector3()).z) < 1e-5);
  assert.ok(Math.abs(new Box3().setFromObject(center).max.y - 12.55) < 1e-5);
});

test('fragment travel eases smoothly before the enclosure edge', () => {
  const limit = 0.3;
  assert.equal(easeToTravelLimit(0.1, limit), 0.1);
  assert.equal(easeToTravelLimit(0.24, limit), 0.24);
  const nearEdge = easeToTravelLimit(0.28, limit);
  assert.ok(nearEdge > 0.24 && nearEdge < 0.28);
  assert.ok(easeToTravelLimit(0.5, limit) <= limit);
  assert.equal(easeToTravelLimit(0.5, Infinity), 0.5);
});
