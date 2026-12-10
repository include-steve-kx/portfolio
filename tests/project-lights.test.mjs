import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Scene, Vector3 } from 'three';
import { ProjectLighting, projectLightIntensity } from '../src/home/gallery/ProjectLighting.js';

test('exhibit lights reach the configured endpoints and fade out at handoff', () => {
  assert.equal(projectLightIntensity(0, 9, 58), 58);
  assert.equal(projectLightIntensity(-1, 9, 58), 9);
  assert.equal(projectLightIntensity(1, 9, 58), 9);
  assert.equal(projectLightIntensity(1.5, 9, 58), 0);
  assert.equal(projectLightIntensity(-0.5, 9, 58), projectLightIntensity(0.5, 9, 58));
});

test('only three light objects are reused across carousel changes', () => {
  const scene = new Scene();
  const lighting = new ProjectLighting(scene);
  const lights = [...scene.children];
  const slots = ['#e75444', '#63ade5', '#fcba7f', '#b4d278'].map((color, i) => {
    const group = new Group();
    group.position.set(i * 3, 4, 0);
    group.updateMatrixWorld();
    return { frame: { group }, entry: { color } };
  });
  lighting.placeFixtures(slots.slice(0, 3).map((slot, i) => ({ slot, offset: i - 1 })));
  const [released] = lighting.fixtures;
  const center = lighting.fixtures.find(fixture => fixture.slot === slots[1]);
  assert.ok(center.light.position.distanceTo(new Vector3(3, 2.4, 2.2)) < 1e-8);
  slots[1].layer = { opts: { lightIntensity: 0.37 } };
  lighting.placeFixtures(slots.slice(0, 3).map((slot, i) => ({ slot, offset: i - 1 })));
  assert.equal(center.light.intensity, 37);
  assert.equal(released.light.intensity, lighting.intensity.side);
  lighting.placeFixtures(slots.slice(1).map((slot, i) => ({ slot, offset: i - 1 })));
  assert.equal(released.slot, slots[3]);
  assert.equal(released.light.color.getHexString(), 'b4d278');
  assert.deepEqual(scene.children, lights);
  lighting.placeFixtures([{ slot: slots[3], offset: 0 }]);
  assert.equal(lights.filter(light => light.intensity > 0).length, 1);
  lighting.dispose();
  assert.equal(scene.children.length, 0);
});
