import * as THREE from 'three';
import { assetUrl } from '../../site/paths.js';

/** RGB cell texture used by the original homepage's background reel. */
export function loadScreenPixels(onReady) {
  const ready = { value: false };
  const texture = new THREE.TextureLoader().load(assetUrl('imgs/rgb.jpg'), () => {
    ready.value = true;
    onReady();
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return {
    uRgbTexture: { value: texture }, uRgbReady: ready, uRgbEnabled: { value: true },
    uRgbDensity: { value: 15 }, uRgbStrength: { value: 1 }, uRgbGain: { value: 1 },
  };
}

export const screenPixelShader = /* glsl */`
varying vec2 vPanelUv;
uniform sampler2D uRgbTexture;
uniform bool uRgbReady, uRgbEnabled;
uniform vec2 uPanelSize;
uniform float uRgbDensity, uRgbStrength, uRgbGain;

vec3 screenPixels() {
  if (!uRgbEnabled || !uRgbReady) return vec3(1.0);
  vec2 cells = vPanelUv * uPanelSize * uRgbDensity;
  float footprint = max(length(dFdx(cells)), length(dFdy(cells)));
  float strength = uRgbStrength * (1.0 - smoothstep(0.35, 0.8, footprint));
  // The original tile contains nine RGB columns and six rows.
  vec3 rgb = texture2D(uRgbTexture, cells / vec2(9.0, 6.0)).rgb;
  return uRgbGain * mix(vec3(1.0), (1.0 + rgb) / 1.265, strength);
}`;
