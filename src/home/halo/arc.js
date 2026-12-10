import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AutoExposure } from './AutoExposure.js';
import { BeadRenderer } from './BeadRenderer.js';
import { Carousel } from './Carousel.js';
import { ScrollGestures } from './Gestures.js';
import { GlassGallery } from './GlassGallery.js';
import { hazeMaterial, installHaze } from './Haze.js';
import { MonitorView } from './Monitor.js';
import { ParallaxInput } from './Parallax.js';
import { LedProjectCorners } from './ProjectCorners.js';
import { ProjectLighting } from './ProjectLighting.js';
import { ContentLights, loadVenue } from './Venue.js';
import { buildStrands, loadLattice } from './lattice.js';
import { VoxelFrame } from './voxel/VoxelFrame.js';
import { bindArcPointer } from './arc-pointer.js';
import { createProjectLayer } from '../project-media.js';

const venuePath = import.meta.env.BASE_URL + 'venue_arc/';
const start = new THREE.Vector3(0.28, 7.808, 22.931);
const pitch = THREE.MathUtils.degToRad(-10.84);
const aim = new THREE.Vector3(0.28, start.y + (start.z - 0.968) * Math.tan(pitch), 0.968);
const startFov = 39.76;
const minHalfWidth = Math.tan(THREE.MathUtils.degToRad(startFov / 2)) * 1.29;

