import GUI from 'lil-gui';
import * as THREE from 'three';
import { fileKind, mediaTypes } from './LocalPreview.js';
import { GalleryBackground } from './GalleryBackground.js';
import { fitControl, mappingValues, mediaControls, modelControls, offsetControls } from './ProjectMapping.js';
import { glassControls, saveScanSettings, scanControls, scanDefaults } from './ScanSettings.js';

export { createFileExhibit } from './LocalPreview.js';
export { createFlyCamera } from './FlyCamera.js';

function uniformControls(folder, uniforms, controls, change) {
  for (const [key, label, min, max, step = 0.01] of controls) {
    const control = folder.add(uniforms[key], 'value', min, max, step).name(label);
    if (change) control.onChange(change);
  }
}

const surfaceControls = [
  ['uStains', 'Stains', 0, 3],
  ['uSmudges', 'Smudges', 0, 3],
  ['uSmudgeSoftness', 'Smudge softness', 0, 4],
  ['uGrain', 'Fine texture', 0, 4],
  ['uTextureScale', 'Texture scale', 0.08, 5],
];

function surfaceFolders(gui, floor, gallery) {
  const panes = gui.addFolder('Panes');
  uniformControls(panes, gallery.surface, [
    ...surfaceControls,
    ['uFrontOpacity', 'Front tint opacity', 0, 0.6, 0.001],
    ['uRearOpacity', 'Rear tint opacity', 0, 0.6, 0.001],
    ['uReflection', 'Glancing reflection', 0, 3],
    ['uRoughnessBias', 'Roughness', 0, 1],
    ['uPebbleScale', 'Pebble density', 0.2, 5],
    ['uTextureDepth', 'Texture relief', 0, 1.2],
    ['uRefraction', 'Refraction', 0, 18, 0.1],
    ['uTransmissionBlur', 'Transmission blur', 0, 6],
    ['uWireStrength', 'Wire mesh', 0, 1],
    ['uWirePitch', 'Wire spacing', 0.035, 0.6, 0.005],
    ['uPanelGap', 'Panel gap (m)', 0, 0.18, 0.002],
    ['uSeams', 'Joint highlight', 0, 3],
    ['uRailStrength', 'Light strip brightness', 0, 4],
    ['uRailWidth', 'Light strip width', 0.04, 4],
  ]);
  const tint = gallery.surface.uTint.value;
  panes.addColor({ tint: '#' + tint.getHexString() }, 'tint').name('Pane tint').onChange(value => tint.set(value));
  panes.close();

  const floorFolder = gui.addFolder('Floor');
  uniformControls(floorFolder, floor, [
    ...surfaceControls,
    ['uStrength', 'Reflection strength', 0, 6],
    ['uBlur', 'Reflection blur', 0, 4],
    ['uRoughnessBias', 'Roughness bias', -0.2, 0.5],
  ]);
  floorFolder.close();
}

function addControls(folder, object, controls, change) {
  for (const [key, label, ...range] of controls) {
    const control = folder.add(object, key, ...range).name(label);
    if (change) control.onChange(change);
  }
}

function startupScanControls(gui, scan, copy, report) {
  const folder = gui.addFolder('Startup scan');
  const { settings } = scan;
  const save = () => {
    report.textContent = saveScanSettings(settings) ? '' : 'Scan settings will be kept for this visit.';
  };
  const preview = {
    get percent() { return Math.round(scan.progress * 1000) / 10; },
    set percent(value) { scan.seek(value / 100); },
    toggle() {
      if (scan.progress === 1) scan.replay();
      else scan.playing = !scan.playing;
    },
    reset() {
      Object.assign(settings, scanDefaults);
      scan.applySettings();
      for (const control of folder.controllersRecursive()) control.updateDisplay();
      save();
      scan.replay();
    },
    copy: () => copy(settings, 'Scan settings copied.'),
  };
  folder.add(settings, 'enabled').name('Play on startup');
  folder.add(preview, 'toggle').name('Play / pause scan');
  folder.add(preview, 'percent', 0, 100, 0.1).name('Progress (%)').listen();
  const help = document.createElement('p');
  help.className = 'settings-status';
  help.textContent = 'Drag Progress to hold a frame. Replay scan starts over.';
  folder.$children.append(help);
  const glass = folder.addFolder('Glass blob');
  glass.add(settings, 'glassEnabled').name('Enable glass');
  addControls(glass, settings, glassControls);
  glass.close();
  folder.addColor(settings, 'color').name('Scan color');
  addControls(folder, settings, scanControls);
  folder.add(preview, 'reset').name('Reset scan defaults');
  folder.add(preview, 'copy').name('Copy scan JSON');
  folder.onChange(({ object, property }) => {
    if (object !== settings) return;
    if (property === 'enabled') {
      if (settings.enabled) scan.replay();
      else scan.finish();
      return;
    }
    scan.applySettings();
    // Show edits immediately, even if startup finished before opening the panel.
    if (scan.progress === 1 && property !== 'duration') scan.seek(.44);
  });
  folder.onFinishChange(({ object }) => { if (object === settings) save(); });
  folder.close();
}

