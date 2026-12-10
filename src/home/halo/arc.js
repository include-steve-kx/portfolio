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
import { HAZE, hazeMaterial, installHaze } from './Haze.js';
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
  const renderer = new THREE.WebGLRenderer({
    antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: Boolean(settingsMount),
  });
  if (!renderer.extensions.has('EXT_color_buffer_float')) {
    renderer.dispose();
    throw new Error('This browser cannot render the room lighting.');
  }
  renderer.setPixelRatio(maxDpr);
  renderer.setSize(Math.max(1, mount.clientWidth), Math.max(1, mount.clientHeight), false);
  renderer.toneMapping = glass ? THREE.LinearToneMapping : THREE.NeutralToneMapping;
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
  const parallax = new ParallaxInput();
  const settingsModule = settingsMount ? await import('./RoomSettings.js') : null;
  const view = { preset: 'Start', mode: 'parallax', parallax: 2.32, fitPortrait: true };
  const quality = { resolution: 'auto', msaa: 'auto' };
  const cameraTarget = aim.clone();
  const cameraPresets = { Start: null, ...venue.cameras };
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: compact ? 0 : 2,
    depthTexture: glass ? new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) : null,
  }));
  const lightingPasses = !glass || settingsMount;
  const autoExposure = lightingPasses ? new AutoExposure({ base: glass ? 1 : 0.8, auto: !glass, strength: 1.6, maxUp: 0.9 }) : null;
  const bloom = lightingPasses ? new UnrealBloomPass(new THREE.Vector2(1, 1), glass ? 0 : 0.26, 0.18, 1.6) : null;
  composer.addPass(new RenderPass(scene, camera));
  if (autoExposure) {
    composer.addPass(autoExposure);
    bloom.enabled = !glass;
    composer.addPass(bloom);
  }
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const fog = venue.reflector.material.uniforms;
  const lighting = glass ? new ProjectLighting(scene) : null;
  const gallery = glass ? new GlassGallery(lattice, fog.tRough.value, lighting, camera) : null;
  const frame = glass ? null : new VoxelFrame(lattice);
  const ledCorners = glass ? null : new LedProjectCorners(lattice, scene);
  let lights, beads, strands;
  if (gallery) {
    scene.add(gallery.scene);
    composer.insertPass(gallery.transmission, 1);
    lighting.gain = 1;
    lighting.hazeGlow = 0;
    HAZE.uHazeSoft.value = lattice.box.size.y * 0.35;
    for (let i = 0; i < 4; i++) {
      lattice.arc.point((i + 0.5) * lattice.nx / 4, lattice.ny * 0.48, lattice.nz * 0.5, HAZE.uHazePos.value[i]);
    }
  } else {
    beads = new BeadRenderer(lattice, frame);
    beads.gain = 6.2;
    strands = buildStrands(lattice);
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
  const localFiles = new Map();
  const carousel = new Carousel(lattice, list, (entry, signal) => {
    const file = localFiles.get(entry);
    return file ? settingsModule.createFileLayer(file, signal) : createProjectLayer(entry, signal, display);
  }, {
    frame,
    createSlotFrame: gallery ? () => gallery.createSlot() : undefined,
    onCurrent, onLoad, onError, spring: 9, preload: compact ? 1 : 2, keep: compact ? 2 : 3, motion,
  });
  monitor.strip = () => gallery ? gallery.stripParts(lattice) : carousel.stripParts();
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
    rig.aspect = camera.aspect = aspect;
    const preset = cameraPresets[view.preset];
    if (preset) {
      preset.getWorldPosition(rig.position);
      preset.getWorldDirection(cameraTarget).multiplyScalar(view.preset === 'Cam_Low' ? 5 : 14).add(rig.position);
      rig.fov = preset.fov;
    } else {
      cameraTarget.copy(aim);
      rig.position.copy(start);
      rig.fov = view.fitPortrait ? THREE.MathUtils.clamp(requiredFov, nearGlass ? 31 : startFov, 66) : startFov;
      if (view.fitPortrait && requiredFov > 66) {
        const halfWidth = Math.tan(THREE.MathUtils.degToRad(33)) * aspect;
        rig.position.copy(aim).lerp(start, halfWidthLimit / halfWidth);
      }
      if (glass) rig.position.x = cameraTarget.x = 0;
    }
    rig.lookAt(cameraTarget);
    camera.fov = rig.fov;
    camera.updateProjectionMatrix();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(mount);
  resize();

  const smooth = new THREE.Vector2(), stride = new THREE.Vector3(), up = new THREE.Vector3();
  function updateCamera(dt) {
    const input = parallax.update(dt);
    const amount = view.mode === 'parallax' && carousel.motion ? (compact ? 0.45 : 1) * view.parallax : 0;
    const k = 1 - Math.exp(-dt * 7);
    smooth.x += (input.x * amount - smooth.x) * k;
    smooth.y += (input.y * amount - smooth.y) * k;
    stride.set(1, 0, 0).applyQuaternion(rig.quaternion);
    up.set(0, 1, 0).applyQuaternion(rig.quaternion);
    camera.position.copy(rig.position).addScaledVector(stride, smooth.x).addScaledVector(up, smooth.y * 0.5);
    camera.lookAt(cameraTarget);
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
  const controls = settingsModule?.createRoomSettings(settingsMount, {
    display, floor: fog, gallery, scene, frame, lattice, renderer, carousel, beads, strands, lighting, lights, localFiles,
    view, cameraPresets, parallax, rig, cameraTarget, quality, autoExposure, bloom,
    resize,
    resolution() {
      slowFor = fastFor = 0;
      const scale = { auto: 1, full: 1, '75%': 0.75, '50%': 0.5 }[quality.resolution];
      renderer.setPixelRatio(maxDpr * scale);
      resize();
    },
    antialiasing() {
      const samples = { auto: compact ? 0 : 2, '4x': 4, '2x': 2, off: 0 }[quality.msaa];
      for (const target of [composer.renderTarget1, composer.renderTarget2]) {
        if (target.samples !== samples) { target.samples = samples; target.dispose(); }
      }
    },
  });

  function stop(reason) {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', visibilityChanged);
    carousel.dispose();
    controls?.dispose();
    frame?.dispose();
    gallery?.dispose();
    parallax.dispose();
    lighting?.dispose();
    ledCorners?.dispose();
    monitor.target.dispose();
    autoExposure?.dispose();
    bloom?.dispose();
    outputPass.dispose();
    composer.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    if (window.app?.renderer === renderer) delete window.app;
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
    if (quality.resolution !== 'auto') return;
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
      if (gallery) {
        gallery.present(carousel, camera, dt);
        lighting.update(carousel.list, carousel.pos, dt);
        lighting.placeFixtures(gallery.presented);
        roomFill.color.setHex(0xaab9db).lerp(lighting.color, lighting.tint);
        roomBounce.color.setHex(0x8fb4ff).lerp(lighting.color, Math.min(1, lighting.tint * 1.25));
        roomFill.intensity = 1.7 * lighting.gain;
        roomBounce.intensity = 0.48 * lighting.gain;
        const glow = 0.05 * lighting.hazeGlow;
        for (const column of HAZE.uHazeCol.value) column.set(lighting.color.r * glow, lighting.color.g * glow, lighting.color.b * glow);
      } else ledCorners.update(carousel.visiblePositions());
      controls?.background.update(carousel.motion ? dt : 0);
      if (frame?.render(renderer, dt)) ledDraws++;
      if (monitor.update(renderer, gallery ? changed || gallery.layout.changed : frame.updated)) monitorDraws++;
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
        controls?.sync();
        debug?.({
          display, project: carousel.current.id, kind: layer?.kind || 'loading', piece, ledDraws, monitorDraws,
          monitorPresent: Boolean(venue.laptopScreen), position: carousel.pos, frameMs: average,
          roomColor: lighting ? '#' + lighting.color.getHexString() : undefined,
          projectLights: lighting?.fixtures.map(({ slot, light }) => ({
            project: slot?.entry.id, intensity: Math.round(light.intensity * 10) / 10, color: '#' + light.color.getHexString(),
          })),
          fps: Math.round(1000 / average), drawCalls: renderer.info.render.calls, beads: beads?.visible ? lattice.count : 0,
          blackKey: layer?.blackKey?.value.x, camera: view.preset, pixelRatio: renderer.getPixelRatio(),
          exhibitHeight: layer?.modelSize ? layer.modelSize.y * layer.pivot.scale.y : carousel.currentSlot?.frame.screen?.scale.y,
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
  if (settingsMount) window.app = { THREE, renderer, scene, camera, rig, carousel, frame, beads, venue, lights, monitor, lattice, gallery, controls };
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
