import * as THREE from 'three';

export function bindGalleryPointer(canvas, camera, gallery, carousel, openProject) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let cursor = null;
  let hovered = null;
  let down = null;

  function pick(x, y) {
    const bounds = canvas.getBoundingClientRect();
    ndc.set(2 * (x - bounds.left) / bounds.width - 1, 1 - 2 * (y - bounds.top) / bounds.height);
    if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) return null;
    raycaster.setFromCamera(ndc, camera);
    return gallery.pick(raycaster.ray);
  }

  function hover(hit, moved) {
    canvas.classList.toggle('over-exhibit', Boolean(hit));
    const layer = hit?.slot === carousel.currentSlot ? hit.slot.layer : null;
    const changed = layer !== hovered;
    if (changed) hovered?.pointer?.(null, 'move');
    hovered = layer;
    if (moved || changed) hovered?.pointer?.(hit.uv, 'move');
  }

  canvas.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    cursor = { x: event.clientX, y: event.clientY };
    hover(pick(cursor.x, cursor.y), true);
  }, options);
  canvas.addEventListener('pointerleave', () => {
    cursor = null;
    hover(null, false);
  }, options);
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    const hit = pick(event.clientX, event.clientY);
    down = hit && { x: event.clientX, y: event.clientY, id: event.pointerId, slot: hit.slot };
  }, options);
  canvas.addEventListener('pointercancel', () => { down = null; }, options);
  canvas.addEventListener('pointerup', event => {
    const start = down;
    down = null;
    if (start?.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
    const hit = pick(event.clientX, event.clientY);
    if (hit?.slot !== start.slot) return;
    if (hit.slot !== carousel.currentSlot) carousel.goTo(hit.slot.entry);
    else if (hit.slot.layer.pointer) hit.slot.layer.pointer(hit.uv, 'tap');
    else openProject();
  }, options);

  return {
    refresh() {
      if (cursor) hover(pick(cursor.x, cursor.y), false);
    },
    dispose() {
      listeners.abort();
      hover(null, false);
    },
  };
}
