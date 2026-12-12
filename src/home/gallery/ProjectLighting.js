import * as THREE from 'three';

export const projectLightCount = 3;

export function projectLightIntensity(offset, side, center) {
  const distance = Math.abs(offset);
  if (distance <= 1) return THREE.MathUtils.lerp(center, side, THREE.MathUtils.smoothstep(distance, 0, 1));
  return side * (1 - THREE.MathUtils.smoothstep(distance, 1, 1.5));
}

export class ProjectLighting {
  constructor(scene) {
    this.palette = { value: null };
    this.count = { value: 1 };
    this.color = new THREE.Color();
    this.target = new THREE.Color();
    this.tint = 0.5;
    this.gain = 1;
    this.hazeGlow = 5;
    this.intensity = { side: 50, center: 100 };
    this.fixtures = Array.from({ length: projectLightCount }, (_, index) => {
      const light = new THREE.PointLight(0xffffff, 0, 22, 2);
      light.name = `Exhibit light ${index + 1}`;
      scene.add(light);
      return { light, slot: null };
    });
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
    const whole = Math.floor(index);
    const a = THREE.MathUtils.euclideanModulo(whole, entries.length);
    this.target.copy(this.colors[a]).lerp(this.colors[(a + 1) % entries.length], index - whole);
    this.color.lerp(this.target, first ? 1 : 1 - Math.exp(-dt * 5));
  }

  placeFixtures(positions) {
    for (const fixture of this.fixtures) {
      if (positions.some(({ slot }) => slot === fixture.slot)) continue;
      fixture.slot = null;
      fixture.light.intensity = 0;
    }
    for (const { slot, offset } of positions) {
      const fixture = this.fixtures.find(item => item.slot === slot) || this.fixtures.find(item => !item.slot);
      if (fixture.slot !== slot) {
        fixture.slot = slot;
        fixture.light.color.set(slot.entry.color || 0x99b9c6);
      }
      const { light } = fixture;
      light.position.set(0, -1.6, 2.2).applyMatrix4(slot.frame.group.matrixWorld);
      const gain = slot.layer?.opts?.lightIntensity ?? 1;
      light.intensity = projectLightIntensity(offset, this.intensity.side, this.intensity.center) * gain;
    }
  }

  dispose() {
    this.palette.value?.dispose();
    for (const { light } of this.fixtures) light.removeFromParent();
  }
}
