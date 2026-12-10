import * as THREE from 'three';
import {
  chairColor, divisionCount_init, divisionCount_result, globalScale,
  draw_points_start_percentage, draw_points_end_percentage,
  draw_full_mesh_start_percentage, draw_full_mesh_end_percentage,
  draw_explosion_start_percentage, draw_explosion_end_percentage,
} from '../../pages/reer/constants.js';
import { points, points_fat } from '../../pages/reer/points.js';
import { vsReerChairSource, fsReerChairSource } from '../../pages/reer/shaders.js';
import { parabola, remap, remap01, remapCurveEaseIn1, remapCurveEaseOut2 } from '../../pages/reer/mathUtils.js';
import { ExhibitModel } from '../gallery/ExhibitModel.js';
import { easeToTravelLimit, galleryEnclosure } from '../gallery/GalleryEnclosure.js';

const LAYER_DELAY = 1 / 50;
const toCurve = path => new THREE.CatmullRomCurve3(path.map(point => new THREE.Vector3().fromArray(point)), true);
const samples = curve => curve.getSpacedPoints(divisionCount_init);
function coordinates(paths) {
  const values = new Float32Array(paths.reduce((count, path) => count + 3 * path.length, 0));
  let offset = 0;
  for (const path of paths) {
    for (const point of path) {
      point.toArray(values, offset);
      offset += 3;
    }
  }
  return values;
}

const galleryChairVertex = vsReerChairSource
  .replace('attribute float index;', 'attribute float index; attribute vec3 aPrintedPosition, aMorphDelay; uniform float uMorphTime;')
  .replace('vec3 p = position + randomPosition(index, uTime) * 1.5;', `
    vec3 p = mix(position, aPrintedPosition, clamp(vec3(uMorphTime) - aMorphDelay, 0.0, 1.0));
    p += randomPosition(index, uTime) * 1.5;
  `);
const galleryChairFragment = 'uniform float uExhibitLight;\n' + fsReerChairSource
  .replace('vec4( vColor, vAlpha * uAlpha )', 'vec4( vColor * uExhibitLight, vAlpha * uAlpha )');

