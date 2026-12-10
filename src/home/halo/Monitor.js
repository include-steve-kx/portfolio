import * as THREE from 'three';

/**
 * The operator laptop's screen: the SOURCE of what the lattice plays, at full resolution and framed exactly like
 * the LEDs (only the LEDs are gridded). The viewport has the aspect of the face the content is mapped to
 * (the lattice front, or the floor for floor-oriented media), letterboxed in black on the 16:10 screen.
 *
 * Each layer draws its own source with the same blending as on the LEDs (Layer.drawSource):
 *   image / video / canvas / webcam   the picture, same contain / cover / stretch crop and flip
 *   3D model                          the model with its materials and lights, by the LEDs' front camera
 *   procedural field                  the same GLSL evaluated at continuous positions, summed front -> back
 * It redraws only when the LED frame was rebuilt (at most every other display frame).
 */
export class MonitorView {
  constructor(frame, { width = 640, height = 400 } = {}) {
    this.frame = frame;
    this.target = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType, samples: 4, depthBuffer: true, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    this.texture = this.target.texture;
    this.uniforms = { uSrcGain: { value: 0.35 } };      // exposure of summed procedural fields (1 - exp(-sum * gain))
    this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.rect = new THREE.Vector4();
    this.n = 0;
    this.pending = true;
  }

  /** Fullscreen pass over the current viewport (used by layers). */
  drawQuad(renderer, material) {
    this.quad.material = material;
    renderer.render(this.scene, this.cam);
  }

  update(renderer, changed = this.frame?.updated) {
    if (changed) this.pending = true;
    if (!this.pending || this.n++ % 2) return;
    this.pending = false;
    if (this.strip) {
      this._drawStrip(renderer);
      return true;
    }
    const layers = this.frame.layers.filter((l) => l.enabled);
    const s = this.frame.lat.box.size;
    const aspect = layers.length ? layers[layers.length - 1].sourceAspect(this.frame) : s.x / s.y;
    const W = this.target.width, H = this.target.height;
    let w = W, h = W / aspect;
    if (h > H) { h = H; w = H * aspect; }
    this.rect.set(Math.round((W - w) / 2), Math.round((H - h) / 2), Math.round(w), Math.round(h));

    const prev = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
    const prevColor = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    const t = this.target;
    t.scissorTest = false;
    t.viewport.set(0, 0, W, H);
    renderer.setRenderTarget(t);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    t.viewport.copy(this.rect);
    t.scissor.copy(this.rect);
    t.scissorTest = true;
    renderer.setRenderTarget(t);
    renderer.autoClear = false;
    if (!layers.length) this.drawQuad(renderer, this._black ??= new THREE.MeshBasicMaterial({ color: 0 }));
    for (const l of layers) {
      renderer.clearDepth();
      l.drawSource(renderer, this);
    }
    t.scissorTest = false;
    t.viewport.set(0, 0, W, H);
    renderer.autoClear = prevAuto;
    renderer.setClearColor(prevColor, prevAlpha);
    renderer.setRenderTarget(prev);
    return true;
  }

  /**
   * Arc layout: the screen has the arc's aspect and shows every project where it sits on the LEDs. `strip()` (set by
   * main.js from the carousel) returns [{ layers, x0, x1 }]: a project's layers and its left / right edge as
   * fractions of the screen width (partly off-screen at the ends). Each one draws its source into its own viewport,
   * clipped to the screen, so the monitor scrolls with the LEDs.
   */
  _drawStrip(renderer) {
    const t = this.target, W = t.width, H = t.height;
    const prev = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
    const prevColor = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    t.scissorTest = false;
    t.viewport.set(0, 0, W, H);
    renderer.setRenderTarget(t);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.autoClear = false;
    for (const p of this.strip()) {
      const x0 = Math.round(p.x0 * W), x1 = Math.round(p.x1 * W);
      const s0 = Math.max(0, x0), s1 = Math.min(W, x1);
      if (s1 <= s0) continue;
      t.viewport.set(x0, 0, x1 - x0, H);
      t.scissor.set(s0, 0, s1 - s0, H);
      t.scissorTest = true;
      renderer.setRenderTarget(t);
      for (const l of p.layers) { renderer.clearDepth(); l.drawSource(renderer, this); }
    }
    t.scissorTest = false;
    t.viewport.set(0, 0, W, H);
    renderer.autoClear = prevAuto;
    renderer.setClearColor(prevColor, prevAlpha);
    renderer.setRenderTarget(prev);
  }

  /** Material for the screen mesh (glTF UVs have v pointing down, so the texture is flipped). The source is
   *  clipped at white like a real panel, so emissive models or hot video do not turn the laptop into a lamp. */
  screenMaterial(brightness = 1.4) {
    const t = this.texture;
    t.repeat.set(1, -1);
    t.offset.set(0, 1);
    const m = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(brightness, brightness, brightness) });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
        'vec4 sampledDiffuseColor = texture2D( map, vMapUv ); diffuseColor *= vec4( min( sampledDiffuseColor.rgb, vec3( 1.0 ) ), sampledDiffuseColor.a );');
    };
    m.customProgramCacheKey = () => 'laptop-screen-clip';
    return m;
  }
}