function projectLightControls(gui, lighting) {
  const folder = gui.addFolder('Project lights');
  const range = document.createElement('fieldset');
  range.className = 'project-light-range';
  range.innerHTML = `
    <legend>Light intensity (cd)</legend>
    <div class="project-light-labels">
      <label for="side-light">Side light <span aria-hidden="true"></span></label>
      <label for="center-light">Center light <span aria-hidden="true"></span></label>
    </div>
    <div class="project-light-track">
      <input id="side-light" type="range" min="0" max="140" step="1">
      <input id="center-light" type="range" min="0" max="140" step="1">
    </div>`;
  const [side, center] = range.querySelectorAll('input');
  const [sideValue, centerValue] = range.querySelectorAll('label span');
  const track = range.querySelector('.project-light-track');
  const { intensity } = lighting;
  const refresh = () => {
    side.value = sideValue.textContent = intensity.side;
    center.value = centerValue.textContent = intensity.center;
    side.setAttribute('aria-valuetext', `${intensity.side} cd`);
    center.setAttribute('aria-valuetext', `${intensity.center} cd`);
    track.style.setProperty('--low', `${100 * intensity.side / Number(side.max)}%`);
    track.style.setProperty('--high', `${100 * intensity.center / Number(center.max)}%`);
  };
  side.addEventListener('input', () => { intensity.side = Math.min(+side.value, intensity.center); refresh(); });
  center.addEventListener('input', () => { intensity.center = Math.max(+center.value, intensity.side); refresh(); });
  track.addEventListener('pointerdown', event => {
    if (event.target !== track || event.button !== 0) return;
    const bounds = track.getBoundingClientRect();
    const at = Math.round(THREE.MathUtils.clamp((event.clientX - bounds.left) / bounds.width, 0, 1) * +side.max);
    const handle = at <= (intensity.side + intensity.center) * 0.5 ? side : center;
    handle.focus({ preventScroll: true });
    handle.value = at;
    handle.dispatchEvent(new Event('input'));
  });
  refresh();
  folder.$children.append(range);
  folder.close();
}

function modelMapping(folder, { layer, frame }) {
  const o = layer.opts;
  const redraw = () => { layer.dirty = true; };
  addControls(folder, o, [fitControl], () => frame.refitModel());
  addControls(folder, o, modelControls, redraw);
  addControls(folder, o.offset, offsetControls, redraw);
  folder.add(layer, 'faceScreen').name('Face the screen').onChange(redraw);
}

function mediaMapping(folder, { layer, frame }, carousel) {
  addControls(folder, frame.mediaView, mediaControls, () => frame.applyMediaView());
  if (layer.video || layer.loadRecording) {
    folder.add({ toggle() {
      layer.playVideo = layer.video ? layer.video.paused : !(layer.playVideo ?? carousel.motion);
      carousel.setMotion(carousel.motion);
    } }, 'toggle').name('Play / pause video');
  }
}

