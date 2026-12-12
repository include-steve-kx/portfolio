import * as THREE from 'three';

function disposeTexture(texture) {
  if (texture.isVideoTexture) {
    const video = texture.image;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  texture.dispose();
}

export class ExhibitMedia {
  constructor(texture, { keyThreshold = 0, loadRecording = null, region = null } = {}) {
    this.loadRecording = loadRecording;
    this.blackKey = { value: new THREE.Vector2(keyThreshold, 0.012) };
    this.setTexture(texture, region);
  }

  setTexture(texture, region = null) {
    if (this.texture) this.dispose();
    this.texture = texture;
    this.region = region;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.video = texture.isVideoTexture ? texture.image : null;
    this.kind = this.video ? 'video' : 'image';
    this.dirty = true;
    this.videoVersion = texture.version;
  }

  async activateRecording(signal, onVideo, preload) {
    const texture = await this.loadRecording(signal, onVideo, preload);
    if (signal.aborted) {
      disposeTexture(texture);
      signal.throwIfAborted();
    }
    this.setTexture(texture);
    this.loadRecording = null;
  }

  needsUpdate() {
    if (!this.video) return this.dirty;
    if (!this.video.requestVideoFrameCallback) return this.dirty || !this.video.paused;
    // VideoTexture already tracks decoded frames. The monitor can reuse its revision.
    const changed = this.videoVersion !== this.texture.version;
    this.videoVersion = this.texture.version;
    return this.dirty || changed;
  }

  dispose() {
    if (!this.region) disposeTexture(this.texture);
  }
}
