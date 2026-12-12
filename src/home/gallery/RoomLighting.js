import { MathUtils, ShaderChunk } from 'three';
import { hazeMaterial } from './Haze.js';
import { projectLightCount } from './ProjectLighting.js';

const revealDuration = 1.25;
const pulseDuration = 0.35;

// Three's lights stay steady for the live models. Only room materials use
// these gains, including when the floor draws a reflection of the scene.
const roomLights = ShaderChunk.lights_fragment_begin
  .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', `$&
    #if UNROLLED_LOOP_INDEX < ${projectLightCount}
      directLight.color *= uRoomPointLevels[ i ];
    #endif
  `)
  .replace('getDirectionalLightInfo( directionalLight, directLight );', '$&\n\tdirectLight.color *= uRoomFillLevel;')
  .replace(
    'getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );',
    'getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ) * uRoomFillLevel;',
  );

export function createRoomLighting({ random = Math.random } = {}) {
  const pointLevels = new Float32Array(projectLightCount).fill(1);
  const uniforms = {
    uRoomReveal: { value: 0 },
    uRoomPointLevels: { value: pointLevels },
    uRoomFillLevel: { value: 1 },
    uRoomGlow: { value: 0 },
  };
  let started = false;
  let revealTime = 0;
  let quietTime;
  let burst;

  function endBurst() {
    burst = null;
    quietTime = MathUtils.lerp(6, 14, random());
    pointLevels.fill(1);
    uniforms.uRoomFillLevel.value = 1;
  }

  function rewind() {
    revealTime = 0;
    uniforms.uRoomReveal.value = 0;
    uniforms.uRoomGlow.value = 0;
    endBurst();
  }

  function beginBurst() {
    const fixture = Math.floor(random() * (projectLightCount + 1));
    const fillOnly = fixture === projectLightCount;
    const dips = Array.from({ length: random() < 0.6 ? 2 : 3 }, () => (
      MathUtils.lerp(fillOnly ? 0.15 : 0.30, fillOnly ? 0.36 : 0.60, random())
    ));
    burst = { fixture, fillOnly, dips, elapsed: 0 };
  }

  function stepBurst(dt) {
    burst.elapsed += dt;
    const phase = burst.elapsed / pulseDuration;
    const pulse = Math.floor(phase);
    if (pulse >= burst.dips.length) {
      endBurst();
      return;
    }
    const dip = burst.dips[pulse] * Math.sin(Math.PI * (phase - pulse)) ** 2;
    if (!burst.fillOnly) pointLevels[burst.fixture] = 1 - dip;
    uniforms.uRoomFillLevel.value = 1 - dip * (burst.fillOnly ? 1 : 0.22);
  }

  rewind();
  return {
    uniforms,
    reveal() { started = true; },
    rewind,
    update(dt, motion) {
      if (started) revealTime = Math.min(revealDuration, revealTime + dt);
      const reveal = MathUtils.smoothstep(revealTime, 0, revealDuration);
      uniforms.uRoomReveal.value = reveal;
      if (reveal === 1 && motion) {
        if (!burst) {
          quietTime -= dt;
          if (quietTime <= 0) beginBurst();
        }
        if (burst) stepBurst(dt);
      } else if (burst) endBurst();
      uniforms.uRoomGlow.value = reveal * uniforms.uRoomFillLevel.value;
      return reveal < 1 || Boolean(burst);
    },
    shade(material) {
      const key = material.customProgramCacheKey();
      hazeMaterial(material, uniforms.uRoomGlow);
      const compile = material.onBeforeCompile;
      material.onBeforeCompile = (shader, renderer) => {
        compile.call(material, shader, renderer);
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = `
          uniform float uRoomReveal, uRoomFillLevel;
          uniform float uRoomPointLevels[${projectLightCount}];
          ${shader.fragmentShader}
        `.replace('#include <lights_fragment_begin>', roomLights)
          .replace('#include <opaque_fragment>', 'outgoingLight *= uRoomReveal;\n#include <opaque_fragment>');
      };
      material.customProgramCacheKey = () => `${key}|room-lighting`;
      return material;
    },
  };
}