function rendererFolders(gui, galleryState, copy) {
  const { lighting, view, cameraOptions, flyCamera, parallax, resize, rig, cameraTarget, quality,
    resolution, antialiasing, renderer, autoExposure, bloom, scene } = galleryState;
  const camera = gui.addFolder('Camera');
  camera.add(view, 'preset', cameraOptions).name('View').listen();
  const flyControl = camera.add(flyCamera, 'enabled').name('Fly controls').listen();
  const flyHelp = document.createElement('p');
  flyHelp.className = 'camera-fly-help';
  flyHelp.id = 'fly-camera-keys';
  flyHelp.textContent = 'Drag to look · W/A/S/D to move · Q/E down/up · Esc locks the pose';
  flyControl.domElement.after(flyHelp);
  flyControl.domElement.querySelector('input')?.setAttribute('aria-describedby', flyHelp.id);
  const actions = {
    lock: () => flyCamera.lock('fixed'),
    preview: () => flyCamera.lock('parallax'),
    reset: () => flyCamera.reset(),
  };
  camera.add(actions, 'lock').name('Lock pose');
  camera.add(actions, 'preview').name('Preview parallax');
  camera.add(actions, 'reset').name('Reset view');
  camera.add(view, 'mode', ['parallax', 'fixed']).name('Mode').listen();
  camera.add(view, 'parallax', 0, 6, 0.05).name('Parallax amount');
  camera.add(view, 'fitPortrait').name('Fit Start view to screen').onChange(resize);
  camera.add(parallax.gyro, 'state').name('Gyroscope').disable().listen();
  camera.add({ enable: () => parallax.enableGyroscope() }, 'enable').name('Enable gyroscope');
  camera.add({ copyCamera() {
    const angle = new THREE.Euler().setFromQuaternion(rig.quaternion, 'YXZ');
    copy({ position: rig.position.toArray(), target: cameraTarget.toArray(), fov: rig.fov,
      pitchDeg: THREE.MathUtils.radToDeg(angle.x), yawDeg: THREE.MathUtils.radToDeg(angle.y) }, 'Camera copied.');
  } }, 'copyCamera').name('Copy camera JSON');
  camera.close();

  const render = gui.addFolder('Venue & render');
  render.add(quality, 'resolution', ['auto', 'full', '75%', '50%']).name('Resolution').onChange(resolution);
  render.add(quality, 'msaa', ['auto', '4x', '2x', 'off']).name('Antialiasing').onChange(antialiasing);
  const tone = { Linear: THREE.LinearToneMapping, Neutral: THREE.NeutralToneMapping, AgX: THREE.AgXToneMapping, ACES: THREE.ACESFilmicToneMapping };
  render.add({ tone: 'Neutral' }, 'tone', Object.keys(tone)).name('Tone mapping')
    .onChange(key => { renderer.toneMapping = tone[key]; });
  addControls(render, autoExposure, [
    ['base', 'Exposure', 0.05, 4, 0.01], ['auto', 'Auto exposure'], ['strength', 'Auto exposure strength', 0, 12, 0.01],
  ]);
  render.add(bloom, 'strength', 0, 3, 0.01).name('Bloom').onChange(value => { bloom.enabled = value > 0; });
  addControls(render, bloom, [['radius', 'Bloom radius', 0, 1.5, 0.01], ['threshold', 'Bloom threshold', 0, 4, 0.01]]);
  render.add(scene.fog, 'density', 0, 0.08, 0.001).name('Haze density');
  render.add(lighting, 'gain', 0, 3, 0.01).name('Environment light gain');
  render.add(lighting, 'hazeGlow', 0, 10, 0.01).name('Haze glow');
  render.add(lighting, 'tint', 0, 1, 0.01).name('Environment color mix');
  render.close();
}

function download(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}

