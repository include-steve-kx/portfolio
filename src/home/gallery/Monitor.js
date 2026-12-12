import * as THREE from 'three';

// Render the same native exhibits into the desk monitor's curved-room view.
export class MonitorView {
  constructor(width, height) {
    this.target = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType, samples: 2, depthBuffer: true, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    this.texture = this.target.texture;
    this.clearColor = new THREE.Color();
    this.lastDraw = -Infinity;
    this.pending = true;
  }

  update(renderer, changed, getStrip, time, reflectionDue) {
    this.pending ||= changed;
    const age = time - this.lastDraw;
    // Give the reflection and monitor separate frames when there is room to do so.
    if (!this.pending || age < 32 || (reflectionDue && age < 44)) return false;
    this.lastDraw = time;
    this.pending = false;
    const t = this.target, W = t.width, H = t.height;
    const prev = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
    const prevColor = renderer.getClearColor(this.clearColor), prevAlpha = renderer.getClearAlpha();
    t.scissorTest = false;
    t.viewport.set(0, 0, W, H);
    renderer.setRenderTarget(t);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.autoClear = false;
    for (const p of getStrip()) {
      const x0 = Math.round(p.x0 * W), x1 = Math.round(p.x1 * W);
      const s0 = Math.max(0, x0), s1 = Math.min(W, x1);
      if (s1 <= s0) continue;
      t.viewport.set(x0, 0, x1 - x0, H);
      t.scissor.set(s0, 0, s1 - s0, H);
      t.scissorTest = true;
      renderer.setRenderTarget(t);
      renderer.clearDepth();
      p.frame.drawSource(renderer);
    }
    t.scissorTest = false;
    t.viewport.set(0, 0, W, H);
    renderer.autoClear = prevAuto;
    renderer.setClearColor(prevColor, prevAlpha);
    renderer.setRenderTarget(prev);
    return true;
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