function pointCloud(original) {
  const wide = coordinates(points_fat.map(path => samples(toCurve(path))));
  const narrow = coordinates(original);
  const geometry = new THREE.BufferGeometry();
  const layerLength = divisionCount_result * 3;
  const delays = Float32Array.from({ length: wide.length }, (_, i) => LAYER_DELAY * Math.ceil(i / layerLength));
  geometry.setAttribute('position', new THREE.BufferAttribute(wide, 3));
  geometry.setAttribute('aPrintedPosition', new THREE.BufferAttribute(narrow, 3));
  geometry.setAttribute('aMorphDelay', new THREE.BufferAttribute(delays, 3));
  geometry.setAttribute('index', new THREE.BufferAttribute(Int8Array.from({ length: wide.length / 3 }, (_, i) => i), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const uniforms = {
    uColor: { value: chairColor },
    uTime: { value: 0 },
    uBoundingSphereCenter: { value: geometry.boundingSphere.center },
    uBoundingSphereRadius: { value: geometry.boundingSphere.radius },
    uBoundingBoxCenter: { value: geometry.boundingBox.getCenter(new THREE.Vector3()) },
    uBoundingBoxSize: { value: geometry.boundingBox.getSize(new THREE.Vector3()) },
    uT2: { value: 0 },
    uMorphTime: { value: 0 },
    uAnimDirection: { value: 2 },
    uAnimDone: { value: false },
    uAlpha: { value: 0 },
    uExhibitLight: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: galleryChairVertex,
    fragmentShader: galleryChairFragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms,
  });
  const mesh = new THREE.Points(geometry, material);
  const duration = LAYER_DELAY * (original.length - 1) + 1;

  return {
    mesh,
    update(progress, clock) {
      const phase = remap01(progress, draw_points_start_percentage, draw_points_end_percentage);
      mesh.visible = phase > 0 && phase < 1;
      if (!mesh.visible) return;
      const eased = remapCurveEaseOut2(phase, 0, 1, 0, 1, 2);
      uniforms.uMorphTime.value = eased * duration;
      uniforms.uT2.value = eased;
      uniforms.uTime.value = clock;
      uniforms.uAlpha.value = parabola(phase, 0.3);
      uniforms.uAnimDone.value = phase >= 0.99;
    },
  };
}

function printedLayers(curves) {
  const mesh = new THREE.Group();
  const layers = [];
  function prepareLayer() {
    const curve = curves[layers.length];
    if (!curve) return;
    const local = curve.clone();
    const center = local.points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(local.points.length);
    for (const point of local.points) point.sub(center);
    const layer = new THREE.Mesh(new THREE.TubeGeometry(local, 200, 0.089, 16, false),
      new THREE.MeshStandardMaterial({
        color: chairColor, roughness: 0.1, transparent: true, side: THREE.DoubleSide, fog: false,
      }));
    layer.position.copy(center);
    layer.layers.mask = mesh.layers.mask;
    layer.frustumCulled = false;
    layer.visible = false;
    mesh.add(layer);
    layers.push(layer);
  }
  const duration = LAYER_DELAY * (curves.length - 1) + 1;
  return {
    mesh,
    prepareLayer,
    update(progress, clock) {
      mesh.visible = progress >= draw_full_mesh_start_percentage && progress <= draw_full_mesh_end_percentage;
      if (!mesh.visible) return;
      mesh.position.y = Math.sin(clock * 3) * 0.03 / globalScale;
      const time = remap(progress, draw_full_mesh_start_percentage, draw_full_mesh_end_percentage, 0, duration);
      while (layers.length < curves.length && time > LAYER_DELAY * layers.length) prepareLayer();
      layers.forEach((layer, index) => {
        const start = LAYER_DELAY * index;
        layer.visible = time > start;
        layer.scale.setScalar(remapCurveEaseOut2(time, start, start + 1, 1.3, 1, 2));
        layer.material.opacity = remapCurveEaseOut2(time, start, start + 1, 0.1, 1, 2);
      });
    },
  };
}

function fragments(paths) {
  const up = new THREE.Vector3(0, 1, 0);
  const parts = paths.flatMap(path => path.map((start, i) => {
    const end = path[(i + 1) % path.length];
    const center = start.clone().lerp(end, 0.5);
    const velocity = center.clone().normalize().addScaledVector(new THREE.Vector3().randomDirection(), 0.4)
      .multiplyScalar(6 + Math.random() * 6);
    return {
      center, velocity,
      initial: new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, end.clone().sub(start).normalize())),
      final: new THREE.Euler(Math.random() * 10, Math.random() * 10, Math.random() * 10),
      scale: new THREE.Vector3(0.7 + Math.random() * 0.3, 0.7 + Math.random() * 0.3, 0.7 + Math.random() * 0.3),
    };
  }));
  const geometry = new THREE.CylinderGeometry(0.1, 0.1, 0.4, 8, 1);
  const material = new THREE.MeshStandardMaterial({ color: chairColor, side: THREE.DoubleSide, transparent: true, fog: false });
  const mesh = new THREE.InstancedMesh(geometry, material, parts.length);
  mesh.frustumCulled = false;
  const instance = new THREE.Object3D();
  return {
    mesh,
    update(progress) {
      mesh.visible = progress >= draw_explosion_start_percentage && progress < draw_explosion_end_percentage;
      if (!mesh.visible) return;
      const t = remapCurveEaseIn1(progress, draw_explosion_start_percentage, draw_explosion_end_percentage, 0, 1);
      mesh.updateWorldMatrix(true, false);
      const m = mesh.matrixWorld.elements;
      const heightMargin = 0.08 + 0.56 * Math.hypot(m[1], m[5], m[9]);
      const bottom = galleryEnclosure.bottom + heightMargin;
      const top = galleryEnclosure.top - heightMargin;
      const travel = t - 0.5 * t * t;
      parts.forEach(({ center, velocity, initial, final, scale }, i) => {
        const y = m[1] * center.x + m[5] * center.y + m[9] * center.z + m[13];
        const rise = m[1] * velocity.x + m[5] * velocity.y + m[9] * velocity.z;
        const limit = rise < 0 ? (bottom - y) / rise : (top - y) / rise;
        instance.position.copy(center).addScaledVector(velocity, easeToTravelLimit(travel, limit));
        instance.rotation.set(THREE.MathUtils.lerp(initial.x, final.x, t), THREE.MathUtils.lerp(initial.y, final.y, t),
          THREE.MathUtils.lerp(initial.z, final.z, t));
        instance.scale.copy(scale);
        instance.updateMatrix();
        mesh.setMatrixAt(i, instance.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.material.opacity = 1 - t;
    },
  };
}

export function createReer() {
  const curves = points.map(toCurve);
  const paths = curves.map(samples);
  const cloud = pointCloud(paths);
  const print = printedLayers(curves);
  let explosion;
  const chair = new THREE.Group();
  chair.rotation.set(Math.PI / 8, Math.PI / 4, 0);
  chair.scale.setScalar(globalScale);
  chair.add(cloud.mesh, print.mesh);
  chair.updateMatrixWorld(true);
  const bounds = cloud.mesh.geometry.boundingBox.clone().applyMatrix4(chair.matrixWorld);
  const piece = new ExhibitModel(chair, { name: 'Reer', bounds });
  let progress = 0.04;
  let clock = 0;
  let automatic = true;
  let direction = 1;

  function pose() {
    cloud.update(progress, clock);
    print.update(progress, clock);
    if (!explosion && progress >= draw_explosion_start_percentage - 0.04 && progress < draw_explosion_end_percentage) {
      explosion = fragments(paths);
      explosion.mesh.layers.mask = chair.layers.mask;
      chair.add(explosion.mesh);
    }
    explosion?.update(progress);
    piece.dirty = true;
  }
  piece.control = (action, value) => {
    if (action === 'nextPhase') {
      const phases = [0.04, draw_full_mesh_start_percentage + 0.1, draw_explosion_start_percentage + 0.06];
      const next = phases.find(phase => phase > progress + 0.001) ?? phases[0];
      piece.control('phase', next * 100);
    }
    if (action === 'phase') {
      automatic = false;
      progress = THREE.MathUtils.clamp(value / 100, 0, 1);
      pose();
    }
  };
  piece.pointer = (uv, action) => {
    if (uv && action === 'tap') piece.control('phase', (uv.x - 0.25) * 200);
  };
  piece.advance = (dt, { centered, motion }) => {
    if (!centered || !motion) return;
    clock += dt;
    // Prepare one layer at a time after the point cloud is on screen.
    if (automatic && progress < draw_full_mesh_end_percentage) print.prepareLayer();
    if (automatic) {
      progress += 0.2 * direction * dt;
      if (progress >= 1 || progress <= 0) {
        progress = THREE.MathUtils.clamp(progress, 0, 1);
        direction *= -1;
      }
    }
    if (automatic || progress < draw_explosion_start_percentage) pose();
  };
  piece.state = () => ({
    progress, automatic,
    phase: progress < draw_full_mesh_start_percentage ? 'Point cloud'
      : progress < draw_explosion_start_percentage ? 'Printed layers' : 'Fragments',
  });
  pose();
  return piece;
}
