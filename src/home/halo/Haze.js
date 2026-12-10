import * as THREE from 'three';

/**
 * Haze lit by the display.
 *
 * Every built-in material gets (through the fog chunks, so one global switch):
 *   colour = surface * T + fogColor * (1 - T) + inscatter
 *   T          = exp(-density * distance)                       (extinction, FogExp2.density used as sigma)
 *   inscatter  = sum over 4 light columns of the analytic single-scattering integral of a point light along the
 *                view ray: I / h * (atan((L - t0) / h) - atan(-t0 / h))   (h = ray-to-light distance, softened)
 * The 4 columns take their colour from the live LED frame (ContentLights' GPU reduction), so the haze glows
 * cyan when the halo is cyan, red when the content is red ... at 4 atan pairs per pixel, no ray marching.
 */
export const HAZE = {
  uHazePos: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
  uHazeCol: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
  uHazeSoft: { value: 2.0 },
};

export const HAZE_GLSL = /* glsl */`
uniform vec3 uHazePos[4]; uniform vec3 uHazeCol[4]; uniform float uHazeSoft;
vec3 hazeInscatter(vec3 ro, vec3 rd, float L) {
  vec3 acc = vec3(0.0);
  float s2 = max(uHazeSoft * uHazeSoft, 1e-4);
  for (int i = 0; i < 4; i++) {
    vec3 d = uHazePos[i] - ro;
    float t0 = dot(d, rd);
    float h = sqrt(max(dot(d, d) - t0 * t0, 0.0) + s2);
    acc += uHazeCol[i] * ((atan((L - t0) / h) + atan(t0 / h)) / h);
  }
  return acc;
}
`;

let installed = false;
/** Replace three's fog chunks (call before the first render). Scene must use THREE.FogExp2. */
export function installHaze() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vHazeWorld;
#endif`;
  C.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  {
    vec4 hw = vec4( transformed, 1.0 );
    #ifdef USE_BATCHING
      hw = batchingMatrix * hw;
    #endif
    #ifdef USE_INSTANCING
      hw = instanceMatrix * hw;
    #endif
    vHazeWorld = ( modelMatrix * hw ).xyz;
  }
#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vHazeWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${HAZE_GLSL}
#endif`;
  C.fog_fragment = `#ifdef USE_FOG
  {
    vec3 hzD = vHazeWorld - cameraPosition;
    float hzL = length( hzD );
    #ifdef FOG_EXP2
      float hzT = exp( - fogDensity * hzL );
    #else
      float hzT = 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
    #endif
    gl_FragColor.rgb = gl_FragColor.rgb * hzT + fogColor * ( 1.0 - hzT ) + hazeInscatter( cameraPosition, hzD / max( hzL, 1e-4 ), hzL );
  }
#endif`;
}

/** Give a built-in material the shared haze uniforms (without this the haze term is just zero). */
export function hazeMaterial(m) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { Object.assign(sh.uniforms, HAZE); prev?.call(m, sh, r); };
  return m;
}
