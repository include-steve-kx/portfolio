import * as THREE from 'three';

export function bindArcPointer(canvas, camera, lattice, carousel, openProject, coordinates) {
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const { arc, flat } = lattice;

  function slotCoordinates(event) {
    if (Math.abs(carousel.pos - carousel.heading) > 0.065) return null;
    const rect = canvas.getBoundingClientRect();
    ndc.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
    raycaster.setFromCamera(ndc, camera);
    if (coordinates) return coordinates(raycaster.ray, carousel.currentSlot);
    const { origin, direction } = raycaster.ray;
    const z = origin.z + arc.cy;
    const a = direction.x ** 2 + direction.z ** 2;
    const b = origin.x * direction.x + z * direction.z;
    const c = origin.x ** 2 + z ** 2 - arc.r0 ** 2;
    const discriminant = b ** 2 - a * c;
    if (a < 1e-6 || discriminant < 0) return null;
    const far = (-b + Math.sqrt(discriminant)) / a;
    const near = (-b - Math.sqrt(discriminant)) / a;
    const t = near > 0 ? near : far;
    if (t <= 0) return null;
    const p = raycaster.ray.at(t, new THREE.Vector3());
    const column = arc.center + Math.atan2(p.x, -(p.z + arc.cy)) / arc.dTheta;
    const centre = arc.center + (Math.round(carousel.pos) - carousel.pos) * arc.period;
    const x = 0.5 + (column - centre) / flat.nx;
    const y = (p.y - flat.box.min.y) / flat.box.size.y;
    return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
  }

  let down = null;
  canvas.addEventListener('pointermove', (event) => {
    const layer = carousel.currentSlot?.layer;
    if (event.pointerType !== 'mouse' || !layer?.pointer) return;
    layer.pointer(slotCoordinates(event), 'move');
  });
  canvas.addEventListener('pointerleave', () => carousel.currentSlot?.layer?.pointer?.(null, 'move'));
  canvas.addEventListener('pointerdown', (event) => {
    if (event.isPrimary && event.button === 0) down = {
      x: event.clientX, y: event.clientY, id: event.pointerId, entry: carousel.current,
    };
  });
  canvas.addEventListener('pointercancel', () => { down = null; });
  canvas.addEventListener('pointerup', (event) => {
    const start = down;
    down = null;
    if (start?.id !== event.pointerId || start.entry !== carousel.current) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
    const uv = slotCoordinates(event);
    const layer = carousel.currentSlot?.layer;
    if (!uv || !layer) return;
    if (layer.pointer) layer.pointer(uv, 'tap');
    else openProject();
  });
}