export function createGallerySettings(mount, galleryState) {
  const { carousel, renderer, gallery, floor, scene, lighting, localFiles, mappings } = galleryState;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const background = new GalleryBackground(scene, gallery);
  const gui = new GUI({ container: mount, title: 'Gallery settings' });
  if (matchMedia('(max-width: 760px), (orientation: portrait)').matches) gui.close();
  const report = document.createElement('p');
  report.className = 'settings-status';
  report.setAttribute('role', 'status');
  mount.append(report);
  const copy = async (value, success) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(value, null, 2));
      report.textContent = success;
    } catch {
      report.textContent = 'Clipboard unavailable.';
    }
  };

  function filePicker(accept, onFile) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.hidden = true;
    input.addEventListener('change', () => {
      if (input.files[0]) onFile(input.files[0]);
      input.value = '';
    }, options);
    mount.append(input);
    return input;
  }

  function previewFile(file) {
    if (!fileKind(file)) {
      report.textContent = 'Choose an image, video, or self-contained GLB or glTF file.';
      return;
    }
    localFiles.set(carousel.current, file);
    carousel.reload(carousel.current);
  }
  const mediaInput = filePicker(mediaTypes, previewFile);
  addEventListener('dragover', event => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  }, options);
  addEventListener('drop', event => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    previewFile(event.dataTransfer.files[0]);
  }, options);

  startupScanControls(gui, galleryState.scan, copy, report);
  surfaceFolders(gui, floor, gallery);
  projectLightControls(gui, lighting);
  const screen = gui.addFolder('RGB screen');
  const refresh = () => gallery.refreshScreens();
  screen.add(gallery.screenPixels.uRgbEnabled, 'value').name('RGB pixels').onChange(refresh);
  uniformControls(screen, gallery.screenPixels, [
    ['uRgbDensity', 'Pixel density', 2, 40, 0.25],
    ['uRgbStrength', 'RGB strength', 0, 1.6],
    ['uRgbGain', 'Screen brightness', 0.25, 2],
  ], refresh);
  screen.close();
  const source = gui.addFolder('Content');
  const selection = { project: carousel.current.id, background: 'none' };
  const sourceOptions = () => Object.fromEntries(carousel.list.map(entry => [entry.title, entry.id]));
  const picker = source.add(selection, 'project', sourceOptions()).name('Source')
    .onChange(id => carousel.goTo(carousel.list.find(entry => entry.id === id)));
  source.add(selection, 'background', ['none', 'stars', 'ring']).name('Background layer').onChange(preset => background.set(preset));
  addControls(source, background, [['speed', 'Field speed', 0, 4, 0.01], ['intensity', 'Field intensity', 0, 4, 0.01]]);
  source.add({ open: () => mediaInput.click() }, 'open').name('Open a local file…');
  const restore = source.add({ restore() {
    if (localFiles.delete(carousel.current)) carousel.reload(carousel.current);
  } }, 'restore').name('Restore original exhibit').disable();
  source.close();
  const mapping = gui.addFolder('Mapping');
  const mappingProject = document.createElement('p');
  mappingProject.className = 'settings-status';
  mapping.$children.prepend(mappingProject);
  mapping.onFinishChange(() => {
    if (!mappings.flush()) report.textContent = 'Mapping will be kept for this visit.';
  });
  addEventListener('pagehide', mappings.flush, options);
  mapping.close();
  rendererFolders(gui, galleryState, copy);

  const exports = gui.addFolder('Export');
  exports.add({ screenshot: () => download(renderer.domElement.toDataURL('image/png'), 'portfolio-gallery.png') }, 'screenshot')
    .name('Screenshot PNG');
  exports.close();

  let previousSlot, previousLayer, previousError, previousList;
  return {
    background,
    sync() {
      if (carousel.list !== previousList) {
        previousList = carousel.list;
        picker.options(sourceOptions());
      }
      const slot = carousel.currentSlot;
      const layer = slot?.layer;
      if (slot === previousSlot && layer === previousLayer && slot?.error === previousError) return;
      previousSlot = slot;
      previousLayer = layer;
      previousError = slot?.error;
      selection.project = carousel.current.id;
      picker.updateDisplay();
      const file = localFiles.get(carousel.current);
      restore.enable(Boolean(file));
      report.textContent = file ? (slot?.error?.message || `Local file · ${file.name}`) : '';
      for (const controller of [...mapping.controllers]) controller.destroy();
      if (!layer || (layer.region && slot.entry.interactive)) { mapping.hide(); return; }
      mapping.show();
      const kind = layer.object ? 'model' : 'media';
      mappingProject.textContent = slot.entry.title;
      if (layer.object) modelMapping(mapping, slot);
      else mediaMapping(mapping, slot, carousel);
      mapping.onChange(({ value }) => {
        if (typeof value !== 'function') slot.frame.mapping.write(kind, mappingValues(slot.frame));
      });
      mapping.add({ copyMapping() {
        copy({ project: slot.entry.id, ...mappingValues(slot.frame) }, 'Mapping values copied.');
      } }, 'copyMapping').name('Copy mapping JSON');
    },
    dispose() {
      listeners.abort();
      mappings.flush();
      background.dispose();
      gui.destroy();
      mount.replaceChildren();
    },
  };
}
