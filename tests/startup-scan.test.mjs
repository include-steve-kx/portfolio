import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { createCameraViews } from '../src/home/gallery/CameraViews.js';
import { StartupScan, scanRadius } from '../src/home/gallery/StartupScan.js';
import { loadScanSettings, saveScanSettings, scanDefaults } from '../src/home/gallery/ScanSettings.js';
import { createRoomLighting } from '../src/home/gallery/RoomLighting.js';

function fixture(settings = {}) {
  const scan = new StartupScan({ ...scanDefaults, ...settings });
  const views = createCameraViews({}, 'desk');
  views.resize(1500, 900);
  const camera = new PerspectiveCamera(40, 1.6, .05, 300);
  camera.position.set(1.7, 6, 22);
  camera.lookAt(0, 4, -5);
  camera.updateMatrixWorld();
  const buffer = { width: 1500, height: 900, depthTexture: {} };
  return { scan, views, camera, buffer, tick: dt => scan.update(dt, camera, buffer, views.startEye) };
}

test('the scan starts at the fitted Start position and reaches the far corners', () => {
  for (const [width, height] of [[1500, 900], [375, 812], [320, 850]]) {
    const views = createCameraViews({}, 'desk');
    const wide = createCameraViews({}, 'start');
    views.resize(width, height);
    wide.resize(width, height);
    const source = views.startEye;
    assert.ok(source.distanceTo(wide.rig.position) < 1e-9);
    assert.ok(source.distanceTo(views.rig.position) > 10);
    assert.equal(scanRadius(0, source), 0);
    let prior = -Infinity;
    for (let i = 0; i < 200; i++) {
      const radius = scanRadius(i / 200, source);
      assert.ok(radius >= prior);
      prior = radius;
    }
    assert.ok(prior > source.distanceTo(new Vector3(24, 0, -16)));
  }
});

test('the guide holds the clay view, then the default 0.8-second wave stays fixed in the room', () => {
  const { scan, views, camera, buffer, tick } = fixture();
  const launch = views.startEye.clone();
  tick(15);
  assert.ok(scan.enabled && scan.radius === 0);
  assert.equal(scan.uniforms.tDepth.value, buffer.depthTexture);
  const point = new Vector3(-4, 2, -6);
  const reconstructed = point.clone().project(camera).applyMatrix4(scan.uniforms.uClipToWorld.value);
  assert.ok(reconstructed.distanceTo(point) < 1e-9);
  scan.replay();
  tick(.2);
  assert.ok(scan.radius > 0);
  views.resize(320, 850);
  camera.position.x += 3;
  tick(.2);
  assert.ok(scan.uniforms.uSource.value.equals(launch));
  assert.ok(!launch.equals(views.startEye));
  assert.equal(scan.progress, .5);
  tick(.4);
  assert.equal(scan.enabled, false);
  scan.replay();
  tick(.1);
  assert.ok(scan.uniforms.uSource.value.equals(views.startEye));
  scan.dispose();
});

test('scrubbing holds the wave, live edits preserve its position and replay uses the new duration', () => {
  const { scan, tick } = fixture({ enabled: false });
  tick(1);
  assert.equal(scan.enabled, false);
  scan.seek(.42);
  tick(.1);
  assert.ok(scan.enabled && !scan.playing);
  const radius = scan.radius;
  Object.assign(scan.settings, { duration: 6, color: '#e78353', crossSize: 6, stroke: 1, spacing: 25,
    crossBrightness: 2, clayBrightness: 1.1, lineWidth: 1.4, trail: .6 });
  scan.applySettings();
  tick(8);
  assert.equal(scan.radius, radius);
  const u = scan.uniforms;
  assert.equal(u.uScanColor.value.getHexString(), 'e78353');
  assert.equal(u.uHalfSize.value, .03);
  assert.equal(u.uHalfStroke.value, .005);
  assert.equal(u.uSpacing.value, .25);
  assert.equal(u.uCrossBrightness.value, 2);
  assert.equal(u.uClayBrightness.value, 1.1);
  assert.equal(u.uLineWidth.value, 1.4);
  assert.equal(u.uTrail.value, .6);
  scan.replay();
  tick(3);
  assert.equal(scan.progress, .5);
  tick(3);
  assert.equal(scan.enabled, false);
  scan.settings.duration = 10;
  tick(.1);
  assert.equal(scan.enabled, false);
  scan.dispose();
});

