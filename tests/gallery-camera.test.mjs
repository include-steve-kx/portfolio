import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { createCameraViews } from '../src/home/gallery/CameraViews.js';
import { galleryEnclosure } from '../src/home/gallery/GalleryEnclosure.js';

function preset(position, fov) {
  const camera = new PerspectiveCamera(fov);
  camera.position.fromArray(position);
  camera.lookAt(0, 3, 0);
  return camera;
}

const cameras = {
  Cam_Low: preset([0.95, 0.42, 2.4], 37),
  Cam_Side: preset([-10.6, 1.7, 7.5], 46),
  Cam_Main: preset([0.8, 1.15, 14.8], 40),
};

function setup(initialView, onChange) {
  const views = createCameraViews(cameras, initialView, onChange);
  views.resize(1280, 720);
  return views;
}

function pose({ rig, target }) {
  return [rig.position.toArray(), target.toArray(), rig.fov];
}

function assertDeskFraming(rig) {
  rig.updateProjectionMatrix();
  rig.updateMatrixWorld();
  // World-space edges of Desk_Screen in venue.glb.
  const left = new Vector3(2.71, 1.058, 4.38).project(rig);
  const right = new Vector3(3.89, 1.058, 4.38).project(rig);
  const { centreY, centreZ, radius } = galleryEnclosure;
  const exhibit = new Vector3(0, centreY, centreZ - radius).project(rig);
  assert.ok(left.x > -1 && right.x < 1, 'the monitor fits horizontally');
  assert.ok(right.x - left.x > 1, 'the monitor fills more than half the screen width');
  assert.ok(Math.abs(exhibit.x) < 1 && exhibit.y > left.y && exhibit.y < 1, 'the gallery is visible above the monitor');
}

test('the gallery starts wide and cycles to Desk between Main and Low', () => {
  const selected = [];
  const views = setup(undefined, id => selected.push(id));
  assert.equal(views.view.preset, 'start');
  assert.deepEqual(views.options, { Start: 'start', Main: 'main', Desk: 'desk', Low: 'low', Side: 'side' });
  for (let step = 0; step < 5; step++) views.cycle();
  assert.deepEqual(selected, ['main', 'desk', 'low', 'side', 'start']);
});

test('a shared camera URL starts at the requested placement with the original framing', () => {
  const views = setup('LOW');
  assert.equal(views.view.preset, 'low');
  assert.deepEqual(views.rig.position.toArray(), cameras.Cam_Low.position.toArray());
  assert.equal(views.rig.fov, cameras.Cam_Low.fov);
  assert.equal(setup('unknown').view.preset, 'start');
});

test('cycling again during a camera move starts at the current pose and finishes at the new view', () => {
  const views = setup('main');
  const start = pose(views);
  views.cycle();
  assert.deepEqual(pose(views), start, 'selecting a view does not jump');
  views.update(0.25);
  const moving = pose(views);
  const desk = setup('desk');
  assert.notDeepEqual(moving[0], start[0]);
  assert.notDeepEqual(moving[0], desk.rig.position.toArray());
  assert.ok(moving[2] > start[2] && moving[2] < desk.rig.fov);
  const movingParallax = views.view.parallaxScale;
  assert.ok(movingParallax < 1 && movingParallax > desk.view.parallaxScale);
  views.cycle();
  assert.deepEqual(pose(views), moving, 'interrupting a move does not jump');
  assert.equal(views.view.parallaxScale, movingParallax);
  const low = setup('low');
  views.update(1);
  assert.ok(views.rig.position.distanceTo(low.rig.position) > 1e-3, 'the camera is still moving after a second');
  views.update(1);
  assert.ok(views.rig.position.distanceTo(low.rig.position) < 1e-9);
  assert.ok(views.target.distanceTo(low.target) < 1e-9);
  assert.equal(views.rig.fov, low.rig.fov);
});

test('a shared Desk URL keeps the monitor large and shows the gallery in both orientations', () => {
  const views = setup('DESK');
  const [position, , fov] = pose(views);
  assert.equal(views.view.preset, 'desk');
  assert.equal(views.view.parallax, 2.5);
  assert.ok(views.view.parallaxScale < 1);
  assertDeskFraming(views.rig);
  views.resize(375, 812);
  assert.ok(views.rig.fov > fov);
  assert.ok(views.rig.position.z > position[2]);
  assertDeskFraming(views.rig);
});

test('returning to Start uses the portrait framing even when the viewport changes mid-move', () => {
  const views = setup('side');
  views.cycle();
  views.update(0.25);
  views.resize(375, 812);
  views.update(2);
  const portrait = setup();
  portrait.resize(375, 812);
  assert.deepEqual(pose(views), pose(portrait));
});

test('a saved camera pose stops the transition and only applies to its own preset', () => {
  const views = setup('main');
  views.select('desk');
  views.update(0.25);
  views.rig.position.add(new Vector3(1, 0.5, -0.5));
  views.target.set(1, 2, -4);
  views.rig.fov = 52;
  views.rig.lookAt(views.target);
  views.savePose();
  const edited = pose(views);

  views.update(2);
  views.resize(375, 812);
  assert.deepEqual(pose(views), edited);

  views.select('low');
  views.update(2);
  assert.ok(views.rig.position.distanceTo(cameras.Cam_Low.position) < 1e-9);
  views.select('desk');
  views.update(2);
  assert.deepEqual(pose(views), edited);

  views.resetPose();
  views.update(2);
  const defaultDesk = setup('desk');
  defaultDesk.resize(375, 812);
  assert.deepEqual(pose(views), pose(defaultDesk));
});
