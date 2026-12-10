import * as THREE from 'three';
import { vsComicBookSource, fsComicBookSource } from '../../pages/comicBook/shader.js';
import { LiveScene } from '../halo/voxel/LiveScene.js';

const PAGE_COUNT = 10;
const FLIP_WIDTH = 27;

export async function createComic(base, display) {
  const loader = new THREE.TextureLoader();
  const loaded = await Promise.allSettled(Array.from({ length: PAGE_COUNT * 2 }, (_, i) =>
    loader.loadAsync(base + 'comicBook/' + (i + 1) + '.jpg')));
  const images = loaded.filter(result => result.status === 'fulfilled').map(result => result.value);
  if (images.length !== loaded.length) {
    for (const image of images) image.dispose();
    throw new Error('The comic pages could not load.');
  }
  for (const image of images) image.colorSpace = THREE.SRGBColorSpace;

  const book = new THREE.Group();
  const pages = new THREE.Group();
  pages.rotation.x = Math.PI / 3;
  book.add(pages);
  const segments = 16;
  const geometry = new THREE.BoxGeometry(1, 0.01, 1.3, segments, 2, 2).translate(0.5, 0, 0);
  for (let i = 0; i < PAGE_COUNT; i++) {
    const uniforms = {
      matrixT: { value: 0 }, screenRatio: { value: 1 },
      division: { value: segments }, segmentLength: { value: 1 / segments },
      bendAngle: { value: 0 }, rotateAngle: { value: 0 },
      minX: { value: 0 }, maxX: { value: 1 },
      yOffset: { value: (i - (PAGE_COUNT - 1) / 2) * -0.00125 },
      xOffset: { value: 0.00625 }, uDirection: { value: 0 },
      comicTextureFront: { value: images[2 * i] },
      comicTextureBack: { value: images[2 * i + 1] },
    };
    pages.add(new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader: vsComicBookSource, fragmentShader: fsComicBookSource, uniforms, side: THREE.DoubleSide,
    })));
  }
  // Shader bending can put pages on either side of the spine. The undeformed
  // vertices only occupy one side, so fit against the whole open book.
  const bounds = new THREE.Box3(new THREE.Vector3(-1.05, -0.58, -0.46), new THREE.Vector3(1.05, 0.8, 1.03));
  const piece = new LiveScene(book, {
    name: 'GLSL Comic Book', bounds, fill: display === 'glass' ? 0.85 : 0.95,
    offset: new THREE.Vector3(0, display === 'glass' ? -0.35 : 0, 1.0), thickness: 2.35, gain: 0.9,
  });
  let progress = 48;
  let goal = progress;
  let direction = 1;
  let automatic = true;

  function pose() {
    pages.children.forEach((page, index) => {
      const phase = -FLIP_WIDTH + (100 / PAGE_COUNT) * (index + 1);
      const t = THREE.MathUtils.smoothstep(THREE.MathUtils.lerp(-FLIP_WIDTH, 100 + FLIP_WIDTH, progress / 100),
        phase, phase + 2 * FLIP_WIDTH);
      const uniforms = page.material.uniforms;
      uniforms.rotateAngle.value = Math.PI * t;
      uniforms.bendAngle.value = Math.PI * 0.5 * Math.sin(Math.PI * t);
      uniforms.uDirection.value = direction > 0 ? 0 : 1;
    });
    piece.dirty = true;
  }

  piece.control = (action) => {
    if (action === 'auto') {
      automatic = !automatic;
      return;
    }
    automatic = false;
    direction = action === 'next' ? 1 : -1;
    goal = THREE.MathUtils.clamp(goal + direction * 10, 4, 96);
  };
  piece.pointer = (uv, action) => {
    if (uv && action === 'tap') piece.control(uv.x >= 0.5 ? 'next' : 'previous');
  };
  piece.advance = (dt, { centered, motion }) => {
    if (!centered) return;
    if (automatic && motion) {
      goal += dt * 12 * direction;
      if (goal >= 96 || goal <= 4) {
        goal = THREE.MathUtils.clamp(goal, 4, 96);
        direction *= -1;
      }
    }
    const delta = goal - progress;
    if (Math.abs(delta) < 0.0001) return;
    progress = motion ? progress + delta * (1 - Math.exp(-dt * 13)) : goal;
    pose();
  };
  piece.state = () => ({ progress, goal, automatic });
  pose();
  return piece;
}
