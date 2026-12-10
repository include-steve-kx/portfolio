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
  constructor(texture, { keyThreshold = 0, loadRecording = null } = {}) {
    this.loadRecording = loadRecording;
    this.blackKey = { value: new THREE.Vector2(keyThreshold, 0.012) };
    this.setTexture(texture);
  }

  setTexture(texture) {
    if (this.texture) this.dispose();
    this.texture = texture;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.video = texture.isVideoTexture ? texture.image : null;
    this.kind = this.video ? 'video' : 'image';
    this.dirty = true;
    if (this.video?.requestVideoFrameCallback) {
      const decoded = () => {
        this.dirty = true;
        this.callback = this.video.requestVideoFrameCallback(decoded);
      };
      this.callback = this.video.requestVideoFrameCallback(decoded);
    }
  }

  async activateRecording(signal, onVideo) {
    const texture = await this.loadRecording(signal, onVideo);
    if (signal.aborted) {
      disposeTexture(texture);
      signal.throwIfAborted();
    }
    this.setTexture(texture);
    this.loadRecording = null;
  }

  needsUpdate() { return this.dirty || Boolean(this.video && !this.callback && !this.video.paused); }

  dispose() {
    if (this.callback) {
      this.video.cancelVideoFrameCallback(this.callback);
      this.callback = null;
    }
    disposeTexture(this.texture);
  }
}
