import * as THREE from 'three';
import { blackKeyShader } from './media-key.js';
import { GlassLayout } from './GlassLayout.js';
import { fitProjectCorners, makeProjectCorners } from './ProjectCorners.js';
import { loadScreenPixels, screenPixelShader } from './ScreenPixels.js';

const wallVertex = /* glsl */`
varying vec2 vUv;
varying vec3 vPosition;
varying vec3 vNormal;

void main() {
  vUv = uv;
  vPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPosition, 1.0);
}`;

const wallFragment = /* glsl */`
uniform sampler2D uRoughness;
uniform sampler2D uPalette;
uniform float uFront;
uniform float uPaletteCount, uRailStart, uArcSpan, uRailStrength;
uniform float uStopAngles[5];
uniform float uRailWidth, uSeams, uFrontOpacity, uRearOpacity, uReflection, uRoughnessBias;
uniform float uTextureScale, uStains, uSmudges, uGrain, uSmudgeSoftness;
uniform vec3 uTint;
varying vec2 vUv;
varying vec3 vPosition;
varying vec3 vNormal;

void main() {
  float facing = abs(dot(normalize(cameraPosition - vPosition), normalize(vNormal)));
  vec2 texUv = (vUv - 0.5) * vec2(1.08, 0.66) * uTextureScale + vec2(0.5, 0.61 + uFront * 0.24);
  vec4 surface = texture2D(uRoughness, texUv);
  vec2 wipeUv = texUv * vec2(1.42, 0.76) + vec2(0.11 + 0.14 * texUv.y * texUv.y, 0.58);
  float wipe = texture2D(uRoughness, wipeUv, uSmudgeSoftness).b;
  float stain = smoothstep(0.05, 0.45, surface.r) * uStains;
  float smear = smoothstep(0.17, 0.57, wipe) * uSmudges;
  float grain = smoothstep(0.48, 0.95, surface.a) * uGrain;
  float grazing = 1.0 - facing;
  float gloss = pow(grazing, mix(3.8, 1.9, clamp(surface.g + uRoughnessBias, 0.0, 1.0)));
  float edgeReflection = gloss * uReflection;
  float marks = (stain * 0.11 + smear * 0.12 + grain * 0.032) * (0.6 + 1.4 * grazing);

  float seamDistance = abs(fract(vUv.x * 4.0 + uFront * 0.18) - 0.5);
  float seamWidth = max(fwidth(seamDistance) * 1.6, mix(0.002, 0.004, uFront));
  float seam = (1.0 - smoothstep(0.0, seamWidth, seamDistance)) * uSeams;
  float edge = min(vUv.y, 1.0 - vUv.y);
  float rimWidth = max(fwidth(edge) * 1.6, mix(0.004, 0.010, uFront) * uRailWidth);
  float rim = 1.0 - smoothstep(0.0, rimWidth, edge);
  float theta = (vUv.x * 2.0 - 1.0) * uArcSpan;
  float project = uRailStart;
  for (int i = 0; i < 4; i++) project += smoothstep(uStopAngles[i], uStopAngles[i + 1], theta);
  vec3 rail = texture2D(uPalette, vec2((project + 0.5) / uPaletteCount, 0.5)).rgb;
  vec3 glint = mix(vec3(0.23, 0.33, 0.37), rail, 0.24);
  vec3 glass = mix(uTint * 0.55, glint, clamp(0.76 * edgeReflection + marks * 2.3 + seam * 0.35, 0.0, 1.0));
  glass = mix(glass, rail * uRailStrength, rim * smoothstep(0.0, 0.22, uRailStrength));
  float alpha = mix(uRearOpacity, uFrontOpacity, uFront) + marks;
  alpha += edgeReflection * 0.18 + rim * smoothstep(0.0, 0.22, uRailStrength) * mix(0.34, 0.64, uFront)
    + seam * mix(0.07, 0.18, uFront);
  gl_FragColor = vec4(glass, min(alpha, 0.73));
}`;

