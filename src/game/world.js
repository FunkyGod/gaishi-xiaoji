import * as THREE from 'three';
import { BUG_DEFS, FIELD, FURY_COST, PLANT_DEFS } from './config.js';
import { buildEnvironment } from './environment.js';
import { EffectsSystem } from './effects.js';
import { createBugModel } from './bug-models.js';
import {
  createChicken,
  createPlant,
  getGlowTexture,
  getShadowTexture,
} from './models.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _ray = new THREE.Raycaster();

const BUG_BURST = {
  aphid: { colors: [0xb9f25c, 0xe8ff9c, 0x7bd44a, 0xfff5d8], ring: 0xd6ff7a, size: 1.05 },
  beetle: { colors: [0xff6b4a, 0xffb07a, 0xe23c2c, 0xfff0d8], ring: 0xff8a5c, size: 1.25 },
  locust: { colors: [0xe7ef6e, 0xfff6a0, 0x9bb83a, 0xfff5d8], ring: 0xf1ef78, size: 1.15 },
  moth: { colors: [0xffd35c, 0xfff3b0, 0xff9d2e, 0xfffdf0], ring: 0xffdc6b, size: 1.4 },
  king: { colors: [0xb078ff, 0xff5d8e, 0x6c3bff, 0xffe3a0], ring: 0xd07dff, size: 2.15 },
};

const RING_COLORS = {
  aphid: 0xff7a45,
  beetle: 0xff5a3c,
  locust: 0xffb13d,
  moth: 0xffd34d,
  king: 0xff2f52,
};

function makeAlertTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  // 红色圆角菱形底
  g.save();
  g.translate(48, 48);
  g.rotate(Math.PI / 4);
  g.fillStyle = '#ff3b3b';
  g.strokeStyle = '#fff7e8';
  g.lineWidth = 5;
  const r = 23;
  g.beginPath();
  g.moveTo(-r + 7, -r);
  g.lineTo(r - 7, -r);
  g.quadraticCurveTo(r, -r, r, -r + 7);
  g.lineTo(r, r - 7);
  g.quadraticCurveTo(r, r, r - 7, r);
  g.lineTo(-r + 7, r);
  g.quadraticCurveTo(-r, r, -r, r - 7);
  g.lineTo(-r, -r + 7);
  g.quadraticCurveTo(-r, -r, -r + 7, -r);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  g.fillStyle = '#fff7e8';
  g.font = '900 58px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('!', 48, 51);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLandingTexture(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const cx = 64;
  const cy = 64;
  g.strokeStyle = '#ffffff';
  g.fillStyle = '#ffffff';
  g.lineCap = 'round';
  g.save();
  g.shadowColor = 'rgba(4, 24, 18, 0.95)';
  g.shadowBlur = 6;
  g.shadowOffsetY = 1;
  // 外圈分段虚线
  const R = 54;
  g.lineWidth = 7;
  const segs = kind === 'king' ? 8 : 12;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2 + 0.08;
    const a1 = ((i + 1) / segs) * Math.PI * 2 - 0.1;
    g.beginPath();
    g.arc(cx, cy, R, a0, a1);
    g.stroke();
  }
  // 内圈细环
  g.lineWidth = 2.2;
  g.globalAlpha = 0.75;
  g.beginPath();
  g.arc(cx, cy, 39, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
  if (kind === 'king') {
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, 45, 0, Math.PI * 2);
    g.stroke();
  }
  // 中心图标：对应植物
  if (kind === 'orchid') {
    // 六瓣星花
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, -15, 5.5, 13, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.globalCompositeOperation = 'destination-out';
    g.shadowBlur = 0;
    g.beginPath();
    g.arc(cx, cy, 4.5, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.shadowBlur = 6;
  } else if (kind === 'fruit') {
    g.beginPath();
    g.arc(cx, cy + 3, 16, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(cx + 8, cy - 16, 8, 4.5, -0.6, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.shadowBlur = 0;
    g.beginPath();
    g.arc(cx - 5, cy - 2, 3.2, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.shadowBlur = 6;
  } else if (kind === 'vine') {
    // 心形叶 + 短藤
    g.beginPath();
    g.moveTo(cx, cy + 17);
    g.bezierCurveTo(cx - 24, cy - 1, cx - 12, cy - 20, cx, cy - 8);
    g.bezierCurveTo(cx + 12, cy - 20, cx + 24, cy - 1, cx, cy + 17);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.shadowBlur = 0;
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(cx, cy - 8);
    g.lineTo(cx, cy + 15);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
    g.shadowBlur = 6;
  } else if (kind === 'sun') {
    // 金阳花：八瓣小花盘
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, -16, 5.2, 11, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.globalCompositeOperation = 'destination-out';
    g.shadowBlur = 0;
    g.beginPath();
    g.arc(cx, cy, 6.2, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.shadowBlur = 6;
  } else if (kind === 'peach') {
    // 蜜光桃：圆桃 + 叶 + 中缝
    g.beginPath();
    g.arc(cx - 2, cy + 2, 16, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(cx + 14, cy - 13, 8.5, 4.5, -0.55, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.shadowBlur = 0;
    g.lineWidth = 2.8;
    g.beginPath();
    g.arc(cx - 8, cy + 2, 14, -1.05, 1.05);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
    g.shadowBlur = 6;
  } else {
    // 虫王：菱形 + 感叹号
    g.save();
    g.translate(cx, cy);
    g.rotate(Math.PI / 4);
    g.fillRect(-15, -15, 30, 30);
    g.restore();
    g.globalCompositeOperation = 'destination-out';
    g.shadowBlur = 0;
    g.beginPath();
    g.arc(cx, cy - 6, 3.6, 0, Math.PI * 2);
    g.fill();
    g.fillRect(cx - 3.2, cy + 0, 6.4, 11);
    g.globalCompositeOperation = 'source-over';
    g.shadowBlur = 6;
  }
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeGroundRingTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = '#ffffff';
  g.lineCap = 'round';
  // 外圈柔光环
  g.save();
  g.shadowColor = 'rgba(255,255,255,0.9)';
  g.shadowBlur = 6;
  g.lineWidth = 9;
  g.beginPath();
  g.arc(64, 64, 44, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  // 内圈细虚弧（帮助在草地上读出虫体位置）
  g.globalAlpha = 0.55;
  g.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a0 = (i / 4) * Math.PI * 2 + 0.25;
    g.beginPath();
    g.arc(64, 64, 31, a0, a0 + 0.85);
    g.stroke();
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class GameWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.width = 1;
    this.height = 1;
    this.clock = 0;
    this.animT = 0;
    this.shake = 0;
    this.bugs = new Map();
    this.furyParticleAcc = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffd9b8, 46, 95);

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 140);
    this.cameraBase = new THREE.Vector3(0, 10.9, 16.4);
    this.cameraTarget = new THREE.Vector3(0, 0.5, 1.1);
    this.camera.position.copy(this.cameraBase);
    this.camera.lookAt(this.cameraTarget);

    // ---------- 灯光 ----------
    const hemi = new THREE.HemisphereLight(0xfff3df, 0x4f8f5e, 1.55);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe0b0, 2.55);
    sun.position.set(-6.5, 12.5, 8.5);
    sun.target.position.set(0, 0, 0.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -6.2;
    sun.shadow.camera.right = 6.2;
    sun.shadow.camera.top = 6.2;
    sun.shadow.camera.bottom = -6.2;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 36;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);
    this.scene.add(sun.target);

    const fill = new THREE.DirectionalLight(0x9fc4ff, 0.6);
    fill.position.set(7, 6, 2);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffb36b, 0.45);
    rim.position.set(-1, 5, -8);
    this.scene.add(rim);

    // ---------- 环境 ----------
    this.environment = buildEnvironment(this.scene);

    // ---------- 三株珍植 ----------
    this.plantModels = [];
    this.plantRings = [];
    this.plantAlerts = [];
    const alertTex = makeAlertTexture();
    PLANT_DEFS.forEach((def, i) => {
      const model = createPlant(def.id);
      model.group.position.set(def.x, 0, def.z);
      model.group.scale.setScalar(1.22);
      this.scene.add(model.group);
      this.plantModels.push(model);

      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(def.accent),
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.86, 40), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(def.x, 0.028, def.z);
      ring.scale.setScalar(1.22);
      this.scene.add(ring);
      this.plantRings.push({ mesh: ring, mat: ringMat, phase: i * 1.7 });

      const alert = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: alertTex, transparent: true, depthWrite: false, depthTest: false })
      );
      alert.position.set(def.x, 2.5, def.z);
      alert.scale.setScalar(0.46);
      alert.visible = false;
      alert.renderOrder = 9;
      this.scene.add(alert);
      this.plantAlerts.push(alert);
    });

    // ---------- 盖世小鸡 ----------
    this.chicken = createChicken();
    this.chicken.group.scale.setScalar(1.13);
    this.scene.add(this.chicken.group);

    this.chickenShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 })
    );
    this.chickenShadow.rotation.x = -Math.PI / 2;
    this.chickenShadow.scale.set(1.35, 1.25, 1);
    this.chickenShadow.position.y = 0.026;
    this.chickenShadow.renderOrder = 1;
    this.scene.add(this.chickenShadow);

    // 满槽光环
    this.auraSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: 0xffd45c,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    this.auraSprite.scale.setScalar(2.4);
    this.auraSprite.visible = false;
    this.scene.add(this.auraSprite);

    this.auraRingMat = new THREE.MeshBasicMaterial({
      color: 0xffdc6a,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.auraRing = new THREE.Mesh(new THREE.RingGeometry(0.84, 0.96, 44), this.auraRingMat);
    this.auraRing.rotation.x = -Math.PI / 2;
    this.auraRing.position.y = 0.04;
    this.auraRing.visible = false;
    this.scene.add(this.auraRing);

    // 金翅旋风
    this.furyGroup = new THREE.Group();
    this.furyGroup.visible = false;
    this.scene.add(this.furyGroup);
    const furyMat = new THREE.MeshBasicMaterial({
      color: 0xffd45c,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.furyMat = furyMat;
    const ringDefs = [
      { r: 1.25, t: 0.045, rx: Math.PI / 2, rz: 0.1 },
      { r: 1.0, t: 0.04, rx: 1.1, rz: 0.6 },
      { r: 0.78, t: 0.04, rx: 0.7, rz: -0.7 },
    ];
    this.furyRings = ringDefs.map((d) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(d.r, d.t, 6, 44), furyMat);
      m.rotation.set(d.rx, 0, d.rz);
      this.furyGroup.add(m);
      return m;
    });
    const furyGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: 0xffe28a,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    furyGlow.scale.setScalar(4.2);
    this.furyGroup.add(furyGlow);
    this.furyGlow = furyGlow;

    // ---------- 预警落点标记（虚线环 + 目标植物图标） ----------
    this.landingTextures = {
      orchid: makeLandingTexture('orchid'),
      fruit: makeLandingTexture('fruit'),
      vine: makeLandingTexture('vine'),
      sun: makeLandingTexture('sun'),
      peach: makeLandingTexture('peach'),
      king: makeLandingTexture('king'),
    };
    this.markerPool = [];
    const markerGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.landingTextures.orchid,
        color: 0x8a7bff,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(markerGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.055;
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.scene.add(mesh);
      this.markerPool.push({ mesh, mat });
    }

    // ---------- 已落地虫子的地面状态环（爬行=目标植物色，啃咬=红色脉冲） ----------
    this.groundRingTex = makeGroundRingTexture();
    this.groundRings = [];
    const groundGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 30; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.groundRingTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(groundGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.042;
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.groundRings.push({ mesh, mat });
    }
    this.readyParticleAcc = 0;

    // ---------- 粒子 ----------
    this.effects = new EffectsSystem(this.scene);

    this.resize();
  }

  plantBarY(index) {
    const m = this.plantModels[index];
    return m && m.barTopY ? m.barTopY : 2.4;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth || 390;
    const h = this.canvas.clientHeight || window.innerHeight || 844;
    this.width = w;
    this.height = h;
    const cap = this.pixelCap || 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // 以相机到注视点的距离与期望横向视野计算竖屏 FOV
    const dist = this.cameraBase.distanceTo(this.cameraTarget);
    const halfH = Math.atan(4.4 / dist);
    let vfov = (2 * Math.atan(Math.tan(halfH) / aspect) * 180) / Math.PI;
    vfov = Math.max(36, Math.min(56, vfov));
    this.camera.fov = vfov;
    this.camera.updateProjectionMatrix();
  }

  setQualityLevel(level) {
    this.pixelCap = level <= 0 ? 2 : level === 1 ? 1.5 : 1.2;
    this.resize();
  }

  pointerToGround(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    _ray.setFromCamera({ x: nx, y: ny }, this.camera);
    const hit = _ray.ray.intersectPlane(_plane, _v);
    if (!hit) return null;
    return { x: hit.x, z: hit.z };
  }

  project(x, y, z) {
    this.camera.updateMatrixWorld();
    _v2.set(x, y, z).project(this.camera);
    return {
      x: (_v2.x * 0.5 + 0.5) * this.width,
      y: (-_v2.y * 0.5 + 0.5) * this.height,
      visible: _v2.z < 1 && _v2.z > -1,
    };
  }

  clearBugs() {
    for (const entry of this.bugs.values()) {
      this.scene.remove(entry.model.group);
      try {
        entry.model.dispose();
      } catch {
        /* noop */
      }
    }
    this.bugs.clear();
  }

  resetDynamic() {
    this.clearBugs();
    this.effects.clear();
    this.shake = 0;
    this.furyGroup.visible = false;
    this.auraSprite.visible = false;
    this.auraRing.visible = false;
    this.markerPool.forEach((m) => (m.mesh.visible = false));
    this.groundRings.forEach((r) => (r.mesh.visible = false));
    this.plantAlerts.forEach((a) => (a.visible = false));
    this.readyParticleAcc = 0;
    this.chicken._spin = 0;
  }

  addBug(bug) {
    if (this.bugs.has(bug.id)) return this.bugs.get(bug.id);
    const def = BUG_DEFS[bug.type] || BUG_DEFS.aphid;
    const model = createBugModel(bug.type);
    model.group.scale.setScalar(def.scale);
    model.group.position.set(bug.x, bug.y ?? 6.5, bug.z);
    // 虫群使用贴地软阴影（接触阴影贴片），关闭实时投影以显著降低移动端开销
    model.group.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    this.scene.add(model.group);
    let shadow = null;
    for (const child of model.group.children) {
      if (child.isMesh && child.material && child.material.map === getShadowTexture()) {
        shadow = child;
        break;
      }
    }
    const entry = {
      id: bug.id,
      type: bug.type,
      def,
      model,
      shadow,
      flash: 0,
      seed: Math.random() * 6.28,
      lastTrail: 0,
    };
    this.bugs.set(bug.id, entry);
    return entry;
  }

  onKill(ev) {
    const palette = BUG_BURST[ev.bugType] || BUG_BURST.aphid;
    const pos = { x: ev.x, y: Math.max(0.38, (ev.y || 0) + 0.4), z: ev.z };
    const count = ev.bugType === 'king' ? 32 : ev.cause === 'fury' ? 12 : ev.bugType === 'moth' ? 20 : 14;
    this.effects.burst({
      position: pos,
      count,
      colors: palette.colors,
      speed: ev.bugType === 'king' ? [2.2, 5.2] : [1.6, 4.0],
      size: ev.bugType === 'king' ? [0.07, 0.16] : [0.05, 0.12],
      life: [0.35, 0.75],
      gravity: 5.2,
      up: 1.4,
      radius: 0.16,
      spread: 1.5,
      drag: 2.1,
    });
    this.effects.ring(
      { x: ev.x, z: ev.z },
      {
        color: palette.ring,
        start: ev.bugType === 'king' ? 0.35 : 0.18,
        end: palette.size,
        life: ev.bugType === 'king' ? 0.6 : 0.42,
        opacity: 0.85,
      }
    );
    this.effects.flash(
      { x: ev.x, y: ev.bugType === 'king' ? 0.7 : 0.42, z: ev.z },
      { color: palette.ring, size: palette.size * 0.9, life: ev.bugType === 'king' ? 0.34 : 0.24, opacity: 0.85 }
    );
    if (ev.bugType === 'king') {
      this.shake = Math.max(this.shake, 0.22);
      this.effects.feathers(pos, 10);
    }
    if (ev.bugType === 'moth') this.effects.sparkle(pos, [0xffe47a, 0xfff5c2, 0xffc13d], 14);
    if (ev.cause === 'peck') this.effects.feathers(pos, 4);
    const entry = this.bugs.get(ev.bugId);
    if (entry) {
      this.scene.remove(entry.model.group);
      try {
        entry.model.dispose();
      } catch {
        /* noop */
      }
      this.bugs.delete(ev.bugId);
    }
  }

  onFury(ev) {
    const pos = { x: ev.x, y: 0.65, z: ev.z };
    this.effects.ring({ x: ev.x, z: ev.z }, { color: 0xffd651, start: 0.4, end: 3.4, life: 0.75, opacity: 0.95 });
    this.effects.ring({ x: ev.x, z: ev.z }, { color: 0xfff3b8, start: 0.2, end: 2.2, life: 0.55, opacity: 0.9 });
    this.effects.flash({ x: ev.x, y: 0.8, z: ev.z }, { color: 0xffe38a, size: 5.2, life: 0.45, opacity: 0.95 });
    this.effects.burst({
      position: pos,
      count: 44,
      colors: [0xffe27a, 0xfff4c4, 0xffc13d, 0xfff8e8, 0xffb347],
      speed: [2.5, 6.2],
      size: [0.055, 0.15],
      life: [0.45, 0.95],
      gravity: 2.0,
      up: 2.0,
      radius: 0.35,
      spread: 1.7,
      drag: 2.4,
      stretch: [1.2, 2.6],
    });
    this.shake = Math.max(this.shake, 0.24);
  }

  processEvents(events) {
    for (const ev of events) {
      switch (ev.type) {
        case 'start':
        case 'home':
          this.resetDynamic();
          break;
        case 'spawn':
          this.addBug(ev.bug);
          break;
        case 'peck': {
          const bx = ev.x + Math.sin(ev.facing || 0) * 0.55;
          const bz = ev.z + Math.cos(ev.facing || 0) * 0.55;
          this.effects.feathers({ x: bx, y: 0.65, z: bz }, 3);
          this.effects.flash({ x: bx, y: 0.62, z: bz }, { color: 0xfff4d6, size: 0.62, life: 0.12, opacity: 0.65 });
          break;
        }
        case 'bugHurt': {
          const entry = this.bugs.get(ev.id);
          if (entry) entry.flash = 0.19;
          this.effects.flash({ x: ev.x, y: 0.5, z: ev.z }, { color: 0xfff4d0, size: 0.74, life: 0.15, opacity: 0.72 });
          this.effects.burst({
            position: { x: ev.x, y: 0.42, z: ev.z },
            count: 5,
            colors: (BUG_BURST[ev.bugType] || BUG_BURST.aphid).colors,
            speed: [1.0, 2.6],
            size: [0.04, 0.08],
            life: [0.22, 0.45],
            gravity: 4.5,
            up: 1.0,
            radius: 0.1,
            spread: 1.0,
            drag: 2.2,
          });
          break;
        }
        case 'kill':
          this.onKill(ev);
          break;
        case 'bugLand': {
          this.effects.burst({
            position: { x: ev.x, y: 0.12, z: ev.z },
            count: 6,
            colors: [0xe9d9b0, 0xcbb88e, 0xfff1cf],
            speed: [0.5, 1.4],
            size: [0.04, 0.08],
            life: [0.25, 0.45],
            gravity: 2.0,
            up: 0.5,
            radius: 0.18,
            spread: 1.4,
            drag: 2.8,
            stretch: [0.7, 1.1],
          });
          break;
        }
        case 'plantHit': {
          const plant = this.plantModels[ev.index];
          const biter = this.bugs.get(ev.bugId);
          if (biter) {
            const bp = biter.model.group.position;
            this.effects.flash(
              { x: ev.x + (bp.x - ev.x) * 0.42, y: 1.0, z: ev.z + (bp.z - ev.z) * 0.42 },
              { color: 0xffcf9a, size: 0.62, life: 0.13, opacity: 0.42 }
            );
          }
          if (plant) {
            const colors = {
              orchid: [0x9f93ff, 0xbfe9ff, 0x6a5ae8],
              fruit: [0xff8a6a, 0xffd36a, 0xff5a52],
              vine: [0x76f0d6, 0xabfff0, 0x2ec8a8],
            }[ev.index === 0 ? 'orchid' : ev.index === 1 ? 'fruit' : 'vine'];
            this.effects.burst({
              position: { x: ev.x, y: 1.2, z: ev.z },
              count: 4,
              colors,
              speed: [0.7, 1.8],
              size: [0.035, 0.075],
              life: [0.4, 0.75],
              gravity: 2.2,
              up: 0.8,
              radius: 0.25,
              spread: 1.2,
              drag: 2.4,
              stretch: [1.2, 2.0],
            });
          }
          this.shake = Math.max(this.shake, 0.035);
          break;
        }
        case 'guardian': {
          this.effects.ring({ x: ev.x, z: ev.z }, { color: 0xffd45c, start: 0.35, end: 2.2, life: 0.8, opacity: 0.95 });
          this.effects.flash({ x: ev.x, y: 1.3, z: ev.z }, { color: 0xffe48a, size: 2.6, life: 0.5, opacity: 0.85 });
          this.effects.sparkle({ x: ev.x, y: 1.4, z: ev.z }, [0xffe27a, 0xfff5c2, 0xa8f0b0], 18);
          break;
        }
        case 'plantWither': {
          const plant = this.plantModels[ev.index];
          if (plant) {
            this.effects.burst({
              position: { x: ev.x, y: 1.1, z: ev.z },
              count: 22,
              colors: [0x8d9a8c, 0x6f7c70, 0xb2b8a8, 0x56665b],
              speed: [1.2, 3.2],
              size: [0.05, 0.12],
              life: [0.5, 1.0],
              gravity: 3.5,
              up: 1.2,
              radius: 0.3,
              spread: 1.5,
              drag: 2.0,
              stretch: [1.2, 2.2],
            });
            this.effects.ring({ x: ev.x, z: ev.z }, { color: 0xaab3a6, start: 0.25, end: 1.5, life: 0.55, opacity: 0.6 });
          }
          this.shake = Math.max(this.shake, 0.16);
          break;
        }
        case 'plantStage': {
          const def = PLANT_DEFS[ev.index];
          if (def) {
            const barY = this.plantModels[ev.index]?.barTopY || 2.3;
            const colors = {
              orchid: [0xa89cff, 0xd7c7ff, 0xbfeaff, 0xfff1ab],
              fruit: [0xff8a6a, 0xffd36a, 0xff6a5c, 0xb6e878],
              vine: [0x76f0d6, 0xabfff0, 0x47c98b, 0xd8fff7],
            }[def.id] || [0xa8e68a, 0xfff1ab];
            this.effects.burst({
              position: { x: ev.x, y: barY + 0.1, z: ev.z },
              count: ev.form === 'stressed' ? 5 : 8,
              colors: ev.form === 'radiant' && ev.stage === 3 ? [0xffe27a, 0xfff5c2, ...colors] : colors,
              speed: [0.5, 1.7],
              size: [0.03, 0.07],
              life: [0.45, 0.85],
              gravity: 0.5,
              up: 0.9,
              radius: 0.28,
              spread: 1.1,
              drag: 2.6,
              stretch: [1.3, 2.2],
            });
            this.effects.ring({ x: ev.x, z: ev.z }, { color: new THREE.Color(def.accent).getHex(), start: 0.3, end: 1.3, life: 0.5, opacity: 0.55 });
          }
          break;
        }
        case 'furyReady': {
          this.effects.ring(
            { x: this.chicken.group.position.x, z: this.chicken.group.position.z },
            { color: 0xffdf70, start: 0.25, end: 1.55, life: 0.5, opacity: 0.85 }
          );
          this.effects.sparkle({ x: this.chicken.group.position.x, y: 0.85, z: this.chicken.group.position.z }, [0xffe27a, 0xfff4c4, 0xffc13d], 12);
          break;
        }
        case 'fury':
          this.onFury(ev);
          break;
        case 'eliteSpawn': {
          const entry = this.bugs.get(ev.bug.id);
          if (entry) entry.flash = 0.14;
          this.shake = Math.max(this.shake, 0.2);
          this.effects.ring({ x: ev.bug.landX, z: ev.bug.landZ }, { color: 0xff2f52, start: 0.4, end: 2.6, life: 0.8, opacity: 0.9 });
          break;
        }
        default:
          break;
      }
    }
  }

  removeStaleBugs(simBugs) {
    if (this.bugs.size === 0) return;
    const alive = new Set(simBugs.map((b) => b.id));
    for (const [id, entry] of this.bugs) {
      if (!alive.has(id)) {
        this.scene.remove(entry.model.group);
        try {
          entry.model.dispose();
        } catch {
          /* noop */
        }
        this.bugs.delete(id);
      }
    }
  }

  sync(sim, dt, clock) {
    const d = Math.min(Math.max(dt || 0, 0), 0.05);
    this.clock += d;
    const paused = sim.mode === 'paused';
    const animDt = paused ? 0 : d;
    this.animT += animDt;
    const animT = this.animT;

    // 环境始终缓慢呼吸，暂停时保留生命感
    this.environment.update(clock, d);
    this.effects.update(paused ? 0 : d);

    // ---------- 小鸡 ----------
    const c = sim.chicken;
    this.chicken.group.position.set(c.x, 0, c.z);
    this.chicken.group.rotation.y = c.facing || 0;
    const furyActive = sim.furyActive > 0;
    const furyReady = sim.mode === 'playing' && sim.fury >= FURY_COST && !furyActive;
    this.chicken.update(animT, animDt, {
      moving: c.moving,
      speed: c.speed,
      peckTimer: c.peckTimer,
      peckDuration: c.peckDuration,
      furyActive: sim.furyActive,
      furyReady,
    });
    this.chickenShadow.position.set(c.x, 0.026, c.z);
    const shadowScale = 1.32 + Math.sin(animT * 3) * 0.03 + (furyActive ? 0.35 : 0);
    this.chickenShadow.scale.set(shadowScale, shadowScale * 0.94, 1);

    // 满槽光环 & 旋风视觉
    if (furyReady) {
      const pulse = 0.5 + 0.5 * Math.sin(clock * 7);
      this.auraSprite.visible = true;
      this.auraSprite.position.set(c.x, 0.95, c.z);
      this.auraSprite.scale.setScalar(2.35 + pulse * 0.42);
      this.auraSprite.material.opacity = 0.36 + pulse * 0.2;
      this.auraRing.visible = true;
      this.auraRing.position.set(c.x, 0.045, c.z);
      this.auraRing.scale.setScalar(1.02 + pulse * 0.24);
      this.auraRingMat.opacity = 0.55 + pulse * 0.35;
      this.auraRing.rotation.z += d * 1.6;
      this.readyParticleAcc += d;
      if (this.readyParticleAcc > 0.12 && sim.mode === 'playing') {
        this.readyParticleAcc = 0;
        const a = Math.random() * Math.PI * 2;
        const r = 0.25 + Math.random() * 0.65;
        this.effects.burst({
          position: { x: c.x + Math.cos(a) * r, y: 0.35 + Math.random() * 0.7, z: c.z + Math.sin(a) * r },
          count: 1,
          colors: [0xffe27a, 0xfff4c4, 0xffc13d],
          speed: [0.3, 0.9],
          size: [0.04, 0.075],
          life: [0.35, 0.6],
          gravity: -0.8,
          up: 1.0,
          radius: 0.08,
          spread: 0.9,
          drag: 2.2,
          stretch: [1.2, 2.0],
        });
      }
    } else {
      this.auraSprite.visible = false;
      this.auraRing.visible = false;
      this.readyParticleAcc = 0;
    }

    if (furyActive) {
      this.furyGroup.visible = true;
      this.furyGroup.position.set(c.x, 0.95 + Math.sin(animT * 30) * 0.05, c.z);
      const activeRatio = Math.min(1, sim.furyActive / 0.7);
      const sc = 0.82 + (1 - activeRatio) * 0.45;
      this.furyGroup.scale.setScalar(sc);
      this.furyRings[0].rotation.z += d * 11;
      this.furyRings[1].rotation.y += d * 14;
      this.furyRings[2].rotation.x += d * 9;
      this.furyRings[2].rotation.y -= d * 12;
      this.furyGlow.material.opacity = 0.28 + 0.12 * Math.sin(clock * 28);
      this.furyMat.opacity = 0.4 + 0.2 * activeRatio;
      // 持续金色羽光
      this.furyParticleAcc += d;
      if (this.furyParticleAcc > 0.035) {
        this.furyParticleAcc = 0;
        const a = Math.random() * Math.PI * 2;
        const r = 0.4 + Math.random() * 0.9;
        this.effects.burst({
          position: { x: c.x + Math.cos(a) * r, y: 0.45 + Math.random() * 0.9, z: c.z + Math.sin(a) * r },
          count: 2,
          colors: [0xffe27a, 0xfff4c4, 0xffc13d],
          speed: [0.3, 1.4],
          size: [0.045, 0.095],
          life: [0.3, 0.6],
          gravity: -0.4,
          up: 0.8,
          radius: 0.1,
          spread: 1.2,
          drag: 2.0,
          stretch: [1.2, 2.2],
        });
      }
    } else {
      this.furyGroup.visible = false;
      this.furyParticleAcc = 0;
    }

    // ---------- 植物 ----------
    this.plantModels.forEach((model, i) => {
      const p = sim.plants[i];
      model.setVisual(animT + i * 1.3, {
        hitFlash: p.hitFlash || 0,
        growth: p.growth ?? 0,
        stage: p.stage ?? 0,
        form: p.form || (p.alive ? 'radiant' : 'withered'),
        wither: p.alive ? 0 : Math.max(0.001, p.witherT || 0.001),
      });
      const ring = this.plantRings[i];
      const pulse = 0.5 + 0.5 * Math.sin(clock * 2.2 + ring.phase);
      ring.mesh.visible = p.alive;
      ring.mesh.scale.setScalar((1.0 + pulse * 0.08) * (0.8 + 0.2 * (p.growth ?? 0)));
      const ringBase = p.form === 'radiant' ? 0.2 : p.form === 'stressed' ? 0.09 : 0.15;
      if (p.guardian && p.alive) {
        ring.mat.color.set(0xffd45c);
        ring.mat.opacity = 0.55 + pulse * 0.3;
        ring.mesh.scale.setScalar(1.28 + pulse * 0.14);
      } else {
        ring.mat.color.set(PLANT_DEFS[i].accent);
        ring.mat.opacity = (ringBase + pulse * 0.08) * (p.alive ? 1 : 0);
      }
      const alert = this.plantAlerts[i];
      let threatened = false;
      for (const b of sim.bugs) {
        if (b.targetPlant === i && !b.dead) {
          threatened = true;
          break;
        }
      }
      // 预警改由 DOM 血条上的红色 ! 徽标承担，3D 叹号不再遮挡花冠
      alert.visible = false;
    });

    // ---------- 虫群 ----------
    this.removeStaleBugs(sim.bugs);
    const falling = [];
    for (const bug of sim.bugs) {
      let entry = this.bugs.get(bug.id);
      if (!entry) {
        entry = this.addBug({
          id: bug.id,
          type: bug.type,
          x: bug.x,
          y: bug.y,
          z: bug.z,
          targetPlant: bug.targetPlant,
        });
      }
      const g = entry.model.group;
      g.position.set(bug.x, bug.y, bug.z);
      g.scale.setScalar(entry.def.scale * (bug.state === 'fall' ? 1 : 1));
      g.rotation.y = bug.facing || 0;
      if (entry.shadow) {
        entry.shadow.position.y = -bug.y + 0.02;
        const op = bug.state === 'fall' ? Math.max(0.25, 0.72 - bug.y * 0.06) : 0.75;
        entry.shadow.material.opacity = op;
      }
      entry.model.update(animT + entry.seed * 0.9, animDt, {
        state: bug.state,
        speed: entry.def.seekSpeed,
        seed: entry.seed,
      });
      if (entry.flash > 0) {
        entry.flash = Math.max(0, entry.flash - animDt);
        entry.model.flash(entry.flash / 0.14);
      }
      if (bug.state === 'fall') {
        falling.push({ bug, entry });
        if (animDt > 0) {
          entry.lastTrail += animDt;
          const trailGap = bug.type === 'locust' ? 0.085 : bug.type === 'king' ? 0.07 : 0.12;
          if (entry.lastTrail > trailGap) {
            entry.lastTrail = 0;
            const trailColors = {
              aphid: [0xd8ff8a, 0xa9e24a],
              beetle: [0xffb07a, 0xff8b5e],
              locust: [0xfff2a0, 0xe6e94f],
              moth: [0xffe27a, 0xfff4c4],
              king: [0xb681ff, 0xff6b9a],
            }[bug.type] || [0xfff2c0, 0xffe27a];
            this.effects.burst({
              position: { x: bug.x, y: bug.y + 0.25, z: bug.z },
              count: 1,
              colors: trailColors,
              speed: [0.2, 0.8],
              size: [0.04, 0.08],
              life: [0.3, 0.5],
              gravity: -0.2,
              up: 0.4,
              radius: 0.07,
              spread: 0.8,
              drag: 2.5,
            });
          }
        }
      }
    }

    // 已落地虫子脚下的状态环：爬行=目标植物主题色，啃咬=红色脉冲
    let groundRi = 0;
    for (const bug of sim.bugs) {
      if (bug.state === 'fall' || groundRi >= this.groundRings.length) continue;
      const gr = this.groundRings[groundRi++];
      const def = bug.def || BUG_DEFS[bug.type] || BUG_DEFS.aphid;
      const plant = bug.targetPlant >= 0 ? sim.plants[bug.targetPlant] : null;
      const bite = bug.state === 'bite';
      gr.mesh.visible = sim.mode === 'playing' || sim.mode === 'paused';
      gr.mesh.position.set(bug.x, 0.042, bug.z);
      const col = bite
        ? 0xff5644
        : plant
          ? new THREE.Color(plant.color || '#ffb36b').lerp(new THREE.Color(0xffffff), 0.22).getHex()
          : 0xffd27a;
      gr.mat.color.set(col);
      const pulse = 0.5 + 0.5 * Math.sin(clock * (bite ? 16 : 6) + bug.id);
      const base = (bite ? 1.06 : 0.96) * (def.elite ? 1.38 : 1);
      gr.mesh.scale.setScalar(base * (0.94 + pulse * 0.14));
      gr.mesh.rotation.z += d * (bite ? 1.3 : 0.45);
      gr.mat.opacity = bite ? 0.86 + pulse * 0.14 : 0.6 + pulse * 0.14;
    }
    for (; groundRi < this.groundRings.length; groundRi++) this.groundRings[groundRi].mesh.visible = false;

    // 落点预警标记：虚线环 + 目标植物图标；虫王红色双环
    let mi = 0;
    for (const { bug, entry } of falling) {
      if (mi >= this.markerPool.length) break;
      const marker = this.markerPool[mi++];
      const def = entry.def;
      const plant = bug.targetPlant >= 0 ? sim.plants[bug.targetPlant] : null;
      const kind = def.elite ? 'king' : plant ? plant.id : 'orchid';
      const tex = this.landingTextures[kind] || this.landingTextures.orchid;
      if (marker.mat.map !== tex) {
        marker.mat.map = tex;
        marker.mat.needsUpdate = true;
      }
      const accent = def.elite ? 0xff334d : plant ? new THREE.Color(plant.color || '#ffb36b').getHex() : 0xffb36b;
      marker.mat.color.set(accent);
      marker.mesh.visible = sim.mode === 'playing' || sim.mode === 'paused';
      marker.mesh.position.set(bug.landX, 0.055, bug.landZ);
      const pulse = 0.5 + 0.5 * Math.sin(clock * 7 + bug.id);
      const base = def.elite ? 1.85 : 1.28;
      marker.mesh.scale.setScalar(base * (0.94 + pulse * 0.14));
      marker.mesh.rotation.z = Math.sin(clock * 1.4 + bug.id) * 0.12;
      marker.mat.opacity = 0.82 + pulse * 0.16;
    }
    for (; mi < this.markerPool.length; mi++) this.markerPool[mi].mesh.visible = false;

    // ---------- 相机震动 ----------
    if (this.shake > 0.002) {
      const s = this.shake;
      this.camera.position.set(
        this.cameraBase.x + (Math.random() - 0.5) * s,
        this.cameraBase.y + (Math.random() - 0.5) * s * 0.7,
        this.cameraBase.z + (Math.random() - 0.5) * s * 0.5
      );
      this.camera.lookAt(this.cameraTarget);
      this.shake *= Math.exp(-d * 9);
    } else {
      this.shake = 0;
      this.camera.position.copy(this.cameraBase);
      this.camera.lookAt(this.cameraTarget);
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
