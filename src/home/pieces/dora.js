import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ExhibitModel } from '../gallery/ExhibitModel.js';

export async function createDora(base) {
  const { scene } = await new GLTFLoader().loadAsync(base + 'models/dora.glb');
  const piece = new ExhibitModel(scene, {
    name: "Dora's Firefly", yaw: -0.12,
  });
  let hovered = false;
  let enlarged = false;
  let angle = 0;
  let scale = 1;

  piece.pointer = (uv, action) => {
    if (action === 'tap' && piece.hit(uv)) enlarged = !enlarged;
    if (action === 'move') hovered = Boolean(piece.hit(uv));
  };
  piece.control = () => { enlarged = !enlarged; };
  piece.advance = (dt, { centered, motion }) => {
    const goal = centered && (hovered || enlarged) ? 1.10 : 1;
    const nextScale = motion ? scale + (goal - scale) * (1 - Math.exp(-dt * 9)) : goal;
    const nextAngle = centered && motion ? angle + dt * 0.12 : angle;
    if (Math.abs(nextScale - scale) > 0.0001 || nextAngle !== angle) {
      scale = nextScale;
      angle = nextAngle;
      piece.interactiveScale = scale;
      piece.interactiveYaw = angle;
      piece.dirty = true;
    }
    if (!centered) hovered = false;
  };
  piece.state = () => ({ enlarged, scale: piece.opts.scale * scale, yaw: piece.opts.yaw + angle });
  return piece;
}
