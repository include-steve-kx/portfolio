import { MathUtils, PerspectiveCamera, Vector3 } from 'three';

const preferredOrder = ['Cam_Main', 'Cam_Desk', 'Cam_Low', 'Cam_Side'];
const startPosition = new Vector3(0, 7.808, 22.931);
const startPitch = MathUtils.degToRad(-8);
const startTarget = new Vector3(0, startPosition.y + (startPosition.z - 0.968) * Math.tan(startPitch), 0.968);
const startFov = 39.76;
const startHalfWidth = Math.tan(MathUtils.degToRad(startFov / 2)) * 1.29;
const deskPosition = new Vector3(3.265021, 1.156986, 5.911485);
const deskTarget = new Vector3(2.113792, 2.356868, -0.463549);
const deskPortraitPosition = deskPosition.clone().add(new Vector3(0.02, 0, 0.34));
const deskPortraitTarget = deskTarget.clone().add(new Vector3(0.6, 0, 0));
const deskParallaxScale = 0.08;

export function createCameraViews(cameras, initialView, onChange) {
  const presets = new Map([['start', { label: 'Start', source: null }]]);
  const cameraNames = new Set([...preferredOrder, ...Object.keys(cameras)]);
  for (const name of cameraNames) {
    if (name === 'Cam_Desk') {
      presets.set('desk', { label: 'Desk', source: null });
      continue;
    }
    if (!Object.hasOwn(cameras, name)) continue;
    const label = name.replace(/^Cam_/, '');
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (!presets.has(id)) presets.set(id, { label, source: cameras[name] });
  }
  const order = [...presets.keys()];
  const options = Object.fromEntries([...presets].map(([id, { label }]) => [label, id]));
  const poses = new Map();
  const resolve = id => presets.has(id?.toLowerCase()) ? id.toLowerCase() : 'start';
  let selected = resolve(initialView);
  let parallaxScale = selected === 'desk' ? deskParallaxScale : 1;
  let fromParallaxScale = parallaxScale;
  const view = {
    get preset() { return selected; },
    set preset(id) { select(id); },
    get parallaxScale() { return parallaxScale; },
    mode: 'parallax',
    parallax: 2.5,
    fitPortrait: true,
  };
  const rig = new PerspectiveCamera(startFov, 1, 0.05, 300);
  const target = new Vector3();
  const startEye = startPosition.clone();
  const fromPosition = new Vector3(), fromTarget = new Vector3();
  const toPosition = new Vector3(), toTarget = new Vector3();
  let fromFov = startFov, toFov = startFov;
  let width = 1, height = 1;
  let elapsed = 0, duration = 0;

  // Compute Start even when a link opens another view. The survey wave
  // originates here, independent of the live camera and pointer parallax.
  function fitStart() {
    startEye.copy(startPosition);
    if (!view.fitPortrait) return startFov;
    const narrow = width < 640;
    const halfWidthLimit = narrow ? startHalfWidth * 0.84 : startHalfWidth;
    const requiredFov = MathUtils.radToDeg(2 * Math.atan(halfWidthLimit / rig.aspect));
    const maxFov = rig.aspect < 1 ? 78 : 66;
    if (requiredFov > maxFov) {
      const halfWidth = Math.tan(MathUtils.degToRad(maxFov / 2)) * rig.aspect;
      startEye.copy(startTarget).lerp(startPosition, halfWidthLimit / halfWidth);
    }
    return MathUtils.clamp(requiredFov, narrow ? 31 : startFov, maxFov);
  }

  function fitDestination() {
    const fittedFov = fitStart();
    const pose = poses.get(selected);
    if (pose) {
      toPosition.copy(pose.position);
      toTarget.copy(pose.target);
      toFov = pose.fov;
      return;
    }

    if (selected === 'desk') {
      const portrait = 1 - MathUtils.smoothstep(rig.aspect, 0.62, 1.4);
      toPosition.lerpVectors(deskPosition, deskPortraitPosition, portrait);
      toTarget.lerpVectors(deskTarget, deskPortraitTarget, portrait);
      // Keep the full monitor in frame as the viewport narrows.
      const requiredFov = MathUtils.radToDeg(2 * Math.atan(0.5 / rig.aspect));
      toFov = MathUtils.clamp(requiredFov, 48, 100);
      return;
    }

    const { source } = presets.get(selected);
    if (source) {
      source.getWorldPosition(toPosition);
      source.getWorldDirection(toTarget).multiplyScalar(selected === 'low' ? 5 : 14).add(toPosition);
      toFov = source.fov;
      return;
    }

    toPosition.copy(startEye);
    toTarget.copy(startTarget);
    toFov = fittedFov;
    if (rig.aspect > 1 && height < 460) {
      // Keep the center hoist above the text on short landscape viewports.
      const pitch = MathUtils.degToRad(10 - toFov / 2);
      toTarget.y = toPosition.y + (toPosition.z - toTarget.z) * Math.tan(pitch);
    }
  }

  function applyPose(progress) {
    rig.position.lerpVectors(fromPosition, toPosition, progress);
    target.lerpVectors(fromTarget, toTarget, progress);
    rig.fov = MathUtils.lerp(fromFov, toFov, progress);
    parallaxScale = MathUtils.lerp(fromParallaxScale, selected === 'desk' ? deskParallaxScale : 1, progress);
    rig.lookAt(target);
  }

  function transitionToPose() {
    fromPosition.copy(rig.position);
    fromTarget.copy(target);
    fromFov = rig.fov;
    fromParallaxScale = parallaxScale;
    fitDestination();
    elapsed = 0;
    duration = MathUtils.clamp(fromPosition.distanceTo(toPosition) / 10, 1.15, 1.75);
  }

  function select(id) {
    const next = resolve(id);
    if (next === selected) return;
    selected = next;
    transitionToPose();
    onChange?.(selected);
  }

  return {
    rig,
    target,
    get startEye() { return poses.get('start')?.position ?? startEye; },
    view,
    options,
    select,
    savePose() {
      if (!poses.has(selected)) poses.set(selected, { position: new Vector3(), target: new Vector3() });
      const pose = poses.get(selected);
      pose.position.copy(rig.position);
      pose.target.copy(target);
      pose.fov = rig.fov;
      elapsed = duration;
      parallaxScale = selected === 'desk' ? deskParallaxScale : 1;
    },
    resetPose() {
      if (poses.delete(selected)) transitionToPose();
    },
    cycle() { select(order[(order.indexOf(selected) + 1) % order.length]); },
    resize(nextWidth, nextHeight) {
      width = nextWidth;
      height = nextHeight;
      rig.aspect = width / height;
      fitDestination();
      if (elapsed >= duration) applyPose(1);
    },
    update(dt) {
      if (elapsed >= duration) return;
      elapsed = Math.min(elapsed + dt, duration);
      applyPose(MathUtils.smootherstep(elapsed, 0, duration));
    },
  };
}
