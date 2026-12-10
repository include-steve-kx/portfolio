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

test('top rigging clears the panes and shortened hangers still reach their beams', () => {
  const root = new Group();
  const front = addRigPart(root, 'Truss', [0.2, 0.34, 0.2], [0, 8.242, -2.15]);
  const grid = addRigPart(root, 'Thread_Grid', [0.2, 0.02, 0.2], [0, 8.07, -2.4]);
  const hanger = addRigPart(root, 'Hoist_1', [0.26, 4.428, 0.34], [-10.301, 10.336, 0]);
  root.updateMatrixWorld(true);
  fitGalleryRig(root, 48);

  const top = galleryEnclosure.top;
  assert.ok(new Box3().setFromObject(front).min.y > top);
  assert.ok(new Box3().setFromObject(grid).min.y > top);
  const hanging = new Box3().setFromObject(hanger);
  assert.ok(hanging.min.y > top);
  assert.ok(Math.abs(hanging.max.y - 12.55) < 1e-5);
  assert.ok(Math.abs(hanging.getCenter(new Vector3()).z - 6) < 1e-5);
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
