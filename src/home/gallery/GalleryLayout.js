import { MathUtils } from 'three';

export function projectPitch(originalPitch, firstHalfWidth, secondHalfWidth) {
  const occupied = firstHalfWidth + secondHalfWidth;
  return occupied + Math.max(0, originalPitch - occupied) / 2;
}

/** Five angular stops cover the three exhibited projects and the rail colors on both sides. */
export class GalleryLayout {
  constructor(originalPitch, estimateHalfWidth) {
    this.originalPitch = originalPitch;
    this.estimateHalfWidth = estimateHalfWidth;
    this.angles = new Float32Array(5);
    this.pitches = new Float32Array(4);
    this.widths = new WeakMap();
  }

  update(carousel, dt) {
    const { pos, list, slots } = carousel;
    this.base = Math.round(pos);
    this.fraction = pos - this.base;
    this.changed = false;
    const ease = 1 - Math.exp(-dt * 12);
    for (const [entry, slot] of slots) {
      const measured = slot.frame.halfAngle();
      if (measured === undefined) continue;
      const width = this.widths.get(entry) ?? measured;
      const next = Math.abs(measured - width) < 1e-5 ? measured : MathUtils.lerp(width, measured, ease);
      this.widths.set(entry, next);
      this.changed ||= next !== width;
    }
    let previous;
    for (let i = 0; i < this.angles.length; i++) {
      const entry = list[MathUtils.euclideanModulo(this.base - 2 + i, list.length)];
      const width = this.widths.get(entry) ?? this.estimateHalfWidth(entry);
      this.widths.set(entry, width);
      if (i) this.pitches[i - 1] = projectPitch(this.originalPitch, previous, width);
      previous = width;
    }
    this.angles[2] = -this.fraction * this.pitches[this.fraction < 0 ? 1 : 2];
    for (let i = 1; i >= 0; i--) this.angles[i] = this.angles[i + 1] - this.pitches[i];
    for (let i = 3; i < this.angles.length; i++) this.angles[i] = this.angles[i - 1] + this.pitches[i - 1];
  }

  angle(offset) { return this.angles[2 + Math.round(offset + this.fraction)]; }
}
