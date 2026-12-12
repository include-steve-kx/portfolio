import { Euler, MathUtils, Vector3 } from 'three';

const moveKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);
const lookSpeed = 0.003;
const moveSpeed = 3;
const pitchLimit = Math.PI / 2 - 0.02;

export function createFlyCamera(canvas, views) {
  const { rig, target, view } = views;
  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const capture = { ...options, capture: true };
  const keys = new Set();
  const rotation = new Euler(0, 0, 0, 'YXZ');
  const direction = new Vector3();
  const movement = new Vector3();
  let enabled = false;
  let drag = null;
  let parallaxPreviewFor = null;

  function releaseLook() {
    const id = drag?.id;
    drag = null;
    if (id != null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function clearInput() {
    keys.clear();
    releaseLook();
  }

  function setEnabled(value) {
    if (enabled === value) return;
    enabled = value;
    canvas.classList.toggle('camera-fly', enabled);
    if (enabled) {
      views.savePose();
      canvas.focus({ preventScroll: true });
    } else clearInput();
  }

  function lock(mode) {
    setEnabled(false);
    views.savePose();
    view.mode = mode;
    parallaxPreviewFor = mode === 'parallax' ? view.preset : null;
  }

  function claimPointer(event) {
    if (!enabled) return false;
    event.stopImmediatePropagation();
    return true;
  }

  canvas.addEventListener('pointerdown', event => {
    if (!claimPointer(event) || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, capture);

  canvas.addEventListener('pointermove', event => {
    if (!claimPointer(event) || drag?.id !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    rotation.setFromQuaternion(rig.quaternion);
    rotation.y -= (x - drag.x) * lookSpeed;
    rotation.x = MathUtils.clamp(rotation.x - (y - drag.y) * lookSpeed, -pitchLimit, pitchLimit);
    drag.x = x;
    drag.y = y;
    const distance = rig.position.distanceTo(target);
    rig.quaternion.setFromEuler(rotation);
    target.copy(direction.set(0, 0, -distance).applyQuaternion(rig.quaternion).add(rig.position));
    views.savePose();
  }, capture);

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      if (claimPointer(event) && drag?.id === event.pointerId) releaseLook();
    }, capture);
  }

  win.addEventListener('keydown', event => {
    if (!enabled || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      lock('fixed');
    } else if (event.target === canvas && event.key === 'Enter') {
      event.preventDefault();
    } else if (moveKeys.has(event.code) && !event.target?.closest?.('input, textarea, select, [contenteditable]')) {
      event.preventDefault();
      keys.add(event.code);
    }
  }, capture);
  win.addEventListener('keyup', event => keys.delete(event.code), options);
  win.addEventListener('blur', clearInput, options);
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) clearInput(); }, options);

  return {
    get enabled() { return enabled; },
    set enabled(value) { setEnabled(value); },
    get previewingParallax() { return parallaxPreviewFor === view.preset; },
    lock,
    reset() {
      setEnabled(false);
      if (parallaxPreviewFor === view.preset) parallaxPreviewFor = null;
      views.resetPose();
    },
    update(dt) {
      if (!keys.size) return;
      movement.set(keys.has('KeyD') - keys.has('KeyA'), 0, keys.has('KeyS') - keys.has('KeyW'));
      movement.applyQuaternion(rig.quaternion);
      movement.y += keys.has('KeyE') - keys.has('KeyQ');
      movement.clampLength(0, 1).multiplyScalar(moveSpeed * dt);
      rig.position.add(movement);
      target.add(movement);
      views.savePose();
    },
    dispose() {
      setEnabled(false);
      listeners.abort();
    },
  };
}
