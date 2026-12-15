import { Matrix3 } from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// The same radial wave can be viewed from inside (Start) or outside (Desk).
// Intersect the viewing ray with it instead of drawing a second sphere mesh.
const vertexShader = /* glsl */`
  uniform mat4 uClipToWorld;
  uniform vec3 uEye;
  varying vec3 vRay;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 p = uClipToWorld * vec4(position.xy, 0., 1.);
    vRay = p.xyz / p.w - uEye;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const fragmentShader = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform mat3 uWorldToView;
  uniform vec3 uEye, uSource;
  uniform vec2 uTexel;
  uniform float uRadius, uFade, uExposure;
  uniform float uRefraction, uDispersion, uSheen, uFlutter, uPhase;
  varying vec3 vRay;
  varying vec2 vUv;

  // Aer0lith's undulating scan membrane. Perturb the optical normal only,
  // keeping the edge on exactly the same radius as the line and crosses.
  vec3 shellNormal(vec3 d) {
    vec3 a = vec3(6., 3., 5.), b = vec3(-4., 9., 3.), c = vec3(7., -5., 10.);
    vec3 phases = vec3(dot(d, a), dot(d, b), dot(d, c)) + uPhase * vec3(2.8, -3.6, 4.5);
    vec3 w = vec3(.55, .3, .15) * cos(phases);
    vec3 slope = a * w.x + b * w.y + c * w.z;
    vec2 ripple = sin(vec2(d.y * 24. + d.z * 13. - uPhase * 3.,
                           d.x * 21. - d.z * 17. + uPhase * 2.4));
    slope.xy += ripple * 4.5;
    return normalize(d - uFlutter * (slope - d * dot(slope, d)));
  }

  // Alpha holds distance to the visible surface in metres. Keep foreground
  // silhouettes out of the displaced samples, including the two split colors.
  vec3 sampleBehind(vec2 offset, float hit, vec3 original) {
    vec2 uv = clamp(vUv + offset, .5 * uTexel, 1. - .5 * uTexel);
    vec4 sampleColor = texture2D(tDiffuse, uv);
    return mix(original, sampleColor.rgb, smoothstep(-.04, .05, sampleColor.a - hit));
  }

  vec3 glass(vec4 scene) {
    vec3 ray = normalize(vRay);
    vec3 origin = uEye - uSource;
    float b = dot(origin, ray);
    float h = b * b - dot(origin, origin) + uRadius * uRadius;
    if (h <= 0.) return scene.rgb;
    float root = sqrt(h);
    bool inside = -b - root <= 0.;
    float hit = inside ? -b + root : -b - root;
    float gap = scene.a - hit;
    if (hit <= 0. || gap <= 0.) return scene.rgb;

    vec3 d = normalize(origin + hit * ray);
    vec3 n = shellNormal(d);
    if (inside) n = -n;
    float grazing = pow(1. - clamp(abs(dot(n, ray)), 0., 1.), 2.);
    float lip = 1. - smoothstep(.05, 1.65, gap);
    float fade = smoothstep(0., 6., uRadius) * (1. - uFade) * smoothstep(0., .22, gap);
    float coverage = fade * min(1., .5 + .5 * grazing + .5 * lip);
    vec3 viewNormal = uWorldToView * n;

    // Match the wing trails' bend in pixels at 1080p, independent of DPR.
    vec2 aspect = vec2(uTexel.x / uTexel.y, 1.);
    vec2 offset = viewNormal.xy * aspect * (28. / 1080.) * uRefraction * coverage;
    float split = uDispersion * coverage * (.3 + .7 * max(lip, grazing));
    vec3 color = sampleBehind(offset, hit, scene.rgb);
    if (split > .001) {
      color.r = sampleBehind(offset * (1. + split), hit, scene.rgb).r;
      color.b = sampleBehind(offset * (1. - split), hit, scene.rgb).b;
    }
    // The Start camera is inside the shell, where grazing reflections alone
    // all but disappear. Catch a strip of overhead light on the curved edge.
    vec3 reflected = reflect(ray, n);
    float stripe = dot(reflected, normalize(vec3(.09, 1., -.23)));
    float panel = exp(-stripe * stripe * 700.) + .28 * exp(-stripe * stripe * 62.);
    float rim = 1. - smoothstep(.015, .22, abs(gap - .27));
    float shine = .06 + .7 * grazing + .55 * lip + panel * (.5 + lip)
      + rim * (.5 + 1.6 * smoothstep(-.25, .5, reflected.y));
    float sheen = min(.85, uSheen * coverage * shine);
    return mix(color, vec3(.8, .9, 1.) / uExposure, sheen);
  }

  void main() {
    vec4 scene = texture2D(tDiffuse, vUv);
    gl_FragColor = vec4(uRadius > 0. ? glass(scene) : scene.rgb, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createScanGlass(scan) {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, uWorldToView: { value: new Matrix3() },
      uRefraction: { value: 0 }, uDispersion: { value: 0 }, uSheen: { value: 0 },
      uFlutter: { value: 0 }, uPhase: { value: 0 },
    },
    vertexShader, fragmentShader,
  });
  // Share the scan's uniforms by reference so playback and scrubbing cannot drift.
  for (const key of ['uClipToWorld', 'uEye', 'uSource', 'uRadius', 'uFade', 'uTexel', 'uExposure']) {
    pass.uniforms[key] = scan.uniforms[key];
  }
  pass.material.depthTest = pass.material.depthWrite = false;
  return pass;
}
