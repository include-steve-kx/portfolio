import * as THREE from 'three';

export class ProjectLighting {
  constructor() {
    this.palette = { value: null };
    this.count = { value: 1 };
    this.position = { value: 0 };
    this.color = new THREE.Color();
    this.target = new THREE.Color();
    this.tint = 0.52;
  }

  setList(entries) {
    const bytes = new Uint8Array(entries.length * 4);
    this.colors = entries.map((entry, i) => {
      const color = new THREE.Color(entry.color || 0x99b9c6);
      const hex = color.getHex();
      bytes.set([hex >>> 16, (hex >>> 8) & 255, hex & 255, 255], i * 4);
      return color;
    });
    this.palette.value?.dispose();
    const texture = new THREE.DataTexture(bytes, entries.length, 1);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    this.palette.value = texture;
    this.count.value = entries.length;
    this.entries = entries;
  }

  update(entries, index, dt) {
    const first = !this.entries;
    if (this.entries !== entries) this.setList(entries);
    this.position.value = index;
    const whole = Math.floor(index);
    const a = THREE.MathUtils.euclideanModulo(whole, entries.length);
    this.target.copy(this.colors[a]).lerp(this.colors[(a + 1) % entries.length], index - whole);
    this.color.lerp(this.target, first ? 1 : 1 - Math.exp(-dt * 5));
  }

  dispose() { this.palette.value?.dispose(); }
}
