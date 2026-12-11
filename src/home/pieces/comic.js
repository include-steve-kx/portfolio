import * as THREE from 'three';
import { bendComicPages, vsComicBookSource, fsComicBookSource } from '../../pages/comicBook/shader.js';
import { remapCurveEaseOut2 } from '../../mathUtils.js';
import { ExhibitModel } from '../gallery/ExhibitModel.js';
import pageSheetUrl from './comic-pages.webp';

const PAGE_COUNT = 10;
const SHEET_COLUMNS = 5;
const SHEET_ROWS = 4;
const GUTTER = 8;
const galleryComicFragment = 'uniform float uExhibitLight; uniform vec4 uFrontPage, uBackPage;\n' + fsComicBookSource
  .replace('texture2D(comicTextureFront, uv)', 'texture2D(comicTextureFront, uFrontPage.xy + uv * uFrontPage.zw)')
  .replace('texture2D(comicTextureBack, uv)', 'texture2D(comicTextureBack, uBackPage.xy + uv * uBackPage.zw)')
  .replace('vec4(col, 1.)', 'vec4(col * uExhibitLight, 1.)');

export async function createComic() {
  const image = await new THREE.TextureLoader().loadAsync(pageSheetUrl);
  image.colorSpace = THREE.SRGBColorSpace;
  const { width, height } = image.image;
  const cellWidth = width / SHEET_COLUMNS;
  const cellHeight = height / SHEET_ROWS;
  const region = index => new THREE.Vector4(
    (index % SHEET_COLUMNS * cellWidth + GUTTER) / width,
    1 - ((Math.floor(index / SHEET_COLUMNS) + 1) * cellHeight - GUTTER) / height,
    (cellWidth - 2 * GUTTER) / width,
    (cellHeight - 2 * GUTTER) / height,
  );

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
      comicTextureFront: { value: image },
      comicTextureBack: { value: image },
      uFrontPage: { value: region(2 * i) },
      uBackPage: { value: region(2 * i + 1) },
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
  piece.advance = (dt, { motion }) => {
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