function makeWall(radius, centreZ, thetaLimit, bottom, top, front, uniforms) {
  const geometry = new THREE.PlaneGeometry(1, 1, 144, 1);
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const theta = (uv.getX(i) * 2 - 1) * thetaLimit;
    const y = THREE.MathUtils.lerp(bottom, top, uv.getY(i));
    position.setXYZ(i, radius * Math.sin(theta), y, centreZ - radius * Math.cos(theta));
    normal.setXYZ(i, -Math.sin(theta), 0, Math.cos(theta));
  }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uFront: { value: Number(front) } },
    vertexShader: wallVertex,
    fragmentShader: wallFragment,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = front ? 'Front glass wall' : 'Rear glass wall';
  mesh.renderOrder = front ? 3 : -1;
  return mesh;
}

class GlassSlot {
  constructor(gallery) {
    this.gallery = gallery;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.size = gallery.size;
    this.layers = [this];
    this.enabled = true;
    this.layerIndex = -1;
    const { x, y, z } = this.size;
    this.camera = new THREE.OrthographicCamera(-x / 2, x / 2, y / 2, -y / 2, 0.05, z + 4);
    this.camera.position.z = z / 2 + 2;
    this.group.add(this.camera);
    this.gallery.scene.add(this.group);
  }

  add(layer) {
    this.layer = layer;
    if (layer.object) {
      layer.opts.offset.z = 0;
      layer.object.traverse(object => {
        if (!object.material) return;
        for (const material of [].concat(object.material)) material.fog = false;
      });
      layer.opts.fill = 1;
      this.refitModel();
      layer.updatePose(0);
      const { x, y, z } = layer.modelSize;
      this.corners = makeProjectCorners();
      fitProjectCorners(this.corners, x, y, z);
      layer.pivot.add(this.corners);
      this.group.add(layer.pivot);
    } else {
      const keyed = layer.blackKey.value.x > 0;
      this.mediaView = { fit: 'contain', orientation: 'front', offset: 0, scale: 1, flipX: false, gamma: 1, intensity: 1 };
      this.mediaAppearance = { value: new THREE.Vector2(1, 1) };
      this.panelSize = { value: new THREE.Vector2() };
      const material = new THREE.MeshBasicMaterial({
        map: layer.texture, side: THREE.DoubleSide, fog: false, toneMapped: false,
        transparent: keyed, depthWrite: !keyed,
      });
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, this.gallery.screenPixels);
        shader.uniforms.uBlackKey = layer.blackKey;
        shader.uniforms.uMediaAppearance = this.mediaAppearance;
        shader.uniforms.uPanelSize = this.panelSize;
        shader.vertexShader = 'varying vec2 vPanelUv;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
          #include <uv_vertex>
          vPanelUv = uv;
        `);
        shader.fragmentShader = 'uniform vec2 uBlackKey, uMediaAppearance;\n' + blackKeyShader + screenPixelShader +
          shader.fragmentShader.replace('#include <map_fragment>', `
            #include <map_fragment>
            diffuseColor.a *= blackKeyOpacity(mediaKeyToSrgb(diffuseColor.rgb), uBlackKey);
            if (diffuseColor.a <= 0.001) discard;
            diffuseColor.rgb = pow(max(diffuseColor.rgb, 0.0), vec3(uMediaAppearance.x)) * uMediaAppearance.y * screenPixels();
          `);
      };
      this.screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
      this.corners = makeProjectCorners();
      this.mediaPivot = new THREE.Group();
      this.mediaPivot.add(this.screen, this.corners);
      this.group.add(this.mediaPivot);
      this.applyMediaView();
    }
    return layer;
  }

  refitModel() {
    this.layer.fitToBox(this.gallery.artworkSize);
    this.layer.dirty = true;
  }

  halfAngle() {
    if (!this.corners) return undefined;
    const { x, y, z } = this.corners.userData.halfSize;
    const layer = this.layer;
    if (layer.object) {
      const scale = (Math.abs(layer.opts.spin) > 1e-4 ? layer.fitScaleSpin : layer.fitScale) * layer.opts.scale;
      return Math.atan2(x * scale + Math.abs(layer.opts.offset.x), this.gallery.radius - z * scale - layer.opts.offset.z);
    }
    const depth = this.mediaView.orientation === 'floor' ? y : z + this.mediaView.offset;
    return Math.atan2(x, this.gallery.radius - depth);
  }

  applyMediaView() {
    const view = this.mediaView;
    const texture = this.layer.texture;
    const source = texture.image;
    const aspect = (source.videoWidth || source.naturalWidth || source.width) /
      (source.videoHeight || source.naturalHeight || source.height);
    const { x, y, z } = this.gallery.artworkSize;
    const floor = view.orientation === 'floor';
    let height = floor ? z : y;
    let width = x;
    let cropX = 1, cropY = 1;
    if (view.fit === 'contain') {
      height = Math.min(height, width / aspect);
      width = height * aspect;
    } else if (view.fit === 'cover') {
      cropX = Math.min(1, width / (height * aspect));
      cropY = Math.min(1, height * aspect / width);
    }
    texture.repeat.set(view.flipX ? -cropX : cropX, cropY);
    texture.offset.set(view.flipX ? (1 + cropX) / 2 : (1 - cropX) / 2, (1 - cropY) / 2);
    this.mediaAppearance.value.set(view.gamma, view.intensity);
    this.mediaPivot.rotation.x = floor ? -Math.PI / 2 : 0;
    this.mediaPivot.position.set(0, floor ? -y * 0.3 + view.offset : 0, floor ? 0 : view.offset);
    this.screen.scale.set(width * view.scale, height * view.scale, 1);
    this.panelSize.value.set(this.screen.scale.x, this.screen.scale.y);
    fitProjectCorners(this.corners, this.screen.scale.x, this.screen.scale.y);
    this.layer.dirty = true;
  }

  position(theta, layerIndex, view) {
    const { radius, centreY, centreZ } = this.gallery;
    this.group.visible = true;
    this.group.position.set(radius * Math.sin(theta), centreY, centreZ - radius * Math.cos(theta));
    this.group.rotation.y = -theta;
    if (this.layer.faceScreen) {
      const facing = this.layer.pivot.quaternion.copy(this.group.quaternion).invert().multiply(view.quaternion);
      this.camera.quaternion.copy(facing);
      this.camera.position.set(0, 0, this.size.z / 2 + 2).applyQuaternion(facing);
    } else if (this.layer.object) {
      this.camera.quaternion.identity();
      this.camera.position.set(0, 0, this.size.z / 2 + 2);
    }
    if (this.layerIndex !== layerIndex) {
      this.layerIndex = layerIndex;
      this.group.traverse(object => {
        object.layers.set(0);
        object.layers.enable(layerIndex);
      });
      this.camera.layers.set(layerIndex);
      this.camera.layers.enable(31);
    }
    this.group.updateMatrixWorld(true);
  }

  render(renderer, dt) {
    this.updated = this.layer.needsUpdate();
    if (this.updated && this.layer.object) this.layer.updatePose(dt);
    this.layer.dirty = false;
  }

  drawSource(renderer) {
    renderer.render(this.gallery.scene, this.camera);
  }

  coordinates(ray) {
    if (!this.group.visible) return null;
    const pose = this.mediaPivot || this.group;
    const localRay = ray.clone().applyMatrix4(new THREE.Matrix4().copy(pose.matrixWorld).invert());
    const point = localRay.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
    if (!point) return null;
    if (this.screen) {
      const { x, y } = this.screen.scale;
      if (Math.abs(point.x) > x / 2 || Math.abs(point.y) > y / 2) return null;
    }
    const x = 0.5 + point.x / this.size.x;
    const y = 0.5 + point.y / this.size.y;
    return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y, ray } : null;
  }

  dispose() {
    this.group.removeFromParent();
    this.screen?.geometry.dispose();
    this.screen?.material.dispose();
    this.corners?.geometry.dispose();
    this.corners?.material.dispose();
    this.layer?.dispose();
  }
}

export class GlassGallery {
  constructor(lattice, floorRoughness, lighting) {
    const { arc, flat } = lattice;
    this.scene = new THREE.Scene();
    this.scene.name = 'Glass exhibits';
    this.screenPixels = loadScreenPixels(import.meta.env.BASE_URL, () => this.refreshScreens());
    this.size = flat.box.size.clone();
    this.size.y *= 1.08;
    this.centreY = flat.box.center.y + 0.25;
    this.centreZ = -arc.cy;
    this.radius = arc.r0 + this.size.z * 0.48;
    this.visible = new Set();
    this.presented = [];
    const span = arc.center * arc.dTheta * 1.15;
    const bottom = this.centreY - this.size.y / 2 - 0.35;
    const top = this.centreY + this.size.y / 2 + 0.35;
    const front = arc.r0 - 1.05;
    const rear = arc.r0 + this.size.z + 1.35;
    this.artworkSize = this.size.clone().multiplyScalar(0.96);
    this.artworkSize.z = 2 * Math.min(this.radius - front, rear - this.radius) - 0.11 * this.artworkSize.y;
    const originalPitch = (arc.slotCols + arc.slotGap) * arc.dTheta;
    this.layout = new GlassLayout(originalPitch, entry => {
      const aspect = entry.interactive ? 1.1 : (entry.preview?.width / entry.preview?.height || 16 / 9);
      const width = Math.min(this.artworkSize.y * aspect, this.artworkSize.x);
      return Math.atan2(width * 0.55, this.radius - this.artworkSize.y * 0.13);
    });
    this.surface = {
      uRoughness: { value: floorRoughness },
      uPalette: lighting.palette, uPaletteCount: lighting.count,
      uStopAngles: { value: this.layout.angles }, uRailStart: { value: 0 }, uArcSpan: { value: span },
      uRailStrength: { value: 1.22 }, uRailWidth: { value: 1 }, uSeams: { value: 0.88 },
      uFrontOpacity: { value: 0.014 }, uRearOpacity: { value: 0.069 },
      uReflection: { value: 0.92 }, uRoughnessBias: { value: 0.10 }, uTint: { value: new THREE.Color('#648894') },
      uTextureScale: { value: 1.0 }, uStains: { value: 0.40 }, uSmudges: { value: 0.31 },
      uGrain: { value: 0.18 }, uSmudgeSoftness: { value: 0.65 },
    };
    this.walls = [
      makeWall(front, this.centreZ, span, bottom - 0.14, top + 0.24, true, this.surface),
      makeWall(rear, this.centreZ, span, bottom + 0.22, top - 0.35, false, this.surface),
    ];
    this.scene.add(...this.walls);

    // Light the desk monitor's isolated view of the same meshes.
    const monitorFill = new THREE.HemisphereLight(0xf1f4ff, 0x38445a, 1.65);
    const monitorKey = new THREE.DirectionalLight(0xffead5, 1.25);
    monitorKey.position.set(5, 12, 16);
    monitorFill.layers.set(31);
    monitorKey.layers.set(31);
    this.scene.add(monitorFill, monitorKey);
  }

  createSlot() { return new GlassSlot(this); }

  refreshScreens() {
    for (const frame of this.visible) if (frame.mediaView) frame.layer.dirty = true;
  }

  present(carousel, view, dt) {
    this.layout.update(carousel, dt);
    this.surface.uRailStart.value = this.layout.base - 2;
    const shown = new Set();
    this.presented.length = 0;
    const positions = carousel.visiblePositions();
    for (const { offset, slot } of positions) {
      if (shown.has(slot.frame)) continue;
      if (positions.some(other => other.slot === slot && Math.abs(other.offset) < Math.abs(offset))) continue;
      const angle = this.layout.angle(offset);
      slot.frame.position(angle, shown.size + 1, view);
      shown.add(slot.frame);
      this.presented.push({ angle, slot, offset });
    }
    for (const frame of this.visible) {
      if (!shown.has(frame)) frame.group.visible = false;
    }
    this.visible = shown;
  }

  stripParts(lattice) {
    const { arc, nx } = lattice;
    const half = lattice.flat.nx / 2;
    return this.presented.map(({ angle, slot }) => {
      const centre = arc.center + angle / arc.dTheta + 0.5;
      return { layers: slot.frame.layers, x0: (centre - half) / nx, x1: (centre + half) / nx };
    });
  }

  dispose() {
    this.scene.removeFromParent();
    this.screenPixels.uRgbTexture.value.dispose();
    for (const wall of this.walls) {
      wall.geometry.dispose();
      wall.material.dispose();
    }
  }
}
