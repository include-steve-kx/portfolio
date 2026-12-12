import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { assetUrl } from '../../site/paths.js';
import { AutoExposure } from './AutoExposure.js';
import { createCameraViews } from './CameraViews.js';
import { Carousel } from './Carousel.js';
import { ScrollGestures } from './Gestures.js';
import { Gallery } from './Gallery.js';
import { HAZE, hazeMaterial, installHaze } from './Haze.js';
import { MonitorView } from './Monitor.js';
import { ParallaxInput } from './Parallax.js';
import { ProjectLighting } from './ProjectLighting.js';
import { createProjectMappings } from './ProjectMapping.js';
import { createRoomLighting } from './RoomLighting.js';
import { loadVenue } from './Venue.js';
import { bindGalleryPointer } from './pointer.js';
import { createProjectExhibit, createProjectPoster, loadProjectPosters } from '../project-media.js';

const venueUrl = assetUrl('gallery/venue.glb');
const resolutionScale = { auto: 1, full: 1, '75%': 0.75, '50%': 0.5 };

export async function startGallery({ mount, settingsMount, getSelection, initialCamera, onCameraChange, onCurrent, onLoad, onError, onFatal, onOpenProject,
  onGyroscopeState, onPlaybackBlocked, debug }) {
  installHaze();
  const compact = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const maxDpr = Math.min(devicePixelRatio || 1, compact ? 1.4 : 2);
  const minDpr = Math.min(maxDpr, Math.max(0.65, maxDpr * 0.6));
  const quality = { resolution: '75%', msaa: 'auto' };
  const renderer = new THREE.WebGLRenderer({
    antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: Boolean(settingsMount),
  });
  if (!renderer.extensions.has('EXT_color_buffer_float')) {
    renderer.dispose();
    throw new Error('This browser cannot render the room lighting.');
  }
  renderer.setPixelRatio(maxDpr * resolutionScale[quality.resolution]);
  renderer.setSize(Math.max(1, mount.clientWidth), Math.max(1, mount.clientHeight), false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const roomLighting = createRoomLighting();
  const { uRoomReveal, uRoomGlow, uRoomPointLevels } = roomLighting.uniforms;
  const venueReady = loadVenue(venueUrl, renderer, roomLighting);
  const postersReady = loadProjectPosters().catch(error => {
    console.warn('The gallery poster sheet could not load.', error);
    return null;
  });
  let venue, posters, settingsModule;
  try {
    [venue, posters, settingsModule] = await Promise.all([
      venueReady, postersReady, settingsMount ? import('./GallerySettings.js') : null,
    ]);
    if (posters) renderer.initTexture(posters);
  } catch (error) {
    void venueReady.then(loaded => loaded.dispose(), () => {});
    void postersReady.then(loaded => loaded?.dispose());
    renderer.dispose();
    throw error;
  }
  mount.append(renderer.domElement);
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Interactive project gallery');
  renderer.domElement.setAttribute('aria-describedby', 'gallery-keys');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x060a10, 0.03);
  let flyCamera;
  const cameraViews = createCameraViews(venue.cameras, initialCamera, selected => {
    if (flyCamera) flyCamera.enabled = false;
    onCameraChange?.(selected);
  });
  const { rig, target: cameraTarget, view, options: cameraOptions } = cameraViews;
  flyCamera = settingsModule?.createFlyCamera(renderer.domElement, cameraViews);
  const camera = new THREE.PerspectiveCamera(rig.fov, 1, 0.05, 300);
  const parallax = new ParallaxInput({ onGyroscopeState });
  const canTilt = parallax.supported && (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches);
  // Only the scene uses multisampling and depth. The pane composite and bloom use resolved color.
  const postBuffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const composer = new EffectComposer(renderer, postBuffer);
  const sceneBuffer = composer.renderTarget2;
  sceneBuffer.depthBuffer = true;
  sceneBuffer.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  sceneBuffer.samples = compact ? 0 : 2;
  const autoExposure = new AutoExposure({ base: 1, auto: true, strength: 6, maxUp: 0.9 });
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.3, 0.3);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(autoExposure);
  composer.addPass(bloom);
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const reflector = venue.reflector;
  const floor = reflector.material.uniforms;
  const drawReflection = reflector.onBeforeRender.bind(reflector);
  let frameTime = 0;
  let lastReflection = -Infinity;
  const reflectionDue = () => reflector.forceUpdate || frameTime - lastReflection >= 32;
  reflector.onBeforeRender = (...args) => {
    if (!reflectionDue()) return;
    lastReflection = frameTime;
    drawReflection(...args);
  };

  const lighting = new ProjectLighting(scene);
  const gallery = new Gallery(floor.tRough.value, lighting, camera, uRoomGlow);
  scene.add(gallery.scene);
  composer.insertPass(gallery.transmission, 1);

  HAZE.uHazeSoft.value = gallery.size.y / 1.08 * 0.35;
  for (let i = 0; i < HAZE.uHazePos.value.length; i++) {
    const angle = ((i + 0.5) / HAZE.uHazePos.value.length - 0.5) * gallery.screenSpan;
    HAZE.uHazePos.value[i].set(
      gallery.radius * Math.sin(angle), gallery.centreY - 0.175, gallery.centreZ - gallery.radius * Math.cos(angle),
    );
  }
  const roomFill = new THREE.DirectionalLight(0xaab9db, 1.7);
  // Keep the light angle and back up its shadow camera to include the overhead rig.
  roomFill.position.set(18, 36, 26);
  roomFill.castShadow = true;
  const roomShadow = roomFill.shadow;
  roomShadow.mapSize.setScalar(compact ? 1024 : 2048);
  Object.assign(roomShadow.camera, { left: -30, right: 30, bottom: -22, top: 22, near: 18, far: 69 });
  roomShadow.camera.updateProjectionMatrix();
  roomShadow.bias = -0.00015;
  roomShadow.normalBias = 0.012;
  roomShadow.radius = 1.6;
  roomShadow.intensity = 0.85;
  // Only the static venue casts shadows. Camera motion and light color reuse this depth map.
  roomShadow.autoUpdate = false;
  roomShadow.needsUpdate = true;
  const roomBounce = new THREE.HemisphereLight(0x8fb4ff, 0x0a0c10, 0.48);
  scene.add(venue.root, roomFill, roomBounce);
  const monitorWidth = compact ? 512 : 768;
  const monitor = new MonitorView(monitorWidth, Math.round(monitorWidth / 4.5918367347));
  const monitorStrip = () => gallery.stripParts();
  if (venue.laptopScreen) venue.laptopScreen.material = hazeMaterial(monitor.screenMaterial(1.4));
  const { list, selected, motion } = getSelection();
  const localFiles = new Map();
  const mappings = createProjectMappings();
  const carousel = new Carousel(list, (entry, signal, poster, onVideo) => {
    const file = localFiles.get(entry);
    return file ? settingsModule.createFileExhibit(file, signal, onVideo) : createProjectExhibit(entry, signal, poster, onVideo);
  }, {
    createSlotFrame: entry => gallery.createSlot(mappings.forExhibit(entry.id, localFiles.get(entry))),
    createPoster: entry => localFiles.has(entry) ? null : createProjectPoster(entry, posters),
    onCurrent, onLoad, onError, onPlaybackBlocked, lookAhead: !navigator.connection?.saveData,
    keep: compact ? 2 : 3, motion,
  });
  if (canTilt && !parallax.requiresPermission) void parallax.enableGyroscope();
  const doc = mount.ownerDocument;
  const listeners = new AbortController();
  const listenerOptions = { signal: listeners.signal };
  const gestures = new ScrollGestures(renderer.domElement, carousel, { wheelTarget: doc });
  const pointer = bindGalleryPointer(renderer.domElement, camera, gallery, carousel, onOpenProject);
  renderer.domElement.addEventListener('pointerup', () => carousel.retryPlayback(), listenerOptions);

  const drawingSize = new THREE.Vector2();
  function resize() {
    const width = Math.max(1, mount.clientWidth), height = Math.max(1, mount.clientHeight);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
    renderer.getDrawingBufferSize(drawingSize);
    const reflection = reflector.getRenderTarget();
    const reflectionWidth = Math.max(1, Math.round(drawingSize.x / 3));
    const reflectionHeight = Math.max(1, Math.round(drawingSize.y / 3));
    if (reflection.width !== reflectionWidth || reflection.height !== reflectionHeight) {
      reflection.setSize(reflectionWidth, reflectionHeight);
      reflector.forceUpdate = true;
    }
    cameraViews.resize(width, height);
    camera.aspect = rig.aspect;
    camera.fov = rig.fov;
    camera.updateProjectionMatrix();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(mount);
  resize();

  const smooth = new THREE.Vector2(), stride = new THREE.Vector3(), up = new THREE.Vector3();
  function updateCamera(dt) {
    cameraViews.update(dt);
    flyCamera?.update(dt);
    if (camera.fov !== rig.fov) {
      camera.fov = rig.fov;
      camera.updateProjectionMatrix();
    }
    if (flyCamera?.enabled || view.mode === 'fixed') smooth.set(0, 0);
    else {
      const input = parallax.update({ mouse: carousel.motion || flyCamera?.previewingParallax });
      const amount = (compact ? 0.45 : 1) * view.parallax * view.parallaxScale;
      const k = 1 - Math.exp(-dt * 7);
      smooth.x += (input.x * amount - smooth.x) * k;
      smooth.y += (input.y * amount - smooth.y) * k;
    }
    stride.set(1, 0, 0).applyQuaternion(rig.quaternion);
    up.set(0, 1, 0).applyQuaternion(rig.quaternion);
    camera.position.copy(rig.position).addScaledVector(stride, smooth.x).addScaledVector(up, smooth.y * 0.5);
    camera.lookAt(cameraTarget);
    camera.updateMatrixWorld();
  }

  let lastTime = 0;
  let raf = 0;
  let dead = false;
  let average = 16.7;
  let slowFor = 0;
  let fastFor = 0;
  let lastDebug = 0;
  let monitorDraws = 0;
  const controls = settingsModule?.createGallerySettings(settingsMount, {
    floor, gallery, scene, renderer, carousel, lighting, localFiles, mappings,
    view, cameraOptions, flyCamera, parallax, rig, cameraTarget, quality, autoExposure, bloom,
    resize,
    resolution() {
      slowFor = fastFor = 0;
      renderer.setPixelRatio(maxDpr * resolutionScale[quality.resolution]);
      resize();
    },
    antialiasing() {
      const samples = { auto: compact ? 0 : 2, '4x': 4, '2x': 2, off: 0 }[quality.msaa];
      if (sceneBuffer.samples !== samples) {
        sceneBuffer.samples = samples;
        sceneBuffer.dispose();
      }
    },
  });

  function stop(reason) {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    listeners.abort();
    gestures.dispose();
    carousel.dispose();
    posters?.dispose();
    controls?.dispose();
    flyCamera?.dispose();
    gallery.dispose();
    pointer.dispose();
    parallax.dispose();
    lighting.dispose();
    roomShadow.dispose();
    monitor.target.dispose();
    venue.dispose();
    autoExposure.dispose();
    bloom.dispose();
    outputPass.dispose();
    composer.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    if (window.app?.renderer === renderer) delete window.app;
    if (reason) onFatal(reason);
  }

  function visibilityChanged() {
    carousel.setMotion(carousel.motion, doc.hidden);
    parallax.resetGyroscope();
    cancelAnimationFrame(raf);
    lastTime = 0;
    if (!dead && !doc.hidden) raf = requestAnimationFrame(loop);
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
    const elapsed = lastTime ? Math.max(0, (ts - lastTime) / 1000) : 1 / 60;
    const dt = Math.min(elapsed, 0.05);
    lastTime = frameTime = ts;
    try {
      updateCamera(dt);
      renderer.info.reset();
      const changed = carousel.update(dt, elapsed);
      gallery.present(carousel, camera, dt);
      if (!flyCamera?.enabled) pointer.refresh();
      lighting.update(carousel.list, carousel.pos, dt);
      lighting.placeFixtures(gallery.presented);
      // The meter would otherwise brighten the exhibits and LEDs to compensate
      // for the intentionally darker room.
      autoExposure.hold = roomLighting.update(dt, carousel.motion);
      roomFill.color.setHex(0xaab9db).lerp(lighting.color, lighting.tint);
      roomBounce.color.setHex(0x8fb4ff).lerp(lighting.color, Math.min(1, lighting.tint * 1.25));
      roomFill.intensity = 1.7 * lighting.gain;
      roomBounce.intensity = 0.48 * lighting.gain;
      const glow = 0.05 * lighting.hazeGlow;
      for (const column of HAZE.uHazeCol.value) column.set(lighting.color.r * glow, lighting.color.g * glow, lighting.color.b * glow);
      controls?.background.update(carousel.motion ? dt : 0);
      if (venue.laptopScreen && monitor.update(
        renderer, changed || gallery.layout.changed, monitorStrip, ts, reflectionDue(),
      )) monitorDraws++;
      if (venue.blinkTime && carousel.motion) venue.blinkTime.value += dt;
      floor.uFogDensity.value = scene.fog.density;
      autoExposure.update(renderer, dt);
      composer.readBuffer = sceneBuffer;
      composer.writeBuffer = postBuffer;
      composer.render(dt);
      if (!mount.dataset.rendered) mount.dataset.rendered = 'true';
      tuneResolution(elapsed);
      if (debug && ts - lastDebug > 160) {
        lastDebug = ts;
        const layer = carousel.currentSlot?.layer;
        controls?.sync();
        debug({
          project: carousel.current.id, kind: layer?.kind || 'loading', piece: layer?.state?.(), monitorDraws,
          monitorPresent: Boolean(venue.laptopScreen), position: carousel.pos, frameMs: average,
          roomColor: '#' + lighting.color.getHexString(),
          roomLightLevel: uRoomGlow.value,
          projectLights: lighting.fixtures.map(({ slot, light }, index) => ({
            project: slot?.entry.id,
            intensity: Math.round(light.intensity * uRoomReveal.value * uRoomPointLevels.value[index] * 10) / 10,
            color: '#' + light.color.getHexString(),
          })),
          fps: Math.round(1000 / average), drawCalls: renderer.info.render.calls,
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

  renderer.domElement.addEventListener('webglcontextlost', () => stop(new Error('The gallery lost its graphics connection.')),
    { ...listenerOptions, once: true });
  doc.addEventListener('visibilitychange', visibilityChanged, listenerOptions);
  doc.defaultView.addEventListener('pageshow', event => {
    if (!event.persisted || dead) return;
    roomLighting.rewind();
    if (doc.hidden) return;
    cancelAnimationFrame(raf);
    reflector.forceUpdate = true;
    lastTime = 0;
    loop(performance.now());
  }, listenerOptions);
  visibilityChanged();
  carousel.setList(list, selected);
  if (settingsMount) window.app = { THREE, renderer, scene, camera, rig, carousel, venue, lighting, roomLighting, monitor, gallery, controls, parallax };
  return {
    get cameraView() { return view.preset; },
    selectCamera: cameraViews.select,
    cycleCamera: cameraViews.cycle,
    revealRoom: roomLighting.reveal,
    setProjects(entries, selected) {
      gestures.cancel();
      carousel.setList(entries, selected);
    },
    step: direction => carousel.step(direction),
    setMotion: enabled => carousel.setMotion(enabled),
    needsTiltAction: () => canTilt && parallax.requiresPermission && ['Off', 'Denied'].includes(parallax.gyro.state),
    enableTilt: () => parallax.enableGyroscope(),
    retryPlayback: () => carousel.retryPlayback(),
  };
}
