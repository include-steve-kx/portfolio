import * as THREE from 'three';

export function createSphere(container, cards, { current, reducedMotion, onCurrent }) {
  const radius = 2.5;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, .1, 100);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const host = container.querySelector('#sphere-canvas');
  host.append(renderer.domElement);
  const geometry = new THREE.SphereGeometry(radius, 24, 12);
  const edges = new THREE.WireframeGeometry(geometry);
  const material = new THREE.LineBasicMaterial({ color: 0x69704f, transparent: true, opacity: .25 });
  const globe = new THREE.LineSegments(edges, material);
  scene.add(globe);
  const points = cards.map((_, i) => {
    const y = 1 - 2 * (i + .5) / cards.length;
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r).multiplyScalar(radius);
  });
  const xAxis = new THREE.Vector3(1, 0, 0);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const quaternion = new THREE.Quaternion();
  let yaw = 0, pitch = 0, width = 1, height = 1;
  let frame = 0, rotating = false, paused = false, disposed = false, drag = null, dragged = false, tween = null, lastTime = 0;

  function render() {
    quaternion.setFromAxisAngle(xAxis, pitch).multiply(new THREE.Quaternion().setFromAxisAngle(yAxis, yaw));
    globe.quaternion.copy(quaternion);
    points.forEach((point, index) => {
      const transformed = point.clone().applyQuaternion(quaternion);
      const projected = transformed.clone().project(camera);
      const depth = (transformed.z / radius + 1) / 2;
      const scale = .48 + .52 * depth;
      const safeX = Math.max(0, width / 2 - cards[index].offsetWidth * scale / 2 - 12);
      const safeY = Math.max(0, height / 2 - cards[index].offsetHeight * scale / 2 - 12);
      const x = THREE.MathUtils.clamp(projected.x * width / 2, -safeX, safeX);
      const y = THREE.MathUtils.clamp(-projected.y * height / 2, -safeY, safeY);
      cards[index].style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`;
      cards[index].style.opacity = String(.4 + .6 * depth);
      cards[index].style.zIndex = String(Math.round(depth * 100));
    });
    renderer.render(scene, camera);
  }
  function tick(time) {
    frame = 0;
    if (paused || disposed) return;
    const dt = Math.min((time - (lastTime || time)) / 1000, .04);
    lastTime = time;
    if (tween) {
      const t = Math.min((time - tween.start) / 520, 1);
      const ease = 1 - Math.pow(1 - t, 4);
      yaw = THREE.MathUtils.lerp(tween.fromYaw, tween.yaw, ease);
      pitch = THREE.MathUtils.lerp(tween.fromPitch, tween.pitch, ease);
      if (t === 1) tween = null;
    } else if (rotating && !drag) yaw += dt * .14;
    render();
    if (tween || rotating) frame = requestAnimationFrame(tick);
  }
  function schedule() { if (!frame && !paused && !disposed) frame = requestAnimationFrame(tick); }
  function focus(index, immediate = reducedMotion) {
    const point = points[index];
    const targetYaw = -Math.atan2(point.x, point.z);
    const targetPitch = Math.atan2(point.y, Math.hypot(point.x, point.z));
    const shortestYaw = yaw + Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw));
    if (immediate) { yaw = shortestYaw; pitch = targetPitch; tween = null; render(); }
    else { tween = { fromYaw: yaw, fromPitch: pitch, yaw: shortestYaw, pitch: targetPitch, start: performance.now() }; schedule(); }
  }
  function resize() {
    width = container.clientWidth; height = container.clientHeight;
    camera.aspect = width / height;
    camera.position.z = camera.aspect < 1 ? 6.5 / camera.aspect : 8;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    render();
  }
  function down(event) { if (event.button !== 0) return; drag = { x: event.clientX, y: event.clientY, yaw, pitch }; dragged = false; tween = null; }
  function move(event) {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!dragged && Math.hypot(dx, dy) < 8) return;
    if (!dragged && event.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
    dragged = true;
    container.setPointerCapture(event.pointerId);
    yaw = drag.yaw + dx * .006;
    pitch = THREE.MathUtils.clamp(drag.pitch + dy * .004, -1.35, 1.35);
    schedule();
  }
  function up(event) {
    if (!drag) return;
    drag = null;
    if (container.hasPointerCapture(event.pointerId)) container.releasePointerCapture(event.pointerId);
    if (dragged) {
      render();
      let front = 0, z = -Infinity;
      points.forEach((point, index) => { const p = point.clone().applyQuaternion(quaternion); if (p.z > z) { front = index; z = p.z; } });
      onCurrent(front);
    }
  }
  function click(event) { if (dragged) { event.preventDefault(); event.stopPropagation(); dragged = false; } }
  container.addEventListener('pointerdown', down);
  container.addEventListener('pointermove', move);
  container.addEventListener('pointerup', up);
  container.addEventListener('pointercancel', up);
  container.addEventListener('click', click, true);
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();
  focus(current, true);
  return {
    focus,
    setRotating(value) { rotating = value; lastTime = 0; schedule(); },
    setPaused(value) { paused = value; lastTime = 0; if (!value) { render(); schedule(); } else { cancelAnimationFrame(frame); frame = 0; } },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); resizeObserver.disconnect();
      container.removeEventListener('pointerdown', down); container.removeEventListener('pointermove', move);
      container.removeEventListener('pointerup', up); container.removeEventListener('pointercancel', up); container.removeEventListener('click', click, true);
      geometry.dispose(); edges.dispose(); material.dispose(); renderer.dispose(); renderer.domElement.remove();
    },
  };
}