export async function startArc({ mount, display, settingsMount, getSelection, onCurrent, onLoad, onError, onFatal, onPieceState, onOpenProject, debug }) {
  installHaze();
  const glass = display === 'glass';
  const lattice = await loadLattice(venuePath, !glass);
  const compact = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const maxDpr = Math.min(devicePixelRatio || 1, compact ? 1.4 : 2);
  const minDpr = Math.min(maxDpr, Math.max(0.65, maxDpr * 0.6));
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float')) {
    renderer.dispose();
    throw new Error('This browser cannot render the room lighting.');
  }
  renderer.setPixelRatio(maxDpr);
  renderer.setSize(Math.max(1, mount.clientWidth), Math.max(1, mount.clientHeight), false);
  renderer.toneMapping = glass ? THREE.NoToneMapping : THREE.NeutralToneMapping;
  renderer.toneMappingExposure = glass ? 1 : 0.8;
  renderer.info.autoReset = false;
  let venue;
  try {
    venue = await loadVenue(venuePath + 'venue.glb', renderer, { roomWidth: lattice.roomWidth });
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  mount.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x060a10, 0.05);
  const camera = new THREE.PerspectiveCamera(startFov, 1, 0.05, 300);
  const rig = new THREE.PerspectiveCamera(startFov, 1, 0.05, 300);
  const parallax = new ParallaxInput({ useGyroscope: false });
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: compact ? 0 : 2,
  }));
  const autoExposure = glass ? null : new AutoExposure({ base: 0.8, strength: 1.6, maxUp: 0.9 });
  composer.addPass(new RenderPass(scene, camera));
  if (autoExposure) {
    composer.addPass(autoExposure);
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.26, 0.18, 1.6));
  }
  composer.addPass(new OutputPass());

  const fog = venue.reflector.material.uniforms;
  const lighting = glass ? new ProjectLighting() : null;
  const gallery = glass ? new GlassGallery(lattice, fog.tRough.value, lighting) : null;
  const controls = settingsMount ? (await import('./RoomSettings.js')).createRoomSettings(settingsMount, fog, gallery) : null;
  const frame = glass ? null : new VoxelFrame(lattice);
  const ledCorners = glass ? null : new LedProjectCorners(lattice, scene);
  let lights;
  if (gallery) {
    scene.add(gallery.scene);
  } else {
    const beads = new BeadRenderer(lattice, frame);
    beads.gain = 6.2;
    const strands = buildStrands(lattice);
    hazeMaterial(strands.material);
    scene.add(beads, strands);
    lights = new ContentLights(scene, frame, { gain: 730, beadGain: () => beads.gain });
  }
  const roomFill = new THREE.DirectionalLight(0xaab9db, glass ? 1.7 : 0.8);
  roomFill.position.set(9, 18, 13);
  const roomBounce = new THREE.HemisphereLight(0x8fb4ff, 0x0a0c10, glass ? 0.48 : 0.22);
  scene.add(venue.root, roomFill, roomBounce);
  const monitorWidth = compact ? 768 : 1280;
  const monitor = new MonitorView(frame, { width: monitorWidth, height: Math.round(monitorWidth * lattice.nz / lattice.nx) });
  if (venue.laptopScreen) venue.laptopScreen.material = hazeMaterial(monitor.screenMaterial(1.4));
  const { list, selected, motion } = getSelection();
  const carousel = new Carousel(lattice, list, (entry, signal) => createProjectLayer(entry, signal, display), {
    frame,
    createSlotFrame: gallery ? () => gallery.createSlot() : undefined,
    onCurrent, onLoad, onError, spring: 9, preload: compact ? 1 : 2, keep: compact ? 2 : 3, motion,
  });
  monitor.strip = () => carousel.stripParts();
  new ScrollGestures(renderer.domElement, carousel);
  bindArcPointer(renderer.domElement, camera, lattice, carousel, onOpenProject,
    gallery ? (ray, slot) => slot?.frame.coordinates(ray) : null);

  const drawingSize = new THREE.Vector2();
  function resize() {
    const width = Math.max(1, mount.clientWidth), height = Math.max(1, mount.clientHeight);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
    renderer.getDrawingBufferSize(drawingSize);
    venue.reflector.getRenderTarget().setSize(Math.max(1, Math.round(drawingSize.x / 3)), Math.max(1, Math.round(drawingSize.y / 3)));
    const aspect = width / height;
    const nearGlass = glass && width < 640;
    const halfWidthLimit = nearGlass ? minHalfWidth * 0.84 : minHalfWidth;
    const requiredFov = THREE.MathUtils.radToDeg(2 * Math.atan(halfWidthLimit / aspect));
    rig.position.copy(start);
    rig.fov = THREE.MathUtils.clamp(requiredFov, nearGlass ? 31 : startFov, 66);
    rig.aspect = camera.aspect = aspect;
    if (requiredFov > 66) {
      const halfWidth = Math.tan(THREE.MathUtils.degToRad(33)) * aspect;
      rig.position.copy(aim).lerp(start, halfWidthLimit / halfWidth);
    }
    rig.lookAt(aim);
    camera.fov = rig.fov;
    camera.updateProjectionMatrix();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(mount);
  resize();

  const smooth = new THREE.Vector2(), stride = new THREE.Vector3(), up = new THREE.Vector3();
  function updateCamera(dt) {
    const input = parallax.update(dt);
    const amount = carousel.motion && !compact ? 1 : 0;
    const k = 1 - Math.exp(-dt * 7);
    smooth.x += (input.x * amount - smooth.x) * k;
    smooth.y += (input.y * amount - smooth.y) * k;
    stride.set(1, 0, 0).applyQuaternion(rig.quaternion);
    up.set(0, 1, 0).applyQuaternion(rig.quaternion);
    camera.position.copy(rig.position).addScaledVector(stride, smooth.x * 2.32).addScaledVector(up, smooth.y * 1.16);
    camera.lookAt(aim);
  }

  let lastTime = 0;
  let raf = 0;
  let dead = false;
  let average = 16.7;
  let slowFor = 0;
  let fastFor = 0;
  let lastDebug = 0;
  let ledDraws = 0;
  let monitorDraws = 0;

  function stop(reason) {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', visibilityChanged);
    carousel.dispose();
    frame?.dispose();
    gallery?.dispose();
    controls?.destroy();
    lighting?.dispose();
    ledCorners?.dispose();
    monitor.target.dispose();
    composer.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    if (reason) onFatal(reason);
  }

  function visibilityChanged() {
    carousel.setMotion(carousel.motion, document.hidden);
    cancelAnimationFrame(raf);
    lastTime = 0;
    if (!dead && !document.hidden) raf = requestAnimationFrame(loop);
  }

  function tuneResolution(dt) {
    if (dt >= 0.16) return;
    average += (dt * 1000 - average) * 0.08;
    slowFor = average > 22 ? slowFor + dt : 0;
    fastFor = average < 14 ? fastFor + dt : 0;
    const dpr = renderer.getPixelRatio();
    const next = slowFor > 1.4 ? Math.max(minDpr, dpr - 0.25)
      : fastFor > 8 ? Math.min(maxDpr, dpr + 0.25) : dpr;
    if (next !== dpr) {
      slowFor = fastFor = 0;
      renderer.setPixelRatio(next);
      resize();
    }
  }

  function loop(ts) {
    const elapsed = lastTime ? (ts - lastTime) / 1000 : 1 / 60;
    const dt = Math.min(elapsed, 0.05);
    lastTime = ts;
    try {
      updateCamera(dt);
      renderer.info.reset();
      const changed = carousel.update(renderer, dt);
      const positions = carousel.visiblePositions();
      if (gallery) {
        gallery.present(positions, camera);
        lighting.update(carousel.list, carousel.pos, dt);
        roomFill.color.setHex(0xaab9db).lerp(lighting.color, lighting.tint);
        roomBounce.color.setHex(0x8fb4ff).lerp(lighting.color, Math.min(1, lighting.tint * 1.25));
      } else ledCorners.update(positions);
      if (frame?.render(renderer, dt)) ledDraws++;
      if (monitor.update(renderer, gallery ? changed : frame.updated)) monitorDraws++;
      lights?.update(renderer);
      if (venue.blinkTime && carousel.motion) venue.blinkTime.value += dt;
      fog.uFogDensity.value = scene.fog.density;
      autoExposure?.update(renderer, dt);
      composer.render(dt);
      if (!mount.dataset.rendered) mount.dataset.rendered = 'true';
      tuneResolution(elapsed);
      if (ts - lastDebug > 160) {
        lastDebug = ts;
        const layer = carousel.currentSlot?.layer;
        const piece = layer?.state?.();
        if (piece) onPieceState(piece);
        debug?.({
          display, project: carousel.current.id, kind: layer?.kind || 'loading', piece, ledDraws, monitorDraws,
          monitorPresent: Boolean(venue.laptopScreen), position: carousel.pos, frameMs: average,
          roomColor: lighting ? '#' + lighting.color.getHexString() : undefined,
          slots: [...carousel.visible].filter(Boolean).map(slot => ({ id: slot.entry.id, kind: slot.layer?.kind })),
        });
      }
    } catch (error) {
      stop(error);
      return;
    }
    raf = requestAnimationFrame(loop);
  }

  renderer.domElement.addEventListener('webglcontextlost', () => stop(new Error('The LED display lost its graphics connection.')), { once: true });
  document.addEventListener('visibilitychange', visibilityChanged);
  carousel.setList(list, selected);
  visibilityChanged();
  return {
    choose: entry => carousel.goTo(entry),
    step: direction => carousel.step(direction),
    filter: (entries, entry) => carousel.setList(entries, entry),
    setMotion: enabled => carousel.setMotion(enabled),
    control: (action, value) => carousel.currentSlot?.layer?.control?.(action, value),
    getState: () => carousel.currentSlot?.layer?.state?.(),
    stop,
  };
}
