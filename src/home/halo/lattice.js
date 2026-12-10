import * as THREE from 'three';

/**
 * The physical lattice, as exported from Blender (lattice.json + lattice.bin).
 * Blender is Z-up; three.js is Y-up:  three = (bx, bz, -by).
 * Bead order everywhere (GPU instances, exported LED frames): index = (i * ny + j) * nz + k
 *   i = x (left -> right), j = depth (front -> back), k = height (bottom -> top).
 *
 * Arc lattices (lattice.json has `arc`, the venue_arc variation): the strands stand on concentric arcs around a
 * centre on the audience side. Row j is the arc of radius r0 + j * pitch, column i sits at angle
 * (i - (nx-1)/2) * dTheta, so the columns are one pitch apart along the front row and fan out toward the back.
 * The jitter is then along the arc (dx) and across it (dy). `lat.flat` describes the flat 129-column lattice that
 * every project is authored for; Carousel.js renders projects on it and wraps them around the arc.
 */
export async function loadLattice(base, includeBeads = true) {
  const spec = await (await fetch(base + 'lattice.json')).json();
  const { nx, ny, nz, pitch } = spec;
  const [X0, Y0, Z0] = spec.originBlender;
  const count = nx * ny * nz;
  const lat = { ...spec, count, box: flatBox(nx, ny, nz, pitch, X0, Y0, Z0) };
  if (includeBeads) {
    const raw = new Int8Array(await (await fetch(base + 'lattice.bin')).arrayBuffer());
    const strands = nx * ny;
    lat.strandDX = raw.subarray(0, strands);
    lat.strandDY = raw.subarray(strands, 2 * strands);
    lat.offsets = new Int8Array(count * 3);
    for (let bead = 0; bead < count; bead++) {
      const strand = Math.floor(bead / nz);
      lat.offsets[bead * 3] = lat.strandDX[strand];
      lat.offsets[bead * 3 + 1] = lat.strandDY[strand];
      lat.offsets[bead * 3 + 2] = raw[2 * strands + bead];
    }
  }
  if (spec.arc) {
    // the arc frame's own Voxel positions are the lattice unrolled (x = distance along the front row), so layers
    // drawn straight onto it (the background) spread along the arc. `bounds` is the real extent in the room.
    const a = spec.arc, c = (nx - 1) / 2, [, cy] = a.centerBlender;
    const point = (i, j, k, out = new THREE.Vector3()) => {
      const R = a.r0 + j * pitch, t = (i - c) * a.dTheta;
      return out.set(R * Math.sin(t), Z0 + k * pitch, -(cy + R * Math.cos(t)));
    };
    lat.originBlender = [-c * pitch, Y0, Z0];
    lat.box = flatBox(nx, ny, nz, pitch, -c * pitch, Y0, Z0);
    const bb = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < nx; i += 4) for (const j of [0, ny - 1]) for (const k of [0, nz - 1]) bb.expandByPoint(point(i, j, k, v));
    for (const j of [0, ny - 1]) for (const k of [0, nz - 1]) bb.expandByPoint(point(nx - 1, j, k, v));
    lat.arc = { ...a, center: c, cy, point, bounds: bb, period: a.slotCols + a.slotGap / 2 };
    const fx = a.slotCols, fX0 = -((fx - 1) / 2) * pitch;
    lat.flat = { nx: fx, ny, nz, pitch, count: fx * ny * nz, originBlender: [fX0, Y0, Z0], beadRadius: spec.beadRadius,
      box: flatBox(fx, ny, nz, pitch, fX0, Y0, Z0) };
  }
  return lat;
}

/** Display box (cell extents) of a flat lattice in three.js world space; front face = max z. */
function flatBox(nx, ny, nz, pitch, X0, Y0, Z0) {
  const size = new THREE.Vector3(nx * pitch, nz * pitch, ny * pitch);
  const min = new THREE.Vector3(X0 - pitch / 2, Z0 - pitch / 2, -(Y0 + (ny - 0.5) * pitch));
  return { min, size, max: min.clone().add(size), center: min.clone().addScaledVector(size, 0.5) };
}

export const blenderToThree = (b) => new THREE.Vector3(b[0], b[2], -b[1]);

/** Thin strands: vertical from below the last bead to the jog, then to the pipe (as built in Blender). */
export function buildStrands(lat, opacity = 0.18) {
  const { nx, ny, pitch, strand, strandDX, strandDY } = lat;
  const [X0, Y0] = lat.originBlender;
  const zb = strand.bottom, zt = strand.top, zj = zt - strand.jog;
  const pos = new Float32Array(nx * ny * 4 * 3);
  let o = 0;
  const put = (x, y, z) => { pos[o++] = x; pos[o++] = z; pos[o++] = -y; };
  const a = lat.arc;
  for (let i = 0; i < nx; i++) {
    const t = a ? (i - a.center) * a.dTheta : 0, st = Math.sin(t), ct = Math.cos(t);
    for (let j = 0; j < ny; j++) {
      const s = i * ny + j;
      if (a) {                                    // radial row j, jitter along (dx) and across (dy) the arc
        const R = a.r0 + j * pitch, tx = strandDX[s] * 0.001, R1 = R + strandDY[s] * 0.001;
        const x = R1 * st + tx * ct, y = a.cy + R1 * ct - tx * st;
        put(x, y, zb); put(x, y, zj);
        put(x, y, zj); put(R * st + tx * ct, a.cy + R * ct - tx * st, zt);
        continue;
      }
      const x = X0 + i * pitch + strandDX[s] * 0.001;
      const y = Y0 + j * pitch + strandDY[s] * 0.001;
      const y0 = Y0 + j * pitch;
      put(x, y, zb); put(x, y, zj);
      put(x, y, zj); put(x, y0, zt);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.LineBasicMaterial({ color: 0x0c0e12, transparent: true, opacity, depthWrite: false });
  const lines = new THREE.LineSegments(g, m);
  lines.name = 'Strands';
  return lines;
}
