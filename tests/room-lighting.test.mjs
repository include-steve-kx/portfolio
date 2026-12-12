import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshStandardMaterial } from 'three';
import { hazeMaterial } from '../src/home/gallery/Haze.js';
import { createRoomLighting } from '../src/home/gallery/RoomLighting.js';

test('the room stays dark until the guide is dismissed and fades again on gallery return', () => {
  const room = createRoomLighting({ random: () => 0.5 });
  const { uRoomReveal, uRoomGlow } = room.uniforms;
  assert.equal(room.update(3, true), true);
  assert.equal(uRoomReveal.value, 0);
  assert.equal(uRoomGlow.value, 0);
  room.rewind();
  room.update(3, true);
  assert.equal(uRoomReveal.value, 0);

  room.reveal();
  assert.equal(room.update(0.5, true), true);
  assert.ok(uRoomReveal.value > 0 && uRoomReveal.value < 1);
  assert.equal(room.update(1, true), false);
  assert.equal(uRoomGlow.value, 1);

  room.rewind();
  assert.equal(uRoomReveal.value, 0);
  assert.equal(room.update(0.5, true), true);
  assert.ok(uRoomReveal.value > 0 && uRoomReveal.value < 1);
});

test('a fixture flicker makes two distinct dips and holds exposure for the entire burst', () => {
  const numbers = [0, 0, 0, 0.9, 0.25];
  const room = createRoomLighting({ random: () => numbers.shift() ?? 0.5 });
  const { uRoomReveal, uRoomPointLevels } = room.uniforms;
  room.reveal();
  const values = [];
  for (let frame = 0; frame < 480; frame++) {
    const hold = room.update(1 / 60, true);
    if (uRoomPointLevels.value[0] < 0.999) {
      assert.equal(hold, true);
      assert.equal(uRoomReveal.value, 1);
      assert.deepEqual([...uRoomPointLevels.value.slice(1)], [1, 1]);
    }
    values.push(uRoomPointLevels.value[0]);
  }
  const troughs = values.filter((value, i) => value < 0.9 && value < values[i - 1] && value <= values[i + 1]);
  assert.equal(troughs.length, 2);
  assert.notEqual(troughs[0], troughs[1]);
  assert.equal(values.at(-1), 1);
  assert.equal(room.update(0, true), false);
});

test('equipment materials keep steady shade and haze uniforms', () => {
  const room = createRoomLighting();
  const surface = room.shade(new MeshStandardMaterial());
  const equipment = hazeMaterial(new MeshStandardMaterial());
  const source = '#include <lights_fragment_begin>\n#include <opaque_fragment>';
  const roomShader = { uniforms: {}, fragmentShader: source };
  const equipmentShader = { uniforms: {}, fragmentShader: source };
  surface.onBeforeCompile(roomShader);
  equipment.onBeforeCompile(equipmentShader);
  assert.equal(roomShader.uniforms.uRoomReveal, room.uniforms.uRoomReveal);
  assert.equal(roomShader.uniforms.uHazeGain, room.uniforms.uRoomGlow);
  assert.match(roomShader.fragmentShader, /directLight\.color \*= uRoomPointLevels/);
  assert.equal(equipmentShader.fragmentShader, source);
  assert.equal(equipmentShader.uniforms.uHazeGain.value, 1);
  assert.notEqual(surface.customProgramCacheKey(), equipment.customProgramCacheKey());
});
