import * as THREE from 'three';
/** 独立离屏 2D HUD 画布 + CanvasTexture 正交叠加层（不对主 WebGL 画布调用 getContext('2d')） */
export class Overlay {
  constructor(renderer, targetCanvas) {
    this.renderer = renderer;
    this.targetCanvas = targetCanvas;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.W = 1; this.H = 1; this.ratio = 1;
    this.fontFamily = '"NotoSansSC","PingFang SC","Microsoft YaHei",sans-serif';
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
    this.camera.position.z = 1;
    this.dirty = true; this.lastDraw = 0; this.contextLost = false;
    this.texture = this.makeTexture();
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    this.scene.add(this.mesh);
    this.onLost = (e) => { if (e.preventDefault) e.preventDefault(); this.contextLost = true; };
    this.onRestored = () => { this.contextLost = false; this.texture.needsUpdate = true; };
    targetCanvas.addEventListener('webglcontextlost', this.onLost, false);
    targetCanvas.addEventListener('webglcontextrestored', this.onRestored, false);
    renderer.autoClear = false;
  }
  makeTexture() {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    return t;
  }
  resize(w, h, dpr) {
    const ratio = Math.min(dpr || 1, 1.5);
    if (w === this.W && h === this.H && ratio === this.ratio) return;
    this.W = w; this.H = h; this.ratio = ratio;
    const pw = Math.min(2048, Math.max(1, Math.round(w * ratio)));
    const ph = Math.min(2048, Math.max(1, Math.round(h * ratio)));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.texture.dispose();
      this.canvas.width = pw; this.canvas.height = ph;
      this.texture = this.makeTexture();
      this.mesh.material.map = this.texture;
      this.mesh.material.needsUpdate = true;
    }
    this.dirty = true;
  }
  setFont(family) {
    if (!family) return;
    this.fontFamily = JSON.stringify(family) + ',"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
    this.dirty = true;
  }
  begin(now) {
    if (!this.dirty && now - this.lastDraw < 33) return false;
    this.lastDraw = now; this.dirty = false;
    this.ctx.setTransform(this.canvas.width / this.W, 0, 0, this.canvas.height / this.H, 0, 0);
    this.ctx.clearRect(0, 0, this.W, this.H);
    return true;
  }
  end() { this.texture.needsUpdate = true; }
  render() { if (this.contextLost) return; this.renderer.clearDepth(); this.renderer.render(this.scene, this.camera); }
  dispose() {
    this.targetCanvas.removeEventListener('webglcontextlost', this.onLost, false);
    this.targetCanvas.removeEventListener('webglcontextrestored', this.onRestored, false);
    this.texture.dispose(); this.mesh.material.dispose(); this.mesh.geometry.dispose();
  }
}
