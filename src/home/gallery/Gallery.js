import * as THREE from 'three';
import { blackKeyShader } from './media-key.js';
import { GalleryLayout } from './GalleryLayout.js';
import { galleryEnclosure } from './GalleryEnclosure.js';
import { PaneSurface, PaneTransmission } from './Panes.js';
import { fitProjectCorners, makeProjectCorners } from './ProjectCorners.js';
import { applyModelMapping, createMediaView } from './ProjectMapping.js';
import { loadScreenPixels, screenPixelShader } from './ScreenPixels.js';

class GallerySlot {
  constructor(gallery, mapping) {
    this.gallery = gallery;
    this.mapping = mapping;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.size = gallery.size;
    this.layerIndex = -1;
    this.inverse = new THREE.Matrix4();
    this.localRay = new THREE.Ray();
    this.point = new THREE.Vector3();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.box = new THREE.Box3();
    const { x, y, z } = this.size;
    this.camera = new THREE.OrthographicCamera(-x / 2, x / 2, y / 2, -y / 2, 0.05, z + 4);
    this.camera.position.z = z / 2 + 2;
    this.group.add(this.camera);
    this.gallery.scene.add(this.group);
  }

  add(layer) {
    this.clearLayer();
    this.layer = layer;
    if (layer.object) {
      applyModelMapping(layer, this.mapping.read('model'), this.mapping.defaults?.model);
      this.refitModel();
      layer.updatePose(0);
      const { x, y, z } = layer.modelSize;
      this.corners = makeProjectCorners();
      fitProjectCorners(this.corners, x, y, z);
      layer.pivot.add(this.corners);
      this.group.add(layer.pivot);
    } else {
      const transparent = layer.blackKey.value.x > 0 || Boolean(layer.region?.transparent);
      this.mediaView = createMediaView(this.mapping.read('media'), this.mapping.defaults?.media);
      this.mediaAppearance = { value: new THREE.Vector2(1, 1) };
      this.panelSize = { value: new THREE.Vector2() };
      this.mapWindow = { value: new THREE.Vector4() };
      const material = new THREE.MeshBasicMaterial({
        map: layer.texture, side: THREE.DoubleSide, fog: false, toneMapped: false,
        transparent, depthWrite: !transparent,
      });
      material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, this.gallery.screenPixels);
        shader.uniforms.uBlackKey = layer.blackKey;
        shader.uniforms.uMediaAppearance = this.mediaAppearance;
        shader.uniforms.uPanelSize = this.panelSize;
        shader.uniforms.uMapWindow = this.mapWindow;
        shader.vertexShader = 'uniform vec4 uMapWindow; varying vec2 vPanelUv;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
          #include <uv_vertex>
          vMapUv = vMapUv * uMapWindow.xy + uMapWindow.zw;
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
  }

  halfAngle() {
    if (!this.corners) return undefined;
    const { x, y, z } = this.corners.userData.halfSize;
    const layer = this.layer;
    if (layer.object) {
      const scale = layer.baseScale;
      return Math.atan2(x * scale + Math.abs(layer.opts.offset.x), this.gallery.radius - z * scale - layer.opts.offset.z);
    }
    const depth = this.mediaView.orientation === 'floor' ? y : z + this.mediaView.offset;
    return Math.atan2(x, this.gallery.radius - depth);
  }