test('settings survive reload and invalid or blocked storage cannot break startup', () => {
  let value;
  const storage = () => ({ getItem: () => value, setItem: (_, json) => { value = json; } });
  const settings = { ...scanDefaults, enabled: false, duration: 3.5, color: '#44ffaa', stroke: 2.2,
    glassEnabled: false, flutterRate: 2.5, sheen: .1, dispersion: .4 };
  assert.equal(saveScanSettings(settings, storage), true);
  assert.deepEqual(loadScanSettings(storage), settings);
  value = JSON.stringify({ duration: -1, spacing: 0, color: 'bad', enabled: 'yes', progress: 70, stroke: null });
  assert.deepEqual(loadScanSettings(storage), { ...scanDefaults, duration: .4, spacing: 10 });
  value = 'not JSON';
  assert.deepEqual(loadScanSettings(storage), scanDefaults);
  const blocked = () => { throw new Error('blocked'); };
  assert.deepEqual(loadScanSettings(blocked), scanDefaults);
  assert.equal(saveScanSettings(settings, blocked), false);
});

test('fresh visits and reset use the tuned startup scan and glass defaults', () => {
  const expected = {
    enabled: true, duration: .8, color: '#8bdcff', lineWidth: 1, lineBrightness: 1.3, trail: 1.2,
    crossSize: 9.5, stroke: 1.2, spacing: 50, crossBrightness: 1, clayBrightness: .6, clayDetail: 1,
    glassEnabled: true, refraction: 4, dispersion: 1, sheen: .3, flutter: .005, flutterRate: .4,
  };
  const load = values => loadScanSettings(() => ({ getItem: () => JSON.stringify(values) }));
  assert.deepEqual(scanDefaults, expected);
  assert.deepEqual(load(null), expected);
  assert.deepEqual(load({ lineBrightness: .2 }), { ...expected, lineBrightness: .2 });
  const customized = load({ duration: 1.5, dispersion: 5, flutter: -1 });
  assert.equal(customized.duration, 1.5);
  assert.equal(customized.dispersion, 1);
  assert.equal(customized.flutter, 0);
});

test('the glass shares the wave in world space and scrubs back to the same shape', () => {
  const { scan, tick, camera } = fixture();
  const glass = scan.glass.uniforms;
  scan.replay();
  tick(.3);
  const radius = scan.radius, phase = glass.uPhase.value;
  for (const key of ['uSource', 'uEye', 'uRadius', 'uClipToWorld', 'uFade']) {
    assert.equal(glass[key], scan.uniforms[key]);
  }
  assert.equal(glass.uRadius.value, radius);
  scan.seek(.75);
  tick(1);
  assert.ok(glass.uRadius.value > radius);
  assert.ok(glass.uPhase.value > phase);
  camera.position.z -= 8;
  camera.updateMatrixWorld();
  scan.seek(.3 / .8);
  tick(1);
  assert.equal(glass.uRadius.value, radius);
  assert.equal(glass.uPhase.value, phase);
  assert.ok(glass.uEye.value.equals(camera.position));
  scan.dispose();
});

test('glass only uses a temporary render target during the scan', () => {
  const { scan, tick, buffer } = fixture();
  const renderer = { toneMappingExposure: 1 };
  let draws = 0;
  scan.survey.render = () => draws++;
  scan.glass.render = () => draws++;
  scan.replay();
  tick(.2);
  scan.render(renderer, null, buffer);
  assert.equal(draws, 2);
  const target = scan.target;
  assert.equal(target.width, buffer.width);
  let released = false;
  target.addEventListener('dispose', () => { released = true; });
  tick(.2);
  scan.render(renderer, null, buffer);
  assert.equal(scan.target, target);
  tick(.4);
  assert.ok(released && !scan.enabled && !scan.target);
  scan.settings.glassEnabled = false;
  scan.applySettings();
  scan.replay();
  tick(.1);
  scan.render(renderer, null, buffer);
  assert.equal(draws, 5);
  assert.equal(scan.target, null);
  scan.dispose();
});

test('returning from a project keeps the original room fade and clears even a paused scan', () => {
  const { scan, tick } = fixture();
  scan.seek(.45);
  tick(.1);
  const room = createRoomLighting();
  scan.finish();
  room.reveal();
  room.update(.5, false);
  tick(.5);
  assert.ok(room.uniforms.uRoomGlow.value > 0 && room.uniforms.uRoomGlow.value < 1);
  assert.equal(scan.enabled, false);
  assert.equal(scan.radius, null);
  room.update(1, false);
  assert.equal(room.uniforms.uRoomGlow.value, 1);
  scan.dispose();
});
