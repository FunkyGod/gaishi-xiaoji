import * as THREE from 'three';
import { getGlowTexture } from './models.js';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * 轻量粒子 / 冲击环 / 闪光池。全部复用对象，不产生运行时 GC 压力。
 */
export class EffectsSystem {
  constructor(scene) {
    this.scene = scene;
    this.maxParticles = 260;
    this.cursor = 0;
    this.parts = [];
    this.rings = [];
    this.flashes = [];

    // ---- 粒子（低面数八面体，卡通碎羽/星光） ----
    const geo = new THREE.OctahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxParticles);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    scene.add(this.mesh);
    _dummy.position.set(0, -999, 0);
    _dummy.scale.setScalar(0);
    _dummy.updateMatrix();
    for (let i = 0; i < this.maxParticles; i++) {
      this.parts.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        size: 0.1,
        gravity: 4,
        drag: 1,
        stretch: 1,
      });
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, _color.set(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    // ---- 地面冲击环 ----
    const ringGeo = new THREE.RingGeometry(0.76, 1, 40);
    for (let i = 0; i < 12; i++) {
      const rmat = new THREE.MeshBasicMaterial({
        color: 0xffd56a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, rmat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.035;
      mesh.visible = false;
      mesh.renderOrder = 4;
      scene.add(mesh);
      this.rings.push({ mesh, mat: rmat, active: false, life: 0, maxLife: 0.5, start: 0.2, end: 1.5 });
    }

    // ---- 发光闪屏 Sprite ----
    for (let i = 0; i < 10; i++) {
      const fm = new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: 0xffe28a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const sp = new THREE.Sprite(fm);
      sp.visible = false;
      sp.renderOrder = 7;
      scene.add(sp);
      this.flashes.push({ sprite: sp, mat: fm, active: false, life: 0, maxLife: 0.4, size: 1 });
    }
  }

  spawnParticle(opts, pos, vel, col, size, life, gravity, drag, stretch) {
    const p = this.parts[this.cursor];
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxParticles;
    p.active = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.rot.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    p.rotVel.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
    p.life = life;
    p.maxLife = life;
    p.size = size;
    p.gravity = gravity;
    p.drag = drag;
    p.stretch = stretch;
    this.mesh.setColorAt(idx, _color.set(col));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  burst(opts) {
    const {
      position,
      count = 10,
      colors = [0xffffff],
      speed = [1.2, 3.4],
      size = [0.05, 0.11],
      life = [0.35, 0.7],
      gravity = 5.5,
      up = 1.4,
      radius = 0.12,
      spread = 1,
      drag = 1.8,
      stretch = [1, 1],
    } = opts;
    const base = position.isVector3 ? position : new THREE.Vector3(position.x, position.y ?? 0.5, position.z);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const vx = Math.sin(phi) * Math.cos(theta) * spread;
      const vy = Math.abs(Math.cos(phi)) * spread * 0.8 + up;
      const vz = Math.sin(phi) * Math.sin(theta) * spread;
      const sp = speed[0] + Math.random() * (speed[1] - speed[0]);
      const vel = new THREE.Vector3(vx * sp, vy * sp, vz * sp);
      const pos = new THREE.Vector3(
        base.x + (Math.random() - 0.5) * radius * 2,
        base.y + (Math.random() - 0.5) * radius * 2,
        base.z + (Math.random() - 0.5) * radius * 2
      );
      const col = colors[Math.floor(Math.random() * colors.length)];
      const sz = size[0] + Math.random() * (size[1] - size[0]);
      const lf = life[0] + Math.random() * (life[1] - life[0]);
      const st = stretch[0] + Math.random() * (stretch[1] - stretch[0]);
      this.spawnParticle(opts, pos, vel, col, sz, lf, gravity, drag, st);
    }
  }

  ring(position, opts = {}) {
    const { color = 0xffd56a, start = 0.25, end = 1.7, life = 0.5, y = 0.035, opacity = 0.85 } = opts;
    let r = this.rings.find((x) => !x.active) || this.rings[0];
    r.active = true;
    r.life = life;
    r.maxLife = life;
    r.start = start;
    r.end = end;
    r.mesh.position.set(position.x, y, position.z);
    r.mesh.scale.setScalar(start);
    r.mesh.visible = true;
    r.mat.color.set(color);
    r.mat.opacity = opacity;
  }

  flash(position, opts = {}) {
    const { color = 0xffe28a, size = 1.4, life = 0.32, opacity = 0.9 } = opts;
    let f = this.flashes.find((x) => !x.active) || this.flashes[0];
    f.active = true;
    f.life = life;
    f.maxLife = life;
    f.size = size;
    f.opacity = opacity;
    f.sprite.position.set(position.x, position.y ?? 0.6, position.z);
    f.sprite.scale.setScalar(size * 0.35);
    f.sprite.visible = true;
    f.mat.color.set(color);
    f.mat.opacity = opacity;
  }

  // 常用组合
  feathers(position, count = 6, colors = [0xfff8e8, 0xf4dfbf, 0xffe6c0]) {
    this.burst({
      position,
      count,
      colors,
      speed: [1.0, 2.6],
      size: [0.045, 0.09],
      life: [0.4, 0.75],
      gravity: 2.4,
      up: 1.0,
      radius: 0.12,
      spread: 1.2,
      drag: 2.4,
      stretch: [1.5, 2.6],
    });
  }

  sparkle(position, colors = [0xffe478, 0xfff4c2, 0xffc84a], count = 12) {
    this.burst({
      position,
      count,
      colors,
      speed: [1.8, 4.2],
      size: [0.045, 0.1],
      life: [0.3, 0.65],
      gravity: 3.2,
      up: 1.2,
      radius: 0.15,
      spread: 1.5,
      drag: 2.2,
    });
  }

  clear() {
    for (const p of this.parts) p.active = false;
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const f of this.flashes) {
      f.active = false;
      f.sprite.visible = false;
    }
    _dummy.position.set(0, -999, 0);
    _dummy.scale.setScalar(0);
    _dummy.updateMatrix();
    for (let i = 0; i < this.maxParticles; i++) this.mesh.setMatrixAt(i, _dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    const d = Math.min(dt, 0.05);
    // 粒子
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.parts[i];
      if (!p.active) continue;
      p.life -= d;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0);
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vel.y -= p.gravity * d;
      p.vel.multiplyScalar(Math.exp(-p.drag * d));
      p.pos.addScaledVector(p.vel, d);
      if (p.pos.y < 0.04 && p.vel.y < 0) {
        p.pos.y = 0.04;
        p.vel.y *= -0.32;
        p.vel.x *= 0.6;
        p.vel.z *= 0.6;
      }
      p.rot.x += p.rotVel.x * d;
      p.rot.y += p.rotVel.y * d;
      p.rot.z += p.rotVel.z * d;
      const k = Math.max(0, p.life / p.maxLife);
      const pop = Math.min(1, (1 - k) * 9);
      const s = p.size * (0.25 + 0.75 * pop) * Math.pow(k, 0.35);
      _dummy.position.copy(p.pos);
      _dummy.rotation.copy(p.rot);
      _dummy.scale.set(s * 0.8, s * p.stretch, s * 0.8);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;

    // 冲击环
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= d;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const k = 1 - r.life / r.maxLife;
      const ease = 1 - Math.pow(1 - k, 3);
      const s = r.start + (r.end - r.start) * ease;
      r.mesh.scale.setScalar(s);
      r.mat.opacity = Math.pow(1 - k, 1.4) * 0.85;
    }

    // 闪光
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.life -= d;
      if (f.life <= 0) {
        f.active = false;
        f.sprite.visible = false;
        continue;
      }
      const k = 1 - f.life / f.maxLife;
      f.sprite.scale.setScalar(f.size * (0.45 + 0.7 * (1 - Math.pow(1 - k, 2))));
      f.mat.opacity = Math.pow(1 - k, 1.8) * f.opacity;
    }
  }
}