  applyMediaView() {
    const view = this.mediaView;
    const texture = this.layer.texture;
    const material = this.screen.material;
    if (material.map !== texture) {
      material.map = texture;
      material.needsUpdate = true;
    }
    const source = texture.image;
    const region = this.layer.region;
    const aspect = region?.aspect ?? ((source.videoWidth || source.naturalWidth || source.width) /
      (source.videoHeight || source.naturalHeight || source.height));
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
    const spanX = region?.width ?? 1;
    const spanY = region?.height ?? 1;
    this.mapWindow.value.set(
      (view.flipX ? -cropX : cropX) * spanX, cropY * spanY,
      (region?.left ?? 0) + (view.flipX ? 1 + cropX : 1 - cropX) * spanX / 2,
      (region?.bottom ?? 0) + (1 - cropY) * spanY / 2,
    );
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

  update(dt) {
    this.updated = this.layer.needsUpdate();
    if (this.updated && this.layer.object) this.layer.updatePose(dt);
    this.layer.dirty = false;
  }

  drawSource(renderer) {
    const gain = this.layer.opts?.lightIntensity ?? 1;
    for (const { light, intensity } of this.gallery.monitorLights) light.intensity = intensity * gain;
    renderer.render(this.gallery.scene, this.camera);
  }

  coordinates(ray) {
    if (!this.group.visible) return null;
    const pose = this.mediaPivot || this.layer.pivot;
    this.localRay.copy(ray).applyMatrix4(this.inverse.copy(pose.matrixWorld).invert());
    let width, height, point;
    if (this.screen || this.layer.faceScreen) {
      ({ x: width, y: height } = this.screen ? this.screen.scale : this.layer.modelSize);
      point = this.localRay.intersectPlane(this.plane, this.point);
      if (!point || Math.abs(point.x) > width / 2 || Math.abs(point.y) > height / 2) return null;
    } else {
      const half = this.corners.userData.halfSize;
      this.box.min.copy(half).negate();
      this.box.max.copy(half);
      point = this.localRay.intersectBox(this.box, this.point);
      if (!point) return null;
      width = 2 * half.x;
      height = 2 * half.y;
    }
    const x = 0.5 + point.x / width;
    const y = 0.5 + point.y / height;
    const distance = point.applyMatrix4(pose.matrixWorld).distanceTo(ray.origin);
    return { x, y, distance, ray };
  }

  clearLayer() {
    if (!this.layer) return;
    this.group.remove(this.mediaPivot ?? this.layer.pivot);
    this.screen?.geometry.dispose();
    this.screen?.material.dispose();
    this.corners?.geometry.dispose();
    this.corners?.material.dispose();
    this.layer.dispose();
    this.layer = this.mediaPivot = this.mediaView = this.screen = this.corners = null;
    this.layerIndex = -1;
  }

  dispose() {
    this.clearLayer();
    this.group.removeFromParent();
  }
}

export class Gallery {
  constructor(floorRoughness, lighting, camera) {
    this.scene = new THREE.Scene();
    this.scene.name = 'Exhibits';
    this.screenPixels = loadScreenPixels(import.meta.env.BASE_URL, () => this.refreshScreens());
    this.enclosure = galleryEnclosure;
    this.size = new THREE.Vector3(19.35, 7.938, 7.35);
    const { centreY, centreZ, radius, rearRadius, frontRadius, halfSpan, bottom, top } = this.enclosure;
    Object.assign(this, { centreY, centreZ, radius, rearRadius });
    this.visible = new Set();
    this.presented = [];
    this.screenSpan = 1.2980769231;
    this.monitorExhibitSpan = 0.7430769231;
    this.artworkSize = this.size.clone().multiplyScalar(0.96);
    // The model fitting volume stays independent of the clearance around it.
    this.artworkSize.z = 8.3177472;
    const originalPitch = 0.7788461538;
    this.layout = new GalleryLayout(originalPitch, entry => {
      const aspect = entry.interactive ? 1.1 : (entry.preview?.width / entry.preview?.height || 16 / 9);
      const width = Math.min(this.artworkSize.y * aspect, this.artworkSize.x);
      return Math.atan2(width * 0.55, this.radius - this.artworkSize.y * 0.13);
    });
    this.panes = new PaneSurface(floorRoughness, this.layout, lighting, halfSpan);
    this.surface = this.panes.uniforms;
    this.transmission = new PaneTransmission(this.panes.pane(frontRadius, centreZ, bottom, top, true), camera);
    this.scene.add(
      this.panes.pane(rearRadius, centreZ, bottom, top, false),
      this.panes.rails(frontRadius - 0.018, centreZ, bottom, top, true),
      this.panes.rails(rearRadius - 0.018, centreZ, bottom, top, false),
    );

    // Light the desk monitor's isolated view of the same meshes.
    const monitorFill = new THREE.HemisphereLight(0xf1f4ff, 0x38445a, 1.65);
    const monitorKey = new THREE.DirectionalLight(0xffead5, 1.25);
    monitorKey.position.set(5, 12, 16);
    monitorFill.layers.set(31);
    monitorKey.layers.set(31);
    this.monitorLights = [monitorFill, monitorKey].map(light => ({ light, intensity: light.intensity }));
    this.scene.add(monitorFill, monitorKey);
  }

  createSlot(mapping) { return new GallerySlot(this, mapping); }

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

  stripParts() {
    const span = this.screenSpan;
    const exhibitHalfSpan = this.monitorExhibitSpan / 2;
    return this.presented.map(({ angle, slot }) => ({
      frame: slot.frame,
      x0: 0.5 + (angle - exhibitHalfSpan) / span,
      x1: 0.5 + (angle + exhibitHalfSpan) / span,
    }));
  }

  pick(ray) {
    let nearest = null;
    for (const { slot } of this.presented) {
      const hit = slot.frame.coordinates(ray);
      if (hit && (!nearest || hit.distance < nearest.uv.distance)) nearest = { slot, uv: hit };
    }
    return nearest;
  }

  dispose() {
    this.scene.removeFromParent();
    this.screenPixels.uRgbTexture.value.dispose();
    this.transmission.dispose();
    this.panes.dispose();
  }
}
