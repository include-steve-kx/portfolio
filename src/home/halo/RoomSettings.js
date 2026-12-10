import GUI from 'lil-gui';
import * as THREE from 'three';
import { fileKind, mediaTypes, setDepthImage } from './LocalPreview.js';
import { RoomBackground } from './RoomBackground.js';

export { createFileLayer } from './LocalPreview.js';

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
  ['uGrain', 'Fine texture', 0, 2],
  ['uTextureScale', 'Texture scale', 0.25, 4],
];

function surfaceFolders(gui, floor, gallery) {
  if (gallery) {
    const glass = gui.addFolder('Glass');
    uniformControls(glass, gallery.surface, [
      ...surfaceControls,
      ['uFrontOpacity', 'Front tint opacity', 0, 0.6, 0.001],
      ['uRearOpacity', 'Rear tint opacity', 0, 0.6, 0.001],
      ['uReflection', 'Glancing reflection', 0, 3],
      ['uRoughnessBias', 'Roughness', 0, 1],
      ['uPebbleScale', 'Pebble density', 0.2, 2.5],
      ['uTextureDepth', 'Texture relief', 0, 1.2],
      ['uRefraction', 'Refraction', 0, 18, 0.1],
      ['uTransmissionBlur', 'Transmission blur', 0, 6],
      ['uWireStrength', 'Wire mesh', 0, 1],
      ['uWirePitch', 'Wire spacing', 0.08, 0.6],
      ['uPanelGap', 'Panel gap (m)', 0, 0.18, 0.002],
      ['uSeams', 'Joint highlight', 0, 3],
      ['uRailStrength', 'Light strip brightness', 0, 4],
      ['uRailWidth', 'Light strip width', 0.1, 4],
    ]);
    const tint = gallery.surface.uTint.value;
    glass.addColor({ tint: '#' + tint.getHexString() }, 'tint').name('Glass tint').onChange(value => tint.set(value));
    glass.close();
  }
  const floorFolder = gui.addFolder('Floor');
  uniformControls(floorFolder, floor, [
    ...surfaceControls,
    ['uStrength', 'Reflection strength', 0, 3],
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
  const apply = () => layer.apply();
  folder.add(o, 'fill', 0.1, 1.2, 0.01).name('Fit to exhibit').onChange(() => {
    if (frame.refitModel) frame.refitModel();
    else layer.fitToBox(layer.size);
    layer.apply();
  });
  addControls(folder, o, [
    ['scale', 'Scale', 0.1, 3, 0.01],
    ['spin', 'Spin (rad/s)', -1.5, 1.5, 0.01], ['yaw', 'Yaw', -Math.PI, Math.PI, 0.01],
    ['tilt', 'Tilt', -1, 1, 0.01], ['animSpeed', 'Animation speed', 0, 3, 0.01],
  ], apply);
  addControls(folder, o.offset, [
    ['x', 'Offset X', -10, 10, 0.05], ['y', 'Offset Y', -4, 4, 0.05], ['z', 'Offset Z', -4, 4, 0.05],
  ], apply);
  if (frame.refitModel) {
    if (typeof layer.faceScreen === 'boolean') folder.add(layer, 'faceScreen').name('Face the screen').onChange(apply);
  } else {
    folder.add(layer, 'intensity', 0, 4, 0.01).name('Intensity');
    addControls(folder, o, [
      ['thickness', 'Shell (LEDs)', 0.5, 4, 0.05], ['solid', 'Solid'],
      ['interior', 'Interior', 0, 1, 0.01], ['gain', 'Gain', 0, 4, 0.01],
    ], apply);
  }
  return o;
}

function mediaMapping(folder, { layer, frame }, carousel, openDepthMap) {
  const media = [
    ['orientation', 'Orientation', ['front', 'floor']], ['fit', 'Fit', ['contain', 'cover', 'stretch']],
    ['gamma', 'Gamma', 0.4, 3, 0.01], ['flipX', 'Flip horizontally'],
  ];
  if (frame.mediaView) {
    addControls(folder, frame.mediaView, [
      ...media, ['intensity', 'Intensity', 0, 4, 0.01],
      ['offset', 'Plane offset', -3, 3, 0.02], ['scale', 'Scale', 0.25, 1.5, 0.01],
    ], () => frame.applyMediaView());
  } else {
    const o = layer.opts;
    const modes = layer.video ? ['plane', 'extrude', 'relief', 'time'] : ['plane', 'extrude', 'relief'];
    folder.add(layer, 'intensity', 0, 4, 0.01).name('Intensity');
    addControls(folder, o, [
      ['mode', 'Mode', modes], ...media, ['depth', 'Depth / center', 0, 1, 0.01],
      ['thickness', 'Thickness (LEDs)', 0.5, 12, 0.1], ['relief', 'Relief range', 0, 1, 0.01],
      ['falloff', 'Extrude falloff', 0.5, 60, 0.5], ['depthSource', 'Depth from', ['luma', 'alpha', 'map', 'sbs']],
      ['invert', 'Invert depth'], ['solid', 'Solid'], ['sbs', 'Side-by-side source'],
    ], () => layer.apply());
    folder.add({ openDepthMap }, 'openDepthMap').name('Open depth map…');
    if (layer.video) folder.add(o, 'framesPerSlice', 1, 6, 1).name('Time frames per slice');
  }
  if (layer.video) {
    folder.add({ toggle() {
      layer.playVideo = layer.video.paused;
      carousel.setMotion(carousel.motion);
    } }, 'toggle').name('Play / pause video');
  }
  return frame.mediaView || layer.opts;
}

function rendererFolders(gui, room, copy) {
  const { beads, strands, display, lighting, lights, view, cameraPresets, parallax, resize,
    rig, cameraTarget, quality, resolution, antialiasing, renderer, autoExposure, bloom, scene } = room;
  const displayFolder = gui.addFolder('Display');
  displayFolder.add({ display }, 'display', { Glass: 'glass', LED: 'led' }).name('Room').onChange(mode => {
    const url = new URL(location.href);
    if (mode === 'led') url.searchParams.set('display', 'led');
    else url.searchParams.delete('display');
    location.href = url.href;
  });
  if (beads) {
    displayFolder.add(beads, 'gain', 0, 150, 0.5).name('LED brightness');
    displayFolder.add({ beads: 'opaque' }, 'beads', ['opaque', 'xray']).name('Beads').onChange(mode => beads.setMode(mode));
    const uniforms = beads.material.uniforms;
    uniformControls(displayFolder, uniforms, [['uMinPx', 'Minimum bead pixels', 0.5, 4, 0.05]]);
    displayFolder.add({ sheen: 1 }, 'sheen', 0, 6, 0.05).name('Unlit bead sheen')
      .onChange(value => uniforms.uSheen.value.setRGB(0.003 * value, 0.0045 * value, 0.007 * value));
    displayFolder.add(strands.material, 'opacity', 0, 1, 0.01).name('Strand opacity');
    displayFolder.add(beads, 'visible').name('Show beads');
  }
  displayFolder.close();

  const camera = gui.addFolder('Camera');
  const presets = Object.fromEntries(Object.keys(cameraPresets).map(name => [name.replace('Cam_', ''), name]));
  camera.add(view, 'preset', presets).name('View').onChange(resize);
  camera.add(view, 'mode', ['parallax', 'fixed']).name('Mode');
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
  render.add({ tone: display === 'glass' ? 'Linear' : 'Neutral' }, 'tone', Object.keys(tone)).name('Tone mapping')
    .onChange(key => { renderer.toneMapping = tone[key]; });
  addControls(render, autoExposure, [
    ['base', 'Exposure', 0.05, 4, 0.01], ['auto', 'Auto exposure'], ['strength', 'Auto exposure strength', 0, 6, 0.01],
  ]);
  render.add(bloom, 'strength', 0, 3, 0.01).name('Bloom').onChange(value => { bloom.enabled = value > 0; });
  addControls(render, bloom, [['radius', 'Bloom radius', 0, 1.5, 0.01], ['threshold', 'Bloom threshold', 0, 4, 0.01]]);
  render.add(scene.fog, 'density', 0, 0.08, 0.001).name('Haze density');
  render.add(lights || lighting, 'gain', 0, lights ? 5000 : 3, lights ? 10 : 0.01).name('Content light gain');
  render.add(lights || lighting, 'hazeGlow', 0, 5, 0.01).name('Haze glow');
  if (lighting) render.add(lighting, 'tint', 0, 1, 0.01).name('Environment color mix');
  render.close();
}

function download(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}

export function createRoomSettings(mount, room) {
  const { carousel, renderer, frame, gallery, floor, scene, lattice, localFiles } = room;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const background = new RoomBackground(scene, frame, lattice);
  const gui = new GUI({ container: mount, title: 'Room settings' });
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
  let depthLayer;
  const depthInput = filePicker('image/*', async file => {
    try {
      await setDepthImage(file, depthLayer);
      report.textContent = 'Depth map loaded.';
      mapping.controllers.forEach(controller => controller.updateDisplay());
    } catch {
      report.textContent = 'Could not read the depth map.';
    }
  });
  addEventListener('dragover', event => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  }, options);
  addEventListener('drop', event => {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    previewFile(event.dataTransfer.files[0]);
  }, options);

  surfaceFolders(gui, floor, gallery);
  if (gallery) {
    projectLightControls(gui, room.lighting);
    const screen = gui.addFolder('LED screen');
    const refresh = () => gallery.refreshScreens();
    screen.add(gallery.screenPixels.uRgbEnabled, 'value').name('RGB pixels').onChange(refresh);
    uniformControls(screen, gallery.screenPixels, [
      ['uRgbDensity', 'Pixel density', 2, 40, 0.25],
      ['uRgbStrength', 'RGB strength', 0, 1],
      ['uRgbGain', 'Screen brightness', 0.25, 2],
    ], refresh);
    screen.close();
  }
  const source = gui.addFolder('Content');
  const selection = { project: carousel.current.id, background: 'none' };
  const sourceOptions = () => Object.fromEntries(carousel.list.map(entry => [entry.title, entry.id]));
  const picker = source.add(selection, 'project', sourceOptions()).name('Source')
    .onChange(id => carousel.goTo(carousel.list.find(entry => entry.id === id)));
  source.add(selection, 'background', ['none', 'stars', 'halo']).name('Background layer').onChange(preset => background.set(preset));
  addControls(source, background, [['speed', 'Field speed', 0, 4, 0.01], ['intensity', 'Field intensity', 0, 4, 0.01]]);
  source.add({ open: () => mediaInput.click() }, 'open').name('Open a local file…');
  const restore = source.add({ restore() {
    if (localFiles.delete(carousel.current)) carousel.reload(carousel.current);
  } }, 'restore').name('Restore original exhibit').disable();
  source.close();
  const mapping = gui.addFolder('Mapping');
  mapping.close();
  rendererFolders(gui, room, copy);

  const exports = gui.addFolder('Export');
  exports.add({ screenshot: () => download(renderer.domElement.toDataURL('image/png'), 'portfolio-room.png') }, 'screenshot')
    .name('Screenshot PNG');
  if (frame) {
    exports.add({ leds() {
      const bytes = frame.readLEDs(renderer, 1, 2.2);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      download(url, `led_frame_${lattice.nx}x${lattice.ny}x${lattice.nz}_rgb8.bin`);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } }, 'leds').name('LED frame (RGB8 bead order)');
  }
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
      if (!layer) { mapping.hide(); return; }
      mapping.show();
      const values = layer.object ? modelMapping(mapping, slot) : mediaMapping(mapping, slot, carousel, () => {
        depthLayer = layer;
        depthInput.click();
      });
      mapping.add({ copyMapping() {
        const { depthMap, bounds, ...data } = values;
        copy({ project: carousel.current.id, intensity: layer.intensity, ...data }, 'Mapping values copied.');
      } }, 'copyMapping').name('Copy mapping JSON');
    },
    dispose() {
      listeners.abort();
      background.dispose();
      gui.destroy();
      mount.replaceChildren();
    },
  };
}
