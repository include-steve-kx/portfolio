import * as THREE from 'three';
import { bendComicPages, vsComicBookSource, fsComicBookSource } from '../../pages/comicBook/shader.js';
import { remapCurveEaseOut2 } from '../../mathUtils.js';
import { ExhibitModel } from '../gallery/ExhibitModel.js';

const PAGE_COUNT = 10;
const galleryComicFragment = 'uniform float uExhibitLight;\n' + fsComicBookSource
  .replace('vec4(col, 1.)', 'vec4(col * uExhibitLight, 1.)');

export async function createComic(base) {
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
  const segments = 10;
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
      uExhibitLight: { value: 1 },
    };
    pages.add(new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader: vsComicBookSource, fragmentShader: galleryComicFragment, uniforms, side: THREE.DoubleSide,
    })));
  }
  // Shader bending can put pages on either side of the spine. The undeformed
  // vertices only occupy one side, so fit against the whole open book.
  const bounds = new THREE.Box3(new THREE.Vector3(-1.05, -0.58, -0.46), new THREE.Vector3(1.05, 0.8, 1.03));
  const piece = new ExhibitModel(book, {
    name: 'GLSL Comic Book', bounds,
    offset: new THREE.Vector3(0, -0.12, 0),
  });
  let progress = 0;
  let goal = progress;
  let direction = 1;
  let automatic = true;

  function pose() {
    for (const page of pages.children) page.material.uniforms.uDirection.value = direction > 0 ? 0 : 1;
    bendComicPages(pages.children, remapCurveEaseOut2(progress, 0, 100, 0, 100));
    piece.dirty = true;
  }

  piece.control = (action) => {
    if (action === 'auto') {
      automatic = !automatic;
      return;
    }
    automatic = false;
    direction = action === 'next' ? 1 : -1;
    goal = THREE.MathUtils.clamp(goal + direction * 10, 0, 100);
  };
  piece.pointer = (uv, action) => {
    if (uv && action === 'tap') piece.control(uv.x >= 0.5 ? 'next' : 'previous');
  };
  piece.advance = (dt, { centered, motion }) => {
    if (!centered) return;
    if (automatic && motion) {
      goal += dt * 12 * direction;
      if (goal >= 100 || goal <= 0) {
        goal = THREE.MathUtils.clamp(goal, 0, 100);
        direction *= -1;
      }
    }
    const delta = goal - progress;
    if (Math.abs(delta) < 0.0001) return;
    progress = motion ? progress + delta * (1 - Math.exp(-dt * 13)) : goal;
    pose();
  };
  piece.state = () => ({ progress, goal, automatic, pages: pages.children.length });
  pose();
  return piece;
}
