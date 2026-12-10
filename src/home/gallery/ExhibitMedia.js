import * as THREE from 'three';

export class ExhibitMedia {
  constructor(texture, keyThreshold = 0) {
    this.texture = texture;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.video = texture.isVideoTexture ? texture.image : null;
    this.kind = this.video ? 'video' : 'image';
    this.blackKey = { value: new THREE.Vector2(this.video ? keyThreshold : 0, 0.012) };
    this.dirty = true;
    if (this.video?.requestVideoFrameCallback) {
      const decoded = () => {
        this.dirty = true;
        this.callback = this.video.requestVideoFrameCallback(decoded);
      };
      this.callback = this.video.requestVideoFrameCallback(decoded);
    }
  }

  needsUpdate() { return this.dirty || Boolean(this.video && !this.callback && !this.video.paused); }

  dispose() {
    if (this.video) {
      if (this.callback) this.video.cancelVideoFrameCallback(this.callback);
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.load();
    }
    this.texture.dispose();
  }
}
