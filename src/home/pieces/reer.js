import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { points, points_fat } from '../../pages/reer/points.js';
import { chairColor } from '../../pages/reer/constants.js';
import { LiveScene } from '../halo/voxel/LiveScene.js';

const STEPS = 72;
const PIECES_PER_LAYER = 24;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const toCurve = (path) => new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), true);

export function createReer() {
  const chair = new THREE.Group();
  const curves = points.map(toCurve);
  const stableBounds = new THREE.Box3().setFromPoints(curves.flatMap(curve => curve.points));

  const toSamples = (paths) => Float32Array.from(paths.flatMap(curve =>
    curve.getSpacedPoints(STEPS).flatMap(p => p.toArray())));
  const sparse = toSamples(points_fat.map(toCurve));
  const gathered = toSamples(curves);
  const pointGeometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(gathered.slice(), 3).setUsage(THREE.DynamicDrawUsage);
  pointGeometry.setAttribute('position', positions);
  pointGeometry.computeBoundingSphere();
  const pointMaterial = new THREE.ShaderMaterial({
    uniforms: { tint: { value: chairColor.clone() } },
    vertexShader: `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_PointSize = 2.4;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      void main() {
        if (distance(gl_PointCoord, vec2(.5)) > .5) discard;
        gl_FragColor = vec4(tint, 1.);
      }`,
  });
  const cloud = new THREE.Points(pointGeometry, pointMaterial);
  chair.add(cloud);

  // The original stacked chair curves form a single draw. The print phase
  // reveals those exact paths layer by layer, as on the original homepage.
  const tubes = curves.map(curve => new THREE.TubeGeometry(curve, STEPS, 0.085, 6, true));
  const layerSize = tubes[0].index.count;
  const solidGeometry = mergeGeometries(tubes);
  for (const tube of tubes) tube.dispose();
  const solidMaterial = new THREE.MeshStandardMaterial({
    color: chairColor, roughness: 0.36, emissive: chairColor, emissiveIntensity: 0.16,
  });
  const solid = new THREE.Mesh(solidGeometry, solidMaterial);
  chair.add(solid);

  const fragmentMaterial = solidMaterial.clone();
  const fragments = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.09, 0.38, 6),
    fragmentMaterial, curves.length * PIECES_PER_LAYER);
  fragments.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  chair.add(fragments);
  const up = new THREE.Vector3(0, 1, 0);
  const seed = stableBounds.getCenter(new THREE.Vector3());
  const descriptors = curves.flatMap((curve, i) => Array.from({ length: PIECES_PER_LAYER }, (_, j) => {
    const t = j / PIECES_PER_LAYER;
    const position = curve.getPointAt(t);
    const start = new THREE.Quaternion().setFromUnitVectors(up, curve.getTangentAt(t));
    const variation = (Math.sin(i * 8.9 + j * 3.1) + 1) / 2;
    const axis = position.clone().sub(seed).normalize();
    axis.y += 0.16 * Math.sin(j * 2.3);
    const end = new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), 2 + variation * 4).multiply(start);
    return { position, start, end, velocity: axis.multiplyScalar(1.8 + variation * 4.6) };
  }));

  const piece = new LiveScene(chair, {
    name: 'Reer', bounds: stableBounds.expandByScalar(0.8), fill: 0.75,
    yaw: Math.PI / 4, tilt: Math.PI / 8, thickness: 1.6, gain: 1.2,
  });
  const instance = new THREE.Object3D();
  let progress = 0.55;
  let goal = progress;
  let autoplay = true;
  let direction = 1;

  function pose() {
    cloud.visible = progress < 0.34;
    solid.visible = progress >= 0.34 && progress < 0.683;
    fragments.visible = progress >= 0.683;
    if (cloud.visible) {
      const t = smoothstep(progress, 0, 0.34);
      for (let i = 0; i < gathered.length; i++) positions.array[i] = lerp(sparse[i], gathered[i], t);
      positions.needsUpdate = true;
    }
    if (solid.visible) {
      const n = Math.round(smoothstep(progress, 0.31, 0.64) * layerSize * curves.length / 3) * 3;
      solidGeometry.setDrawRange(0, n);
    }
    if (fragments.visible) {
      const t = smoothstep(progress, 0.683, 1);
      descriptors.forEach(({ position, start, end, velocity }, i) => {
        instance.position.copy(position).addScaledVector(velocity, t * (1 - 0.35 * t));
        instance.quaternion.copy(start).slerp(end, t);
        instance.scale.setScalar(1 - 0.55 * t);
        instance.updateMatrix();
        fragments.setMatrixAt(i, instance.matrix);
      });
      fragments.instanceMatrix.needsUpdate = true;
    }
    piece.dirty = true;
  }

  piece.control = (action, value) => {
    if (action === 'auto') autoplay = !autoplay;
    if (action === 'phase') {
      autoplay = false;
      goal = clamp(value / 100, 0, 1);
    }
  };
  piece.pointer = (uv, action) => {
    if (uv && action === 'tap') piece.control('phase', clamp((uv.x - 0.25) * 200, 0, 100));
  };
  piece.advance = (dt, { centered, motion }) => {
    if (!centered) return;
    if (autoplay && motion) {
      goal += dt * direction * 0.09;
      if (goal >= 0.98 || goal <= 0.045) {
        goal = clamp(goal, 0.045, 0.98);
        direction *= -1;
      }
    }
    if (Math.abs(progress - goal) < 0.0001) return;
    progress = motion && autoplay ? lerp(progress, goal, 1 - Math.exp(-dt * 12)) : goal;
    pose();
  };
  piece.state = () => ({ progress, goal, automatic: autoplay });
  pose();
  return piece;
}
