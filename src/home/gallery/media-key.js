export const blackKeyShader = /* glsl */`
vec3 mediaKeyToSrgb(vec3 rgb) {
  vec3 straight = max(rgb, vec3(0.0));
  return mix(12.92 * straight, 1.055 * pow(straight, vec3(1.0 / 2.4)) - 0.055,
    step(vec3(0.0031308), straight));
}

float blackKeyOpacity(vec3 rgb, vec2 key) {
  float brightness = dot(rgb, vec3(1.0 / 3.0));
  float feather = max(key.y, 0.0001);
  return key.x <= 0.0 ? 1.0 : smoothstep(max(0.0, key.x - feather), key.x + feather, brightness);
}
`;
