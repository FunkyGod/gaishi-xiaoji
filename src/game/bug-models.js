/**
 * bug-models.js — 《盖世小鸡 · 珍植保卫战》v2.0 精美虫群 3D 模型
 *
 * export function createBugModel(type)
 *   type: 'aphid' | 'beetle' | 'locust' | 'moth' | 'king'
 *   返回 { group, rig, mats, update(t, dt, state), flash(amount), dispose() }
 *
 * 约定：
 *  - 模型面向 +Z，脚底/地面 y = 0；group 由 world 设置 position / rotation.y / scale。
 *  - group 直接子节点包含接触阴影贴片（material.map === getShadowTexture()，
 *    rotation.x = -PI/2，position.y = 0.015）。
 *  - 所有几何体模块级共享缓存；每只虫的材质独立创建，dispose() 只释放本实例材质。
 *  - 不投射实时阴影（castShadow=false），不使用外部贴图（翅面纹理由 Canvas 程序化绘制）。
 */
import * as THREE from 'three';
import { toonMat, getGlowTexture, getShadowTexture, basicMat } from './models.js';

/* ============================================================
 *  共享几何体缓存 & 通用小工具
 * ============================================================ */

const geoCache = new Map();
function cached(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

const sph = (w = 18, h = 12) => cached(`sph_${w}_${h}`, () => new THREE.SphereGeometry(1, w, h));
const cone = (seg = 12) => cached(`cone_${seg}`, () => new THREE.ConeGeometry(1, 1, seg));
const tor = (tube = 0.08, rseg = 8, tseg = 24) =>
  cached(`tor_${tube}_${rseg}_${tseg}`, () => new THREE.TorusGeometry(1, tube, rseg, tseg));
const plane = () => cached('plane', () => new THREE.PlaneGeometry(1, 1));

const OUTLINE_DARK = basicMat(0x241226, { side: THREE.BackSide });
const OUTLINE_WARM = basicMat(0x3b1d12, { side: THREE.BackSide });

/**
 * 沿空间曲线扫掠的变半径管状几何体（角、腿、触角、颚等）。
 * 首尾截面不封口——根部藏于身体内，尖端半径趋近 0。
 */
function sweepGeo(key, points, radii, tubular = 10, radial = 8) {
  return cached(`sw_${key}`, () => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const frames = curve.computeFrenetFrames(tubular, false);
    const pos = [];
    const uvs = [];
    const idx = [];
    const n = radii.length;
    const radiusAt = (t) => {
      const f = t * (n - 1);
      const i = Math.min(n - 2, Math.floor(f));
      const u = f - i;
      return radii[i] * (1 - u) + radii[i + 1] * u;
    };
    for (let i = 0; i <= tubular; i++) {
      const t = i / tubular;
      const P = curve.getPointAt(t);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      const r = radiusAt(t);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        pos.push(
          P.x + r * (c * N.x + s * B.x),
          P.y + r * (c * N.y + s * B.y),
          P.z + r * (c * N.z + s * B.z)
        );
        uvs.push(j / radial, t);
      }
    }
    for (let i = 0; i < tubular; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        const c = b + 1;
        const d = a + 1;
        idx.push(a, d, b, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** 把多个带变换的基础几何体合并成一个 BufferGeometry（用于斑点、甲片、尖刺等细节，节省 Mesh 数）。 */
function mergedGeo(key, parts) {
  return cached(`mg_${key}`, () => {
    const pos = [];
    const norm = [];
    const uvs = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    for (const part of parts) {
      const src = part.geo;
      const g = src.index ? src.toNonIndexed() : src.clone();
      const [px, py, pz] = part.p || [0, 0, 0];
      const [rx, ry, rz] = part.r || [0, 0, 0];
      const [sx, sy, sz] = part.s || [1, 1, 1];
      e.set(rx, ry, rz);
      q.setFromEuler(e);
      v.set(px, py, pz);
      sc.set(sx, sy, sz);
      m.compose(v, q, sc);
      g.applyMatrix4(m);
      const p = g.getAttribute('position');
      const nn = g.getAttribute('normal');
      const uu = g.getAttribute('uv');
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        if (nn) norm.push(nn.getX(i), nn.getY(i), nn.getZ(i));
        else norm.push(0, 1, 0);
        if (uu) uvs.push(uu.getX(i), uu.getY(i));
        else uvs.push(0, 0);
      }
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return out;
  });
}

/** 创建一个模型部件（默认不投射阴影），可选背面描边子网格。 */
function addPart(parent, geo, mat, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  const [px, py, pz] = o.p || [0, 0, 0];
  const [rx, ry, rz] = o.r || [0, 0, 0];
  const [sx, sy, sz] = o.s || [1, 1, 1];
  m.position.set(px, py, pz);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  m.castShadow = false;
  m.receiveShadow = false;
  if (o.outline) {
    const ol = new THREE.Mesh(geo, o.warm ? OUTLINE_WARM : OUTLINE_DARK);
    ol.scale.setScalar(o.outline === true ? 1.06 : o.outline);
    ol.castShadow = false;
    ol.receiveShadow = false;
    m.add(ol);
  }
  parent.add(m);
  return m;
}

/** 模型基础容器：group(根) + rig(动画层) + mats(本实例材质表)。 */
function makeBugBase() {
  const group = new THREE.Group();
  group.name = 'bug';
  const rig = new THREE.Group();
  rig.name = 'rig';
  group.add(rig);
  const mats = [];
  const reg = (m) => {
    mats.push(m);
    if (m && m.emissive) {
      m.userData._baseE = m.emissive.getHex();
      m.userData._baseEI = m.emissiveIntensity;
    }
    return m;
  };
  return { group, rig, mats, reg };
}

/** 接触阴影贴片：必须是 group 的直接子节点，且 material.map === getShadowTexture()。 */
function addShadow(group, mats, sx, sz, opacity) {
  const mat = new THREE.MeshBasicMaterial({
    map: getShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity,
  });
  mats.push(mat);
  const sh = new THREE.Mesh(plane(), mat);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.015;
  sh.scale.set(sx, sz, 1);
  sh.castShadow = false;
  sh.receiveShadow = false;
  group.add(sh);
  return sh;
}

/** 柔光光晕精灵（不占 Mesh 预算）。 */
function addGlow(parent, mats, color, size, opacity, p) {
  const mat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(mat);
  const sp = new THREE.Sprite(mat);
  sp.scale.setScalar(size);
  sp.position.set(p[0], p[1], p[2]);
  parent.add(sp);
  return sp;
}

/** 六足/四足小短腿批量创建：返回 [{ mesh, bx, by, bz, side, pair, phase }]。 */
function addLegs(rig, mat, geoL, geoR, hips, scale = 1) {
  const legs = [];
  hips.forEach((h, i) => {
    const side = h[0] < 0 ? -1 : 1;
    const pair = Math.floor(i / 2);
    const mesh = addPart(rig, side < 0 ? geoL : geoR, mat, {
      p: [h[0], h[1], h[2]],
      r: [0, h[3] || 0, h[4] || 0],
      s: [scale, scale, scale],
    });
    legs.push({
      mesh,
      bx: 0,
      by: h[3] || 0,
      bz: h[4] || 0,
      side,
      pair,
      phase: (pair % 2 === 0 ? 0 : Math.PI) + (side > 0 ? Math.PI : 0),
    });
  });
  return legs;
}

/**
 * 步态动画（只叠加在基准旋转上，不破坏基准）：
 *  - fall：前足抬起、其余向后收拢，轻微乱颤；
 *  - seek：三对足交替抬落 + 前后划动，步频随速度；
 *  - bite：足尖撑地，随啃咬节奏小幅屈膝。
 */
function animLegs(legs, mode, t, walk, amp) {
  for (const L of legs) {
    if (mode === 'fall') {
      const tuckX = L.pair === 0 ? -0.32 : L.pair === 1 ? 0.16 : 0.42;
      const tuckZ = L.pair === 0 ? 0.48 : L.pair === 1 ? -0.06 : -0.12;
      L.mesh.rotation.x = L.bx + tuckX + Math.sin(t * 19 + L.phase) * 0.09;
      L.mesh.rotation.z = L.bz + L.side * (tuckZ + Math.sin(t * 15 + L.phase * 1.5) * 0.07);
    } else if (mode === 'bite') {
      const wb = t * 25.13;
      L.mesh.rotation.x = L.bx + Math.sin(wb + L.phase) * amp * 0.2;
      L.mesh.rotation.z = L.bz + L.side * (Math.max(0, Math.sin(wb + L.phase + 0.4)) * amp * 0.22);
    } else {
      const ph = walk + L.phase;
      L.mesh.rotation.x = L.bx + Math.sin(ph) * amp;
      L.mesh.rotation.z = L.bz + L.side * (Math.max(0, Math.sin(ph + 0.9)) * amp * 0.95);
    }
    L.mesh.rotation.y = L.by;
  }
}

/** 指数平滑（用于落地姿态过渡，dt=0 时保持不变）。 */
function damp(cur, target, dt, rate) {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

/** 统一收尾：返回严格接口对象。 */
function finish(group, rig, mats, update) {
  const flash = (amount) => {
    const a = Math.max(0, Math.min(1, Number(amount) || 0));
    for (const m of mats) {
      if (!m || !m.emissive || m.userData._baseE === undefined) continue;
      if (a > 0.001) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = m.userData._baseEI + a * 2.4;
      } else {
        m.emissive.setHex(m.userData._baseE);
        m.emissiveIntensity = m.userData._baseEI;
      }
    }
  };
  const dispose = () => {
    for (const m of mats) {
      try {
        if (m && typeof m.dispose === 'function') m.dispose();
      } catch (_) { /* ignore */ }
    }
  };
  return { group, rig, mats, update, flash, dispose };
}

function readState(st) {
  if (typeof st === 'string') return { state: st, speed: 1, seed: 0 };
  if (!st || typeof st !== 'object') return { state: 'seek', speed: 1, seed: 0 };
  return {
    state: st.state || 'seek',
    speed: Number.isFinite(st.speed) ? st.speed : 1,
    seed: Number.isFinite(st.seed) ? st.seed : 0,
  };
}

/* ============================================================
 *  程序化翅面纹理（Canvas，无外部资源）
 * ============================================================ */

function makeCanvasTex(key, w, h, draw) {
  return cached(`tex_${key}`, () => {
    if (typeof document === 'undefined') return null;
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      if (!g) return null;
      draw(g, w, h);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      return tex;
    } catch (_) {
      return null;
    }
  });
}

function circle(g, x, y, r, fill) {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function drawEyeSpot(g, cx, cy, r) {
  circle(g, cx, cy, r, 'rgba(74,36,14,0.92)');
  circle(g, cx, cy, r * 0.78, '#ffd76a');
  circle(g, cx, cy, r * 0.52, '#e07a1a');
  circle(g, cx, cy, r * 0.27, '#3a1c0c');
  circle(g, cx - r * 0.14, cy - r * 0.14, r * 0.1, 'rgba(255,255,255,0.9)');
}

function drawLocustWing(g, w, h) {
  const grd = g.createLinearGradient(0, h, 0, 0);
  grd.addColorStop(0, 'rgba(196,214,96,0.86)');
  grd.addColorStop(0.45, 'rgba(228,238,140,0.68)');
  grd.addColorStop(1, 'rgba(248,250,190,0.46)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  const rg = g.createRadialGradient(w * 0.5, h, 4, w * 0.5, h, h * 0.56);
  rg.addColorStop(0, 'rgba(206,150,40,0.5)');
  rg.addColorStop(1, 'rgba(206,150,40,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, w, h);

  g.lineCap = 'round';
  // 翅脉：中主脉 + 两侧扇脉 + 横脉，颜色加深加粗，缩小屏也能看清
  const fan = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1];
  for (const f of fan) {
    g.strokeStyle = f === 0 ? 'rgba(88,74,20,0.85)' : 'rgba(104,88,28,0.66)';
    g.lineWidth = f === 0 ? 4 : 2.4;
    g.beginPath();
    g.moveTo(w * 0.5, h * 0.98);
    g.quadraticCurveTo(w * 0.5 + f * w * 0.2, h * 0.55, w * 0.5 + f * w * 0.44, h * 0.05);
    g.stroke();
  }
  g.strokeStyle = 'rgba(104,88,28,0.46)';
  g.lineWidth = 1.8;
  for (const yy of [0.72, 0.5, 0.28]) {
    g.beginPath();
    g.moveTo(w * 0.12, h * yy);
    g.quadraticCurveTo(w * 0.5, h * (yy - 0.06), w * 0.88, h * yy);
    g.stroke();
  }
  for (const [sx, sy, r] of [[0.35, 0.18, 3.2], [0.6, 0.12, 2.8], [0.5, 0.26, 2.2], [0.72, 0.24, 2.6], [0.28, 0.34, 2.2]]) {
    circle(g, w * sx, h * sy, r, 'rgba(96,80,26,0.42)');
  }
}

function drawMothUpperWing(g, w, h) {
  const grd = g.createLinearGradient(0, h, 0, 0);
  grd.addColorStop(0, '#d9760c');
  grd.addColorStop(0.35, '#ffb01e');
  grd.addColorStop(0.7, '#ffdc4a');
  grd.addColorStop(1, '#fff0a0');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  let rg = g.createRadialGradient(0, h, 6, 0, h, w * 0.72);
  rg.addColorStop(0, 'rgba(160,70,10,0.55)');
  rg.addColorStop(0.5, 'rgba(200,110,20,0.2)');
  rg.addColorStop(1, 'rgba(200,110,20,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, w, h);

  g.lineCap = 'round';
  for (const [rad, lw, col] of [
    [86, 12, 'rgba(255,240,170,0.38)'],
    [146, 10, 'rgba(255,232,140,0.32)'],
    [200, 9, 'rgba(255,246,200,0.28)'],
  ]) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.arc(0, h, rad, -Math.PI / 2, 0);
    g.stroke();
  }
  for (const [rad, lw, col] of [
    [112, 3, 'rgba(176,92,18,0.42)'],
    [172, 3, 'rgba(176,92,18,0.36)'],
    [224, 3, 'rgba(176,92,18,0.3)'],
  ]) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.arc(0, h, rad, -Math.PI / 2, 0);
    g.stroke();
  }
  const targets = [[40, -30], [86, -10], [140, 10], [196, 30], [236, 80], [252, 150], [240, 220], [180, 256]];
  for (const [tx, ty] of targets) {
    g.strokeStyle = 'rgba(122,64,16,0.58)';
    g.lineWidth = 2.8;
    g.beginPath();
    g.moveTo(4, h - 4);
    g.quadraticCurveTo(tx * 0.45, h - (h - ty) * 0.55, tx, h - ty);
    g.stroke();
  }
  // 眼斑直径 +20%（34 -> 41）
  drawEyeSpot(g, 164, 102, 41);
  for (const [sx, sy, r] of [[218, 52, 10], [236, 116, 8], [224, 176, 7], [152, 26, 6], [112, 44, 5]]) {
    circle(g, sx, sy, r, 'rgba(255,248,214,0.92)');
  }
  for (let y = 20; y < 250; y += 20) circle(g, 250, y, 3.2, 'rgba(120,60,16,0.45)');
  for (let x = 20; x < 250; x += 20) circle(g, x, 250, 3.2, 'rgba(120,60,16,0.45)');
  // 翅缘 #B96B21 深色细线，避免与土路/果实融在一起
  g.strokeStyle = '#B96B21';
  g.lineWidth = 8;
  g.strokeRect(4, 4, w - 8, h - 8);
  g.strokeStyle = 'rgba(255,225,150,0.45)';
  g.lineWidth = 2;
  g.strokeRect(10, 10, w - 20, h - 20);
}

function drawMothLowerWing(g, w, h) {
  const grd = g.createLinearGradient(0, h, 0, 0);
  grd.addColorStop(0, '#e07a10');
  grd.addColorStop(0.4, '#ffc23a');
  grd.addColorStop(1, '#ffe680');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  const rg = g.createRadialGradient(0, h, 4, 0, h, w * 0.6);
  rg.addColorStop(0, 'rgba(170,84,14,0.5)');
  rg.addColorStop(1, 'rgba(170,84,14,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, w, h);

  g.lineCap = 'round';
  for (const [rad, lw, col] of [
    [70, 10, 'rgba(255,238,170,0.36)'],
    [126, 9, 'rgba(255,240,180,0.3)'],
    [176, 8, 'rgba(255,248,210,0.26)'],
  ]) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.arc(0, h, rad, -Math.PI / 2, 0);
    g.stroke();
  }
  const targets = [[36, -24], [82, -6], [136, 14], [190, 44], [232, 100], [246, 170], [220, 232]];
  for (const [tx, ty] of targets) {
    g.strokeStyle = 'rgba(126,66,16,0.55)';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(4, h - 4);
    g.quadraticCurveTo(tx * 0.45, h - (h - ty) * 0.55, tx, h - ty);
    g.stroke();
  }
  drawEyeSpot(g, 184, 112, 25);
  for (const [sx, sy, r] of [[168, 66, 12], [204, 152, 9], [124, 40, 8], [228, 196, 7]]) {
    circle(g, sx, sy, r, 'rgba(255,248,214,0.9)');
  }
  for (let y = 24; y < 250; y += 22) circle(g, 250, y, 3, 'rgba(120,60,16,0.42)');
  for (let x = 24; x < 250; x += 22) circle(g, x, 250, 3, 'rgba(120,60,16,0.42)');
  g.strokeStyle = '#B96B21';
  g.lineWidth = 8;
  g.strokeRect(4, 4, w - 8, h - 8);
  g.strokeStyle = 'rgba(255,225,150,0.42)';
  g.lineWidth = 2;
  g.strokeRect(10, 10, w - 20, h - 20);
}

function drawKingWing(g, w, h) {
  const grd = g.createLinearGradient(0, h, w, 0);
  grd.addColorStop(0, 'rgba(40,12,86,0.92)');
  grd.addColorStop(0.4, 'rgba(104,44,196,0.72)');
  grd.addColorStop(0.78, 'rgba(168,96,246,0.52)');
  grd.addColorStop(1, 'rgba(226,160,255,0.36)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  let rg = g.createRadialGradient(w * 0.86, h * 0.22, 4, w * 0.86, h * 0.22, w * 0.55);
  rg.addColorStop(0, 'rgba(255,120,230,0.42)');
  rg.addColorStop(1, 'rgba(255,120,230,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, w, h);
  rg = g.createRadialGradient(0, h, 4, 0, h, w * 0.45);
  rg.addColorStop(0, 'rgba(22,6,48,0.85)');
  rg.addColorStop(1, 'rgba(22,6,48,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, w, h);

  g.lineCap = 'round';
  const targets = [[52, -24], [104, 0], [162, 16], [214, 44], [248, 96], [256, 164], [236, 222]];
  for (const [tx, ty] of targets) {
    g.strokeStyle = 'rgba(40,10,88,0.8)';
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(2, h - 2);
    g.quadraticCurveTo(tx * 0.5, h - (h - ty) * 0.6, tx, h - ty);
    g.stroke();
    g.strokeStyle = 'rgba(255,130,230,0.4)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(2, h - 2);
    g.quadraticCurveTo(tx * 0.5, h - (h - ty) * 0.6, tx, h - ty);
    g.stroke();
  }
  for (const rad of [78, 132, 186, 228]) {
    g.strokeStyle = 'rgba(206,160,255,0.32)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, h, rad, -Math.PI / 2, 0);
    g.stroke();
  }
  for (const [sx, sy, r] of [[180, 50, 3], [210, 110, 2.4], [150, 90, 2], [228, 160, 2.6], [120, 40, 2], [196, 186, 2.2], [90, 26, 1.8]]) {
    circle(g, sx, sy, r, 'rgba(255,220,255,0.85)');
  }
}

/** 由 Shape 构建翅面几何体，并把 UV 规范到 0..1（u=0 在翅根，v=0 在翅根）。 */
function wingGeo(key, side, build) {
  return cached(`wing_${key}_${side}`, () => {
    const shape = new THREE.Shape();
    build(shape, side);
    const g = new THREE.ShapeGeometry(shape, 16);
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const spanX = Math.max(1e-5, bb.max.x - bb.min.x);
    const spanY = Math.max(1e-5, bb.max.y - bb.min.y);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const x = uv.getX(i);
      const y = uv.getY(i);
      const u = side < 0 ? (bb.max.x - x) / spanX : (x - bb.min.x) / spanX;
      uv.setXY(i, u, (y - bb.min.y) / spanY);
    }
    uv.needsUpdate = true;
    return g;
  });
}

const buildLocustWing = (shape, s) => {
  // 削尖后掠的窄翅：背面形成箭头轮廓，翅膜半透明露出腹节与折腿
  shape.moveTo(0, 0);
  shape.bezierCurveTo(s * 0.12, 0.02, s * 0.24, 0.18, s * 0.26, 0.44);
  shape.bezierCurveTo(s * 0.27, 0.66, s * 0.18, 0.86, s * 0.06, 0.97);
  shape.bezierCurveTo(s * 0.0, 0.78, s * -0.05, 0.36, 0, 0);
};

const buildAphidWing = (shape, s) => {
  shape.moveTo(0, 0);
  shape.bezierCurveTo(s * 0.1, 0.02, s * 0.2, 0.12, s * 0.2, 0.26);
  shape.bezierCurveTo(s * 0.2, 0.36, s * 0.12, 0.44, s * 0.05, 0.46);
  shape.bezierCurveTo(s * 0.0, 0.34, s * -0.04, 0.14, 0, 0);
};

const buildBeetleWing = (shape, s) => {
  shape.moveTo(0, 0);
  shape.bezierCurveTo(s * 0.16, 0.02, s * 0.3, 0.14, s * 0.32, 0.32);
  shape.bezierCurveTo(s * 0.33, 0.46, s * 0.24, 0.58, s * 0.12, 0.6);
  shape.bezierCurveTo(s * 0.04, 0.44, s * 0.0, 0.2, 0, 0);
};

const buildMothUpperWing = (shape, s) => {
  shape.moveTo(0, 0);
  shape.bezierCurveTo(s * 0.2, 0.02, s * 0.46, 0.1, s * 0.62, 0.26);
  shape.bezierCurveTo(s * 0.7, 0.38, s * 0.66, 0.52, s * 0.56, 0.57);
  shape.bezierCurveTo(s * 0.46, 0.62, s * 0.36, 0.52, s * 0.28, 0.44);
  shape.bezierCurveTo(s * 0.16, 0.34, s * 0.06, 0.18, 0, 0);
};

const buildMothLowerWing = (shape, s) => {
  shape.moveTo(0, 0);
  shape.bezierCurveTo(s * 0.18, 0.02, s * 0.38, 0.06, s * 0.48, 0.2);
  shape.bezierCurveTo(s * 0.55, 0.31, s * 0.48, 0.45, s * 0.36, 0.47);
  shape.bezierCurveTo(s * 0.24, 0.49, s * 0.12, 0.32, 0, 0);
};

const buildKingWing = (shape, s) => {
  shape.moveTo(0, 0);
  shape.bezierCurveTo(s * 0.3, 0.02, s * 0.72, 0.1, s * 0.94, 0.34);
  shape.bezierCurveTo(s * 1.02, 0.48, s * 0.92, 0.66, s * 0.74, 0.72);
  shape.bezierCurveTo(s * 0.62, 0.76, s * 0.48, 0.66, s * 0.38, 0.56);
  shape.bezierCurveTo(s * 0.24, 0.42, s * 0.08, 0.2, 0, 0);
};

/* ============================================================
 *  1. 青蚜虫 — 饱满青柠绿分节圆腹 / 深绿背纹 / 大眼高光 / 球头触角 / 六条关节小短腿
 * ============================================================ */

function createAphid() {
  const { group, rig, mats, reg } = makeBugBase();

  // 腹部亮黄绿（#B2E944 系）与深绿头胸（#24613F）拉开明度对比，避免与草地融色
  const bodyMat = reg(toonMat(0xb6ee46, { emissive: 0x3a6a10, emissiveIntensity: 0.22 }));
  const sheenMat = reg(toonMat(0xe4ff98, { emissive: 0x7a9a20, emissiveIntensity: 0.3 }));
  const ringMat = reg(toonMat(0x8ed63e));
  const stripeMat = reg(toonMat(0x52912f));
  const thoraxMat = reg(toonMat(0x2b6e48, { emissive: 0x0e2a1a, emissiveIntensity: 0.2 }));
  const headMat = reg(toonMat(0x24613f, { emissive: 0x0c2616, emissiveIntensity: 0.22 }));
  const legMat = reg(toonMat(0x24613f));
  const tipMat = reg(toonMat(0xeaff8f, { emissive: 0x9fe04a, emissiveIntensity: 0.65 }));
  const eyeWhiteMat = reg(toonMat(0xfff6bf));
  const pupilMat = reg(toonMat(0x25232b));
  const glintMat = reg(basicMat(0xffffff));
  const blushMat = reg(toonMat(0xff8f7a, { emissive: 0x8a2a1a, emissiveIntensity: 0.28 }));
  const mouthMat = reg(toonMat(0x1c3a26));
  const wingMat = reg(toonMat(0xddf8b1, {
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x6a8a2a,
    emissiveIntensity: 0.2,
  }));

  // —— 圆腹（主球 + 描边）
  addPart(rig, sph(22, 16), bodyMat, { p: [0, 0.35, -0.08], s: [0.31, 0.285, 0.35], outline: 1.055 });
  // 顶部浅色高光（果冻感）
  addPart(rig, sph(16, 10), sheenMat, { p: [0, 0.512, 0.01], s: [0.15, 0.075, 0.18], r: [-0.12, 0, 0] });
  // 分节环带（两道凸起环）
  const ringsGeo = mergedGeo('aphid_rings', [
    { geo: tor(0.07, 8, 26), p: [0, 0.35, -0.25], s: [0.282, 0.259, 0.32] },
    { geo: tor(0.07, 8, 26), p: [0, 0.35, 0.035], s: [0.303, 0.279, 0.32] },
  ]);
  addPart(rig, ringsGeo, ringMat);
  // 深绿背纹：脊背长斑 + 两侧小点
  const dorsalGeo = mergedGeo('aphid_dorsal', [
    { geo: sph(14, 10), p: [0, 0.6, -0.11], s: [0.1, 0.05, 0.24], r: [-0.05, 0, 0] },
    { geo: sph(12, 8), p: [0, 0.545, -0.32], s: [0.075, 0.045, 0.11], r: [-0.3, 0, 0] },
    { geo: sph(10, 8), p: [-0.14, 0.565, 0.02], s: [0.055, 0.028, 0.075], r: [0, 0, -0.35] },
    { geo: sph(10, 8), p: [0.14, 0.565, 0.02], s: [0.055, 0.028, 0.075], r: [0, 0, 0.35] },
  ]);
  addPart(rig, dorsalGeo, stripeMat);

  // —— 深绿胸节 + 头
  addPart(rig, sph(18, 14), thoraxMat, { p: [0, 0.33, 0.17], s: [0.235, 0.215, 0.21], outline: 1.06 });
  addPart(rig, sph(20, 16), headMat, { p: [0, 0.37, 0.375], s: [0.205, 0.195, 0.185], outline: 1.06 });

  // —— 大眼 + 更大高光 + 腮红 + 微笑
  for (const side of [-1, 1]) {
    addPart(rig, sph(14, 10), eyeWhiteMat, {
      p: [side * 0.108, 0.41, 0.505],
      r: [0, side * 0.28, 0],
      s: [0.08, 0.092, 0.05],
    });
    addPart(rig, sph(12, 8), pupilMat, {
      p: [side * 0.102, 0.405, 0.54],
      r: [0, side * 0.28, 0],
      s: [0.05, 0.06, 0.03],
    });
    addPart(rig, sph(8, 6), glintMat, {
      p: [side * 0.083, 0.438, 0.562],
      s: [0.028, 0.032, 0.014],
    });
    addPart(rig, sph(10, 8), blushMat, {
      p: [side * 0.152, 0.332, 0.492],
      r: [-0.1, side * 0.55, -side * 0.15],
      s: [0.042, 0.025, 0.016],
    });
  }
  const smileGeo = cached('aphid_smile', () => new THREE.TorusGeometry(1, 0.17, 6, 12, Math.PI * 0.85));
  addPart(rig, smileGeo, mouthMat, {
    p: [0, 0.302, 0.552],
    r: [0, 0, Math.PI + (Math.PI - Math.PI * 0.85) / 2],
    s: [0.062, 0.045, 0.05],
  });

  // —— 触角（球头，独立转轴便于摆动）
  const antGeo = (side) => sweepGeo(
    `aphid_ant_${side}`,
    [[0, 0, 0], [side * 0.03, 0.1, 0.03], [side * 0.075, 0.19, 0.085], [side * 0.1, 0.25, 0.13]],
    [0.026, 0.021, 0.016, 0.011],
    10,
    7
  );
  const ants = [];
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(side * 0.085, 0.53, 0.4);
    rig.add(g);
    addPart(g, antGeo(side), legMat);
    addPart(g, sph(12, 10), tipMat, { p: [side * 0.1, 0.25, 0.13], s: [0.064, 0.064, 0.064] });
    ants.push(g);
  }

  // —— 薄翼（下落展开快速扇动，爬行/啃咬收拢贴背）
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.075, 0.5, -0.05);
    rig.add(pivot);
    const mesh = addPart(pivot, wingGeo('aphid', side, buildAphidWing), wingMat, {
      r: [-Math.PI / 2, 0, -side * 0.1],
    });
    mesh.renderOrder = 2;
    wings.push({ pivot, side, baseYaw: side * 0.22 });
  }

  // —— 六条关节小短腿（前足外张约 10°）
  const legGeo = (side) => sweepGeo(
    `aphid_leg_${side}`,
    [[0, 0, 0], [side * 0.115, 0.02, 0], [side * 0.185, -0.085, 0.012], [side * 0.175, -0.17, 0.03]],
    [0.05, 0.046, 0.038, 0.022],
    10,
    7
  );
  const hips = [
    [-0.21, 0.25, 0.2, 0.28, 0.17], [0.21, 0.25, 0.2, -0.28, -0.17],
    [-0.225, 0.23, 0.02, 0, 0], [0.225, 0.23, 0.02, 0, 0],
    [-0.215, 0.235, -0.17, -0.38, 0], [0.215, 0.235, -0.17, 0.38, 0],
  ];
  const legs = addLegs(rig, legMat, legGeo(-1), legGeo(1), hips, 1.15);

  addShadow(group, mats, 1.15, 1.26, 0.75);

  let pitch = 0.08;
  let posY = 0;
  let lunge = 0;
  let roll = 0;
  let deploy = 0;

  const update = (tIn, dtIn, st) => {
    const t = Number.isFinite(tIn) ? tIn : 0;
    const dt = Number.isFinite(dtIn) ? Math.min(Math.max(dtIn, 0), 0.1) : 0;
    const { state, speed, seed } = readState(st);
    const mode = state === 'fall' || state === 'bite' ? state : 'seek';
    const walk = t * (10 + Math.min(speed, 2.6) * 3.2) + seed;
    const wb = t * 25.13 + seed; // 0.25s 一次啃咬
    const pulse = Math.pow(Math.max(0, Math.sin(wb)), 1.4);

    let tPitch, tY, tZ, tRoll;
    if (mode === 'fall') {
      tPitch = 0.36 + Math.sin(t * 9 + seed) * 0.08; // 约 21° 前倾俯冲
      tY = 0.03 + Math.abs(Math.sin(t * 11 + seed)) * 0.05;
      tZ = 0;
      tRoll = Math.sin(t * 13 + seed) * 0.26;
    } else if (mode === 'bite') {
      tPitch = 0.16 + pulse * 0.24;
      tY = Math.abs(Math.sin(wb)) * 0.02 - pulse * 0.015;
      tZ = pulse * 0.11;
      tRoll = Math.sin(wb * 0.5) * 0.07;
    } else {
      tPitch = 0.08 + Math.sin(walk * 2) * 0.025;
      tY = Math.abs(Math.sin(walk)) * 0.04;
      tZ = 0;
      tRoll = Math.sin(walk) * 0.14;
    }
    pitch = damp(pitch, tPitch, dt, 12);
    posY = damp(posY, tY, dt, 14);
    lunge = damp(lunge, tZ, dt, 18);
    roll = damp(roll, tRoll, dt, 14);

    rig.position.set(0, posY, lunge);
    rig.rotation.set(
      pitch,
      mode === 'fall' ? Math.sin(t * 7 + seed) * 0.25 : Math.sin(walk * 0.5 + seed) * 0.06,
      roll
    );
    // 啃咬时腹部晚半拍挤压约 5%
    const squash = mode === 'bite' ? Math.max(0, Math.sin(wb - 0.7)) * 0.055 : 0;
    rig.scale.set(1 + squash * 0.8, 1 - squash, 1 + squash * 0.3);

    // 薄翼：下落展开快速扇动，落地平滑收拢贴背
    deploy = damp(deploy, mode === 'fall' ? 1 : 0, dt, 13);
    const flap = deploy * (0.5 + Math.sin(t * 46 + seed) * 0.5);
    for (const w of wings) {
      w.pivot.rotation.set(0, w.baseYaw, w.side * (0.05 + flap));
      w.pivot.scale.setScalar(0.55 + 0.45 * deploy);
    }

    animLegs(legs, mode, t, walk, 0.5);

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const g = ants[i];
      if (mode === 'fall') {
        g.rotation.set(-0.55 + Math.sin(t * 20 + i * 1.5) * 0.18, 0, side * 0.22 + Math.sin(t * 16 + i) * 0.12);
      } else if (mode === 'bite') {
        g.rotation.set(0.18 + pulse * 0.55 + Math.sin(wb * 0.5 + i * 2) * 0.1, 0, side * 0.12 + Math.sin(wb + i) * 0.12);
      } else {
        g.rotation.set(0.26 + Math.sin(t * 4.6 + seed + i * 1.3) * 0.14, 0, side * 0.1 + Math.sin(t * 3.2 + seed + i) * 0.1);
      }
    }
  };

  return finish(group, rig, mats, update);
}

/* ============================================================
 *  2. 赤壳甲虫 — 宝石红鞘翅（中缝/斑点/高光条）/ 深紫胸甲与头 / 小叉角 / 琥珀眼 / 六条粗腿
 * ============================================================ */

function createBeetle() {
  const { group, rig, mats, reg } = makeBugBase();

  const shellMat = reg(toonMat(0xe8392f, { emissive: 0x5e0a0c, emissiveIntensity: 0.3 }));
  const shellDark = reg(toonMat(0x632034, { emissive: 0x240610, emissiveIntensity: 0.2 }));
  // 弯月反光 #FFAB80
  const shellHi = reg(toonMat(0xffab80, { emissive: 0xff7a4a, emissiveIntensity: 0.4 }));
  const underMat = reg(toonMat(0x38213e));
  const pronotumMat = reg(toonMat(0x4a2666, { emissive: 0x220e3a, emissiveIntensity: 0.3 }));
  const pronotumHi = reg(toonMat(0xa274dc, { emissive: 0x5a2a9a, emissiveIntensity: 0.42 }));
  const headMat = reg(toonMat(0x38213e, { emissive: 0x180a20, emissiveIntensity: 0.25 }));
  const hornMat = reg(toonMat(0x6e42a8, { emissive: 0x3a1a72, emissiveIntensity: 0.42 }));
  const legMat = reg(toonMat(0x2c1838));
  const eyeMat = reg(toonMat(0xffb837, { emissive: 0xff8a10, emissiveIntensity: 0.9 }));
  const pupilMat = reg(toonMat(0x2a1408));
  const glintMat = reg(basicMat(0xffffff));
  const membraneMat = reg(toonMat(0xffb27a, {
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x9a3a10,
    emissiveIntensity: 0.28,
  }));

  // —— 柔软腹部底壳（鞘翅张开时露出）
  addPart(rig, sph(18, 12), underMat, { p: [0, 0.33, 0.0], s: [0.3, 0.24, 0.38] });

  // —— 左右鞘翅（独立转轴：合拢时宝石红甲壳，下落张开约 20°）
  const elytra = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.015, 0.6, 0.1);
    rig.add(pivot);
    addPart(pivot, sph(22, 16), shellMat, {
      p: [side * 0.11, -0.18, -0.16],
      s: [0.225, 0.27, 0.37],
      outline: 1.05,
    });
    // 深色圆斑（每侧两枚，合并为一个网格）
    const spotsGeo = mergedGeo(`beetle_spots_${side}`, [
      { geo: sph(12, 8), p: [side * 0.185, 0.072, -0.26], s: [0.055, 0.03, 0.07], r: [0, 0, -side * 0.42] },
      { geo: sph(12, 8), p: [side * 0.195, 0.072, -0.09], s: [0.05, 0.028, 0.06], r: [0, 0, -side * 0.45] },
    ]);
    addPart(pivot, spotsGeo, shellDark);
    // 弯月反光 #FFAB80（宽约壳宽 6–10%，沿外上缘弧线）
    const hiGeo = mergedGeo(`beetle_hi_${side}`, [
      { geo: sph(12, 8), p: [side * 0.152, 0.088, -0.17], s: [0.024, 0.018, 0.19], r: [0, 0, -side * 0.18] },
      { geo: sph(10, 6), p: [side * 0.17, 0.078, -0.02], s: [0.022, 0.016, 0.06], r: [0, 0, -side * 0.28] },
      { geo: sph(10, 6), p: [side * 0.165, 0.072, -0.31], s: [0.02, 0.014, 0.05], r: [0, 0, -side * 0.3] },
    ]);
    addPart(pivot, hiGeo, shellHi);
    elytra.push({ pivot, side, base: side * 0.1 });
  }

  // —— 中缝
  addPart(rig, sph(12, 10), shellDark, { p: [0, 0.648, -0.07], s: [0.026, 0.042, 0.35] });

  // —— 深紫胸甲（前胸背板）+ 紫晶高光
  addPart(rig, sph(20, 16), pronotumMat, { p: [0, 0.4, 0.24], s: [0.275, 0.235, 0.23], outline: 1.06 });
  const pronHiGeo = mergedGeo('beetle_pron_hi', [
    { geo: sph(14, 10), p: [0, 0.6, 0.27], s: [0.135, 0.05, 0.13], r: [-0.08, 0, 0] },
    { geo: sph(10, 8), p: [-0.17, 0.555, 0.27], s: [0.045, 0.032, 0.075], r: [0, 0, 0.45] },
  ]);
  addPart(rig, pronHiGeo, pronotumHi);

  // —— 头
  addPart(rig, sph(18, 14), headMat, { p: [0, 0.345, 0.43], s: [0.185, 0.17, 0.165], outline: 1.065 });

  // —— 小叉角（缩短约 20%，左右两支合并成一个网格）
  const hornSweep = (side) => sweepGeo(
    `beetle_horn_${side}`,
    [[0, 0, 0], [side * 0.036, 0.08, 0.048], [side * 0.06, 0.16, 0.088], [side * 0.052, 0.24, 0.14]],
    [0.06, 0.052, 0.04, 0.011],
    10,
    8
  );
  const hornGeo = mergedGeo('beetle_horn_merged', [
    { geo: hornSweep(-1), p: [-0.075, 0, 0] },
    { geo: hornSweep(1), p: [0.075, 0, 0] },
  ]);
  addPart(rig, hornGeo, hornMat, { p: [0, 0.46, 0.48], outline: 1.07 });

  // —— 琥珀眼（瞳孔与高光各合并为一个网格）
  for (const side of [-1, 1]) {
    addPart(rig, sph(14, 10), eyeMat, {
      p: [side * 0.112, 0.365, 0.535],
      r: [0, side * 0.28, 0],
      s: [0.066, 0.078, 0.046],
    });
  }
  const pupilsGeo = mergedGeo('beetle_pupils', [
    { geo: sph(10, 8), p: [-0.108, 0.365, 0.572], s: [0.024, 0.052, 0.018], r: [0, -0.28, 0] },
    { geo: sph(10, 8), p: [0.108, 0.365, 0.572], s: [0.024, 0.052, 0.018], r: [0, 0.28, 0] },
  ]);
  addPart(rig, pupilsGeo, pupilMat);
  const glintsGeo = mergedGeo('beetle_glints', [
    { geo: sph(8, 6), p: [-0.094, 0.394, 0.584], s: [0.017, 0.02, 0.011] },
    { geo: sph(8, 6), p: [0.094, 0.394, 0.584], s: [0.017, 0.02, 0.011] },
  ]);
  addPart(rig, glintsGeo, glintMat);

  // —— 小触角（末端球棒）
  const antGeo = (side) => sweepGeo(
    `beetle_ant_${side}`,
    [[0, 0, 0], [side * 0.05, 0.04, 0.03], [side * 0.09, 0.065, 0.075], [side * 0.105, 0.06, 0.115], [side * 0.1, 0.055, 0.148]],
    [0.03, 0.026, 0.03, 0.056, 0.046],
    10,
    7
  );
  const ants = [];
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(side * 0.13, 0.4, 0.5);
    rig.add(g);
    addPart(g, antGeo(side), legMat);
    ants.push(g);
  }

  // —— 烟橙膜翼（鞘翅下方，下落张开扑扇，落地收起）
  const membranes = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.16, 0.57, 0.08);
    rig.add(pivot);
    const mesh = addPart(pivot, wingGeo('beetle', side, buildBeetleWing), membraneMat, {
      r: [-Math.PI / 2, 0, -side * 0.08],
    });
    mesh.renderOrder = 2;
    membranes.push({ pivot, side, baseYaw: side * 0.28 });
  }

  // —— 六条粗腿
  const legGeo = (side) => sweepGeo(
    `beetle_leg_${side}`,
    [[0, 0, 0], [side * 0.13, 0.02, 0], [side * 0.215, -0.09, 0.015], [side * 0.205, -0.2, 0.035]],
    [0.078, 0.072, 0.06, 0.034],
    10,
    8
  );
  const hips = [
    [-0.24, 0.27, 0.2, 0.34], [0.24, 0.27, 0.2, -0.34],
    [-0.25, 0.265, 0.0, 0], [0.25, 0.265, 0.0, 0],
    [-0.24, 0.27, -0.18, -0.34], [0.24, 0.27, -0.18, 0.34],
  ];
  const legs = addLegs(rig, legMat, legGeo(-1), legGeo(1), hips, 1.1);

  addShadow(group, mats, 1.3, 1.42, 0.8);

  let open = 0;
  let deploy = 0;
  let pitch = 0.05;
  let posY = 0;
  let lunge = 0;
  let roll = 0;

  const update = (tIn, dtIn, st) => {
    const t = Number.isFinite(tIn) ? tIn : 0;
    const dt = Number.isFinite(dtIn) ? Math.min(Math.max(dtIn, 0), 0.1) : 0;
    const { state, speed, seed } = readState(st);
    const mode = state === 'fall' || state === 'bite' ? state : 'seek';
    const walk = t * (6 + Math.min(speed, 2.2) * 4) + seed;
    const wb = t * 25.13 + seed;
    const pulse = Math.pow(Math.max(0, Math.sin(wb)), 1.4);

    let tPitch, tY, tZ, tRoll;
    if (mode === 'fall') {
      tPitch = 0.38 + Math.sin(t * 8 + seed) * 0.07; // 约 22°
      tY = 0.03 + Math.abs(Math.sin(t * 9 + seed)) * 0.04;
      tZ = 0;
      tRoll = Math.sin(t * 9 + seed) * 0.14;
    } else if (mode === 'bite') {
      tPitch = 0.08 + pulse * 0.24;
      tY = Math.abs(Math.sin(wb)) * 0.02 - pulse * 0.028;
      tZ = pulse * 0.12;
      tRoll = Math.sin(wb * 0.5) * 0.05;
    } else {
      tPitch = 0.05 + Math.sin(walk * 2) * 0.02;
      tY = Math.abs(Math.sin(walk)) * 0.028;
      tZ = 0;
      tRoll = Math.sin(walk) * 0.12;
    }
    pitch = damp(pitch, tPitch, dt, 11);
    posY = damp(posY, tY, dt, 14);
    lunge = damp(lunge, tZ, dt, 18);
    roll = damp(roll, tRoll, dt, 13);
    rig.position.set(0, posY, lunge);
    rig.rotation.set(
      pitch,
      mode === 'fall' ? Math.sin(t * 5 + seed) * 0.1 : Math.sin(walk * 0.5 + seed) * 0.05,
      roll
    );

    // 鞘翅开合（平滑过渡；只叠加在基准角上）
    const targetOpen = mode === 'fall'
      ? 0.36 + Math.sin(t * 26 + seed) * 0.1
      : mode === 'bite'
        ? 0.045 + pulse * 0.03
        : 0.025 + Math.sin(t * 3 + seed) * 0.015;
    open = damp(open, targetOpen, dt, 11);
    for (const e of elytra) {
      e.pivot.rotation.z = e.base + e.side * open;
      e.pivot.rotation.x = mode === 'fall' ? -0.06 : 0;
    }

    // 膜翼：下落张开扑扇，落地收起
    deploy = damp(deploy, mode === 'fall' ? 1 : 0, dt, 12);
    const flap = deploy * (0.45 + Math.sin(t * 46 + seed) * 0.42);
    for (const w of membranes) {
      w.pivot.rotation.set(0, w.baseYaw, w.side * (0.08 + flap));
      w.pivot.scale.setScalar(0.2 + 0.8 * deploy);
    }

    animLegs(legs, mode, t, walk, 0.42);

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const g = ants[i];
      if (mode === 'fall') g.rotation.set(-0.45 + Math.sin(t * 20 + i * 1.5) * 0.18, 0, side * 0.15);
      else if (mode === 'bite') g.rotation.set(0.15 + pulse * 0.4 + Math.sin(wb + i) * 0.1, 0, side * 0.1 + Math.sin(wb * 0.5 + i) * 0.08);
      else g.rotation.set(0.2 + Math.sin(t * 5 + seed + i * 1.4) * 0.16, 0, side * 0.1 + Math.sin(t * 4 + seed + i) * 0.1);
    }
  };

  return finish(group, rig, mats, update);
}

/* ============================================================
 *  3. 飞蝗 — 金橄榄细长分节身体 / 两段大折腿 / 带翅脉半透明翅 / 大眼长触角 / 俯冲箭头轮廓
 * ============================================================ */

function createLocust() {
  const { group, rig, mats, reg } = makeBugBase();

  const bodyMat = reg(toonMat(0xbcd13e, { emissive: 0x3a3a08, emissiveIntensity: 0.22 }));
  const bodyDark = reg(toonMat(0x7f9428));
  const stripeMat = reg(toonMat(0x5c7424));
  const headMat = reg(toonMat(0xb2c83a, { emissive: 0x333808, emissiveIntensity: 0.2 }));
  const hiMat = reg(toonMat(0xe6e94f, { emissive: 0x8a8a20, emissiveIntensity: 0.34 }));
  const legMat = reg(toonMat(0x9bb23a, { emissive: 0x2c3008, emissiveIntensity: 0.16 }));
  const kneeMat = reg(toonMat(0x536923, { emissive: 0x1a2208, emissiveIntensity: 0.22 }));
  const tipMat = reg(toonMat(0xffd45a, { emissive: 0xffa020, emissiveIntensity: 0.42 }));
  const eyeMat = reg(toonMat(0xfff0a1, { emissive: 0xd9a72a, emissiveIntensity: 0.42 }));
  const pupilMat = reg(toonMat(0x33251d));
  const glintMat = reg(basicMat(0xffffff));

  const wingTex = makeCanvasTex('locustWing', 128, 256, drawLocustWing);
  const wingMat = reg(toonMat(wingTex ? 0xffffff : 0xdfe97e, {
    map: wingTex || undefined,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x6a7a1e,
    emissiveIntensity: 0.2,
  }));

  // —— 细长分节腹部 + 尾锥
  addPart(rig, sph(20, 14), bodyMat, { p: [0, 0.36, -0.16], s: [0.22, 0.19, 0.36], outline: 1.055 });
  addPart(rig, cone(12), bodyDark, { p: [0, 0.34, -0.55], r: [-Math.PI / 2, 0, 0], s: [0.085, 0.26, 0.085] });
  const abDetail = mergedGeo('locust_abdetail', [
    { geo: tor(0.07, 8, 26), p: [0, 0.36, -0.3], s: [0.213, 0.184, 0.34] },
    { geo: tor(0.07, 8, 26), p: [0, 0.36, -0.02], s: [0.226, 0.196, 0.34] },
    { geo: sph(14, 10), p: [0, 0.535, -0.18], s: [0.085, 0.045, 0.3], r: [-0.03, 0, 0] },
  ]);
  addPart(rig, abDetail, stripeMat);

  // —— 胸甲 + 鞍状高光 + 颈环
  addPart(rig, sph(18, 14), bodyMat, { p: [0, 0.4, 0.14], s: [0.225, 0.215, 0.24], outline: 1.055 });
  addPart(rig, sph(14, 10), hiMat, { p: [0, 0.595, 0.13], s: [0.135, 0.05, 0.19], r: [-0.06, 0, 0] });
  addPart(rig, tor(0.1, 8, 20), bodyDark, { p: [0, 0.435, 0.27], s: [0.155, 0.145, 0.13] });

  // —— 头 + 口器
  addPart(rig, sph(18, 14), headMat, { p: [0, 0.44, 0.37], s: [0.185, 0.19, 0.175], outline: 1.06 });
  addPart(rig, sph(12, 8), bodyDark, { p: [0, 0.36, 0.53], s: [0.085, 0.06, 0.07] });

  // —— 大眼
  for (const side of [-1, 1]) {
    addPart(rig, sph(14, 10), eyeMat, {
      p: [side * 0.125, 0.48, 0.465],
      r: [0, side * 0.32, 0],
      s: [0.082, 0.098, 0.058],
    });
  }
  const pupilsGeo = mergedGeo('locust_pupils', [
    { geo: sph(10, 8), p: [-0.132, 0.478, 0.512], r: [0, -0.32, 0], s: [0.04, 0.055, 0.022] },
    { geo: sph(10, 8), p: [0.132, 0.478, 0.512], r: [0, 0.32, 0], s: [0.04, 0.055, 0.022] },
  ]);
  addPart(rig, pupilsGeo, pupilMat);
  const glintsGeo = mergedGeo('locust_glints', [
    { geo: sph(8, 6), p: [-0.113, 0.512, 0.524], s: [0.019, 0.022, 0.011] },
    { geo: sph(8, 6), p: [0.113, 0.512, 0.524], s: [0.019, 0.022, 0.011] },
  ]);
  addPart(rig, glintsGeo, glintMat);

  // —— 长触角（独立转轴）
  const antGeo = (side) => sweepGeo(
    `locust_ant_${side}`,
    [[0, 0, 0], [side * 0.025, 0.13, 0.04], [side * 0.075, 0.25, 0.1], [side * 0.15, 0.33, 0.17], [side * 0.24, 0.37, 0.25]],
    [0.026, 0.023, 0.019, 0.015, 0.007],
    12,
    7
  );
  const ants = [];
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(side * 0.075, 0.57, 0.43);
    rig.add(g);
    addPart(g, antGeo(side), legMat);
    ants.push(g);
  }

  // —— 半透明带翅脉的窄翅（削尖后掠，独立转轴）
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.115, 0.555, 0.1);
    rig.add(pivot);
    const mesh = addPart(pivot, wingGeo('locust', side, buildLocustWing), wingMat, {
      r: [-Math.PI / 2, 0, -side * 0.1],
    });
    mesh.renderOrder = 2;
    wings.push({ pivot, side, baseYaw: side * 0.24 });
  }

  // —— 两段式大折腿：后膝外移并抬出翅缘，膝节加深 #536923
  const hind = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.2, 0.42, -0.02);
    rig.add(pivot);
    const femurGeo = sweepGeo(
      `locust_femur_${side}`,
      [[0, 0, 0], [side * 0.12, 0.085, -0.11], [side * 0.26, 0.115, -0.25]],
      [0.082, 0.1, 0.078],
      10,
      9
    );
    addPart(pivot, femurGeo, legMat);
    const kneePos = [side * 0.26, 0.115, -0.25];
    const tibiaSweep = sweepGeo(
      `locust_tibia_${side}`,
      [[0, 0, 0], [side * 0.02, -0.18, 0.1], [side * 0.045, -0.42, 0.22]],
      [0.052, 0.04, 0.026],
      10,
      7
    );
    const kneeGeo = mergedGeo(`locust_knee_${side}`, [
      { geo: sph(12, 9), p: kneePos, s: [0.095, 0.095, 0.095] },
      { geo: tibiaSweep, p: kneePos },
    ]);
    addPart(pivot, kneeGeo, kneeMat);
    addPart(pivot, sph(10, 8), tipMat, {
      p: [side * 0.305, -0.355, 0.02],
      r: [0, side * 0.15, 0],
      s: [0.052, 0.034, 0.135],
    });
    hind.push({ pivot, side });
  }

  // —— 前中足（四条小短腿）
  const smallLegGeo = (side) => sweepGeo(
    `locust_leg_${side}`,
    [[0, 0, 0], [side * 0.09, 0.02, 0], [side * 0.15, -0.07, 0.01], [side * 0.15, -0.16, 0.03]],
    [0.038, 0.034, 0.027, 0.017],
    9,
    6
  );
  const hips = [
    [-0.185, 0.22, 0.17, 0.34], [0.185, 0.22, 0.17, -0.34],
    [-0.195, 0.215, 0.03, 0.08], [0.195, 0.215, 0.03, -0.08],
  ];
  const legs = addLegs(rig, legMat, smallLegGeo(-1), smallLegGeo(1), hips, 1.05);

  addShadow(group, mats, 1.1, 1.5, 0.72);

  let pitch = 0.09;
  let posY = 0;
  let lunge = 0;
  let roll = 0;
  let flapAmp = 0.03;

  const update = (tIn, dtIn, st) => {
    const t = Number.isFinite(tIn) ? tIn : 0;
    const dt = Number.isFinite(dtIn) ? Math.min(Math.max(dtIn, 0), 0.1) : 0;
    const { state, speed, seed } = readState(st);
    const mode = state === 'fall' || state === 'bite' ? state : 'seek';
    const walk = t * (10 + Math.min(speed, 2.6) * 5) + seed;
    const wb = t * 25.13 + seed;
    const pulse = Math.pow(Math.max(0, Math.sin(wb)), 1.4);

    let tPitch, tY, tZ, tRoll;
    if (mode === 'fall') {
      tPitch = 0.4 + Math.sin(t * 10 + seed) * 0.07; // 约 23° 俯冲
      tY = 0.02 + Math.abs(Math.sin(t * 10 + seed)) * 0.03;
      tZ = 0;
      tRoll = Math.sin(t * 9 + seed) * 0.12;
    } else if (mode === 'bite') {
      tPitch = 0.14 + pulse * 0.26;
      tY = Math.abs(Math.sin(wb)) * 0.02;
      tZ = pulse * 0.12;
      tRoll = Math.sin(wb * 0.5) * 0.06;
    } else {
      tPitch = 0.09 + Math.sin(walk * 2) * 0.025;
      tY = Math.abs(Math.sin(walk)) * 0.032;
      tZ = 0;
      tRoll = Math.sin(walk) * 0.1;
    }
    pitch = damp(pitch, tPitch, dt, 12);
    posY = damp(posY, tY, dt, 14);
    lunge = damp(lunge, tZ, dt, 18);
    roll = damp(roll, tRoll, dt, 14);
    rig.position.set(0, posY, lunge);
    rig.rotation.set(
      pitch,
      mode === 'fall' ? Math.sin(t * 7 + seed) * 0.1 : Math.sin(walk * 0.5 + seed) * 0.05,
      roll
    );

    // 翅：下落完全展开高频扑扇；落地平滑收拢
    flapAmp = damp(flapAmp, mode === 'fall' ? 0.58 : mode === 'bite' ? 0.12 : 0.03, dt, 10);
    const osc = mode === 'fall'
      ? 0.95 + Math.sin(t * 48 + seed) * 0.95
      : mode === 'bite'
        ? 0.7 + Math.sin(t * 28 + seed) * 0.8
        : 0.7 + Math.sin(t * 12 + seed) * 0.5;
    const flap = flapAmp * osc;
    for (const w of wings) {
      w.pivot.rotation.set(0, w.baseYaw, w.side * (0.06 + flap));
    }

    // 大折腿：下落向后拉直，爬行快速蹬伸，啃咬撑地
    for (const h of hind) {
      if (mode === 'fall') {
        h.pivot.rotation.set(-0.45 + Math.sin(t * 14 + h.side) * 0.08, 0, h.side * 0.22);
      } else if (mode === 'bite') {
        h.pivot.rotation.set(-0.16 + pulse * 0.14 + Math.sin(wb + h.side) * 0.04, 0, h.side * 0.1);
      } else {
        h.pivot.rotation.set(
          Math.sin(walk + (h.side > 0 ? Math.PI : 0)) * 0.42,
          0,
          h.side * 0.1 + Math.abs(Math.sin(walk * 0.5)) * 0.05
        );
      }
    }
    animLegs(legs, mode, t, walk, 0.42);

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const g = ants[i];
      if (mode === 'fall') g.rotation.set(-0.5 + Math.sin(t * 16 + i * 1.4) * 0.16, 0, side * 0.14 + Math.sin(t * 12 + i) * 0.08);
      else if (mode === 'bite') g.rotation.set(0.32 + pulse * 0.3 + Math.sin(wb + i * 1.4) * 0.18, 0, side * 0.1 + Math.sin(wb * 0.5 + i) * 0.1);
      else g.rotation.set(0.28 + Math.sin(t * 3.8 + seed + i * 1.4) * 0.14, 0, side * 0.1 + Math.sin(t * 2.8 + seed + i) * 0.08);
    }
  };

  return finish(group, rig, mats, update);
}

/* ============================================================
 *  4. 金翅蛾 — 奶油金绒毛身体 / 宽大扇形金翅（翅斑/眼斑）/ 羽状触角 / 金色柔光
 * ============================================================ */

function createMoth() {
  const { group, rig, mats, reg } = makeBugBase();

  const fluffMat = reg(toonMat(0xfff1bf, { emissive: 0x8a6420, emissiveIntensity: 0.24 }));
  const fluffLight = reg(toonMat(0xfff9e0, { emissive: 0xb08a3a, emissiveIntensity: 0.26 }));
  const bodyGold = reg(toonMat(0xffc334, { emissive: 0xa35a00, emissiveIntensity: 0.46 }));
  const bandMat = reg(toonMat(0xd9821c, { emissive: 0x6a3a06, emissiveIntensity: 0.25 }));
  const headMat = reg(toonMat(0xffe6a8, { emissive: 0x8a6420, emissiveIntensity: 0.24 }));
  const eyeMat = reg(toonMat(0x2a1812, { emissive: 0x120806, emissiveIntensity: 0.3 }));
  const glintMat = reg(basicMat(0xffffff));
  const blushMat = reg(toonMat(0xffb08a, { emissive: 0x8a3a1a, emissiveIntensity: 0.22 }));
  const antMat = reg(toonMat(0xffd45a, { emissive: 0xc98a14, emissiveIntensity: 0.5 }));
  const legMat = reg(toonMat(0x8a5a20));

  const upperTex = makeCanvasTex('mothUpperWing', 256, 256, drawMothUpperWing);
  const lowerTex = makeCanvasTex('mothLowerWing', 256, 256, drawMothLowerWing);
  const wingUpperMat = reg(toonMat(upperTex ? 0xffffff : 0xffc84a, {
    map: upperTex || undefined,
    transparent: true,
    opacity: 0.98,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x9a6410,
    emissiveIntensity: 0.3,
  }));
  const wingLowerMat = reg(toonMat(lowerTex ? 0xffffff : 0xffd86a, {
    map: lowerTex || undefined,
    transparent: true,
    opacity: 0.98,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x9a6410,
    emissiveIntensity: 0.26,
  }));

  // —— 绒毛胸节
  addPart(rig, sph(18, 14), fluffMat, { p: [0, 0.43, 0.06], s: [0.215, 0.205, 0.245], outline: 1.055 });
  // 颈部与背部绒球（合并为一个网格）
  const fluffGeo = mergedGeo('moth_fluff', [
    { geo: sph(12, 8), p: [-0.16, 0.44, 0.22], s: [0.09, 0.09, 0.09] },
    { geo: sph(12, 8), p: [0.16, 0.44, 0.22], s: [0.09, 0.09, 0.09] },
    { geo: sph(12, 8), p: [-0.09, 0.52, 0.24], s: [0.085, 0.085, 0.085] },
    { geo: sph(12, 8), p: [0.09, 0.52, 0.24], s: [0.085, 0.085, 0.085] },
    { geo: sph(12, 8), p: [0, 0.36, 0.25], s: [0.085, 0.08, 0.085] },
    { geo: sph(12, 8), p: [-0.07, 0.61, 0.06], s: [0.08, 0.075, 0.09] },
    { geo: sph(12, 8), p: [0.07, 0.61, 0.06], s: [0.08, 0.075, 0.09] },
    { geo: sph(12, 8), p: [0, 0.635, 0.0], s: [0.085, 0.08, 0.095] },
  ]);
  addPart(rig, fluffGeo, fluffLight);

  // —— 金绒腹节 + 环纹 + 尾绒
  addPart(rig, sph(18, 14), bodyGold, { p: [0, 0.4, -0.22], s: [0.16, 0.16, 0.27], outline: 1.055 });
  const bandGeo = mergedGeo('moth_bands', [
    { geo: tor(0.08, 8, 24), p: [0, 0.4, -0.15], s: [0.162, 0.162, 0.3] },
    { geo: tor(0.08, 8, 24), p: [0, 0.4, -0.31], s: [0.158, 0.158, 0.3] },
  ]);
  addPart(rig, bandGeo, bandMat);
  addPart(rig, sph(12, 10), fluffMat, { p: [0, 0.4, -0.475], s: [0.085, 0.085, 0.1] });

  // —— 头 + 大眼 + 腮红
  addPart(rig, sph(18, 14), headMat, { p: [0, 0.47, 0.36], s: [0.165, 0.165, 0.16], outline: 1.06 });
  for (const side of [-1, 1]) {
    addPart(rig, sph(14, 10), eyeMat, {
      p: [side * 0.098, 0.49, 0.475],
      r: [0, side * 0.3, 0],
      s: [0.062, 0.076, 0.046],
    });
    addPart(rig, sph(10, 8), blushMat, {
      p: [side * 0.115, 0.428, 0.462],
      r: [0, side * 0.4, 0],
      s: [0.03, 0.02, 0.014],
    });
  }
  const glintsGeo = mergedGeo('moth_glints', [
    { geo: sph(8, 6), p: [-0.082, 0.515, 0.512], s: [0.018, 0.021, 0.011] },
    { geo: sph(8, 6), p: [0.082, 0.515, 0.512], s: [0.018, 0.021, 0.011] },
    { geo: sph(8, 6), p: [-0.112, 0.468, 0.51], s: [0.009, 0.01, 0.006] },
    { geo: sph(8, 6), p: [0.112, 0.468, 0.51], s: [0.009, 0.01, 0.006] },
  ]);
  addPart(rig, glintsGeo, glintMat);

  // —— 羽状触角（羽枝与触角干合并为一个网格/侧）
  const antGeo = (side) => {
    const stem = sweepGeo(
      `moth_antstem_${side}`,
      [[0, 0, 0], [side * 0.03, 0.12, 0.045], [side * 0.075, 0.22, 0.1], [side * 0.13, 0.28, 0.16]],
      [0.024, 0.02, 0.016, 0.009],
      10,
      6
    );
    const parts = [{ geo: stem }];
    const stations = [
      [side * 0.022, 0.085, 0.03, 0.046],
      [side * 0.055, 0.16, 0.07, 0.052],
      [side * 0.09, 0.225, 0.11, 0.048],
      [side * 0.125, 0.27, 0.15, 0.038],
    ];
    for (const [sx, sy, sz, off] of stations) {
      for (const dir of [-1, 1]) {
        parts.push({
          geo: sph(10, 6),
          p: [sx + dir * off, sy + 0.008, sz],
          r: [0, 0, dir * 0.95],
          s: [0.058, 0.017, 0.024],
        });
      }
    }
    return mergedGeo(`moth_ant_${side}`, parts);
  };
  const ants = [];
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(side * 0.065, 0.585, 0.42);
    rig.add(g);
    addPart(g, antGeo(side), antMat);
    ants.push(g);
  }

  // —— 四片扇形金翅（上翅大、下翅小，独立转轴）
  const upperWings = [];
  const lowerWings = [];
  for (const side of [-1, 1]) {
    const up = new THREE.Group();
    up.position.set(side * 0.11, 0.54, 0.1);
    rig.add(up);
    const um = addPart(up, wingGeo('mothUpper', side, buildMothUpperWing), wingUpperMat, {
      r: [-Math.PI / 2, 0, -side * 0.05],
    });
    um.renderOrder = 2;
    upperWings.push({ pivot: up, side, baseYaw: side * 0.22 });

    const lo = new THREE.Group();
    lo.position.set(side * 0.1, 0.455, 0.03);
    rig.add(lo);
    const lm = addPart(lo, wingGeo('mothLower', side, buildMothLowerWing), wingLowerMat, {
      r: [-Math.PI / 2, 0, -side * 0.04],
    });
    lm.renderOrder = 1;
    lowerWings.push({ pivot: lo, side, baseYaw: side * 0.34 });
  }

  // —— 收拢的小足（四只合并为一个网格）
  const legGeo = (side) => sweepGeo(
    `moth_leg_${side}`,
    [[0, 0, 0], [side * 0.08, 0.015, 0], [side * 0.12, -0.06, 0.015], [side * 0.115, -0.115, 0.03]],
    [0.034, 0.03, 0.024, 0.014],
    8,
    6
  );
  const mothLegs = mergedGeo('moth_legs', [
    { geo: legGeo(-1), p: [-0.12, 0.29, 0.16] },
    { geo: legGeo(1), p: [0.12, 0.29, 0.16] },
    { geo: legGeo(-1), p: [-0.135, 0.285, 0.02] },
    { geo: legGeo(1), p: [0.135, 0.285, 0.02] },
  ]);
  addPart(rig, mothLegs, legMat);

  // —— 金色柔光（减弱，保持翅缘与眼斑轮廓清晰）
  const glowBig = addGlow(rig, mats, 0xffcf5a, 1.5, 0.26, [0, 0.47, -0.02]);
  const glowCore = addGlow(rig, mats, 0xfff2b8, 0.82, 0.16, [0, 0.45, 0.08]);

  addShadow(group, mats, 1.3, 1.25, 0.55);

  let pitch = 0.02;
  let posY = 0.06;
  let lunge = 0;
  let roll = 0;
  let yaw = 0;
  let flapAmp = 0.24;

  const update = (tIn, dtIn, st) => {
    const t = Number.isFinite(tIn) ? tIn : 0;
    const dt = Number.isFinite(dtIn) ? Math.min(Math.max(dtIn, 0), 0.1) : 0;
    const { state, seed } = readState(st);
    const mode = state === 'fall' || state === 'bite' ? state : 'seek';
    const wb = t * 25.13 + seed;
    const pulse = Math.pow(Math.max(0, Math.sin(wb)), 1.4);

    let tPitch, tY, tZ, tRoll, tYaw;
    if (mode === 'fall') {
      tPitch = 0.3 + Math.sin(t * 6 + seed) * 0.05; // 约 17–20° 俯冲
      tY = 0.04 + Math.sin(t * 6 + seed) * 0.03;
      tZ = 0;
      tRoll = Math.sin(t * 5 + seed) * 0.1;
      tYaw = Math.sin(t * 3 + seed) * 0.08;
    } else if (mode === 'bite') {
      tPitch = 0.1 + pulse * 0.22;
      tY = 0.06 + Math.sin(wb) * 0.025;
      tZ = pulse * 0.08;
      tRoll = Math.sin(wb * 0.5) * 0.05;
      tYaw = Math.sin(t * 5 + seed) * 0.05;
    } else {
      tPitch = Math.sin(t * 3.1 + seed) * 0.035;
      tY = 0.055 + Math.sin(t * 4.4 + seed) * 0.045;
      tZ = 0;
      tRoll = Math.sin(t * 2.6 + seed) * 0.07;
      tYaw = Math.sin(t * 2.4 + seed) * 0.06;
    }
    pitch = damp(pitch, tPitch, dt, 11);
    posY = damp(posY, tY, dt, 12);
    lunge = damp(lunge, tZ, dt, 18);
    roll = damp(roll, tRoll, dt, 12);
    yaw = damp(yaw, tYaw, dt, 10);
    rig.position.set(0, posY, lunge);
    rig.rotation.set(pitch, yaw, roll);

    // 扇翅：下落大幅开合，爬行浅 V 收拢（仍露出眼斑），啃咬快速扇动
    flapAmp = damp(flapAmp, mode === 'fall' ? 0.5 : mode === 'bite' ? 0.3 : 0.24, dt, 9);
    const osc = mode === 'fall'
      ? 0.9 + Math.sin(t * 25 + seed) * 0.95
      : mode === 'bite'
        ? 0.7 + Math.sin(t * 26 + seed) * 0.8
        : 0.65 + Math.sin(t * 21 + seed) * 0.6;
    const flap = flapAmp * osc;
    for (const w of upperWings) {
      w.pivot.rotation.set(0, w.baseYaw, w.side * (0.16 + flap));
    }
    for (const w of lowerWings) {
      w.pivot.rotation.set(0, w.baseYaw, w.side * (-0.12 + flap * 0.75));
    }

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const g = ants[i];
      if (mode === 'fall') g.rotation.set(-0.35 + Math.sin(t * 16 + i * 1.2) * 0.14, 0, side * 0.08);
      else if (mode === 'bite') g.rotation.set(0.3 + pulse * 0.3 + Math.sin(wb + i) * 0.08, 0, side * 0.06 + Math.sin(wb * 0.5 + i) * 0.06);
      else g.rotation.set(0.1 + Math.sin(t * 4 + seed + i * 1.2) * 0.14, 0, side * 0.06 + Math.sin(t * 3.2 + seed + i) * 0.1);
    }

    // 金色柔光减弱并轻微脉动
    glowBig.material.opacity = 0.22 + 0.08 * Math.sin(t * 5 + seed);
    glowBig.scale.setScalar(1.45 + 0.12 * Math.sin(t * 5 + seed));
    glowCore.material.opacity = 0.13 + 0.05 * Math.sin(t * 6.3 + seed + 1);
    glowCore.scale.setScalar(0.8 + 0.08 * Math.sin(t * 6.3 + seed + 1));
  };

  return finish(group, rig, mats, update);
}

/* ============================================================
 *  5. 独角虫王 — 深紫层叠甲壳 / 紫晶高光 + 金边 / 一体式长弯角 / 洋红大眼 / 半透明紫翼 / 肩甲尖刺 / 紫红光晕
 * ============================================================ */

function createKing() {
  const { group, rig, mats, reg } = makeBugBase();

  const shellMat = reg(toonMat(0x45217a, { emissive: 0x200a40, emissiveIntensity: 0.36 }));
  const shellMid = reg(toonMat(0x6a34aa, { emissive: 0x2e1260, emissiveIntensity: 0.38 }));
  const ridgeDeepMat = reg(toonMat(0x7a3fc4, { emissive: 0x3a1680, emissiveIntensity: 0.42 }));
  const amethystMat = reg(toonMat(0xd4acff, { emissive: 0x8448ff, emissiveIntensity: 0.6 }));
  const hornMat = reg(toonMat(0x9a6af0, { emissive: 0x5a28c8, emissiveIntensity: 0.5 }));
  const goldMat = reg(toonMat(0xffc84a, { emissive: 0xb06a00, emissiveIntensity: 0.55 }));
  const legMat = reg(toonMat(0x2a1545, { emissive: 0x12061f, emissiveIntensity: 0.25 }));
  const eyeMat = reg(toonMat(0xff3f86, { emissive: 0xff1a6a, emissiveIntensity: 1.55 }));
  const pupilMat = reg(toonMat(0x2a0a24));
  const glintMat = reg(basicMat(0xffffff));

  const wingTex = makeCanvasTex('kingWing', 256, 256, drawKingWing);
  const wingMat = reg(toonMat(wingTex ? 0xffffff : 0x9a5cff, {
    map: wingTex || undefined,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x6a2ad0,
    emissiveIntensity: 0.5,
  }));

  // —— 巨腹 + 描边
  addPart(rig, sph(24, 18), shellMat, { p: [0, 0.56, -0.18], s: [0.42, 0.38, 0.46], outline: 1.05 });

  // —— 层叠背甲（三片合并 + 描边）
  const platesGeo = mergedGeo('king_plates', [
    { geo: sph(18, 12), p: [0, 0.8, -0.1], s: [0.36, 0.2, 0.32], r: [0.12, 0, 0] },
    { geo: sph(16, 10), p: [0, 0.82, -0.38], s: [0.3, 0.17, 0.26], r: [-0.25, 0, 0] },
    { geo: sph(18, 12), p: [0, 0.7, 0.06], s: [0.38, 0.22, 0.26], r: [0.25, 0, 0] },
  ]);
  addPart(rig, platesGeo, shellMid, { outline: 1.055 });

  // —— 背脊高光：先铺一层较宽的深紫过渡弧面，再叠一条窄的紫晶高光（宽度约为原 65%）
  const ridgeDeepGeo = mergedGeo('king_ridge_deep', [
    { geo: sph(14, 10), p: [0, 0.985, -0.08], s: [0.16, 0.05, 0.21], r: [0.14, 0, 0] },
    { geo: sph(12, 8), p: [0, 0.975, -0.32], s: [0.125, 0.045, 0.15], r: [-0.24, 0, 0] },
  ]);
  addPart(rig, ridgeDeepGeo, ridgeDeepMat);
  const amethystGeo = mergedGeo('king_amethyst', [
    { geo: sph(14, 10), p: [0, 1.005, -0.08], s: [0.105, 0.05, 0.185], r: [0.14, 0, 0] },
    { geo: sph(12, 8), p: [0, 0.992, -0.32], s: [0.082, 0.042, 0.125], r: [-0.24, 0, 0] },
  ]);
  addPart(rig, amethystGeo, amethystMat);

  // —— 胸甲 + 描边
  addPart(rig, sph(20, 16), shellMat, { p: [0, 0.52, 0.1], s: [0.38, 0.32, 0.34], outline: 1.05 });

  // —— 肩甲（左右）
  for (const side of [-1, 1]) {
    addPart(rig, sph(18, 14), shellMid, {
      p: [side * 0.33, 0.66, 0.08],
      r: [0.05, 0, side * 0.38],
      s: [0.25, 0.21, 0.27],
    });
  }

  // —— 肩甲尖刺 + 背刺 + 尾刺（合并为一个网格）
  const spikeParts = [];
  for (const side of [-1, 1]) {
    spikeParts.push({ geo: cone(12), p: [side * 0.44, 0.82, 0.06], r: [0.05, 0, -side * 0.68], s: [0.09, 0.32, 0.09] });
    spikeParts.push({ geo: cone(12), p: [side * 0.37, 0.76, -0.12], r: [-0.35, 0, -side * 0.5], s: [0.075, 0.24, 0.075] });
    spikeParts.push({ geo: cone(12), p: [side * 0.15, 0.96, -0.34], r: [-0.55, 0, -side * 0.25], s: [0.075, 0.24, 0.075] });
  }
  spikeParts.push({ geo: cone(12), p: [0, 0.66, -0.62], r: [-1.2, 0, 0], s: [0.095, 0.3, 0.095] });
  addPart(rig, mergedGeo('king_spikes', spikeParts), amethystMat);

  // —— 金边（颈环 + 腰环 + 肩甲金环 + 角根金环，合并为一个网格）
  const goldParts = [
    { geo: tor(0.12, 8, 24), p: [0, 0.55, 0.33], s: [0.3, 0.26, 0.22] },
    { geo: tor(0.12, 8, 24), p: [0, 0.54, -0.04], s: [0.37, 0.315, 0.24] },
    { geo: tor(0.12, 8, 24), p: [0, 0.818, 0.552], r: [-0.876, 0, 0], s: [0.155, 0.155, 0.16] },
  ];
  for (const side of [-1, 1]) {
    goldParts.push({
      geo: tor(0.12, 8, 24),
      p: [side * 0.33, 0.66, 0.08],
      r: [0.05, 0, side * 0.38],
      s: [0.25, 0.21, 0.27],
    });
  }
  addPart(rig, mergedGeo('king_gold', goldParts), goldMat);

  // —— 头 + 脸部甲片
  addPart(rig, sph(22, 16), shellMat, { p: [0, 0.58, 0.42], s: [0.31, 0.28, 0.28], outline: 1.055 });
  addPart(rig, sph(16, 12), shellMid, { p: [0, 0.47, 0.56], s: [0.235, 0.155, 0.185] });

  // —— 发光洋红大眼（略放大更亮；瞳孔与高光各合并为一个网格）
  for (const side of [-1, 1]) {
    addPart(rig, sph(16, 12), eyeMat, {
      p: [side * 0.175, 0.665, 0.605],
      r: [0, side * 0.35, 0],
      s: [0.12, 0.135, 0.085],
    });
  }
  const pupilsGeo = mergedGeo('king_pupils', [
    { geo: sph(10, 8), p: [-0.19, 0.665, 0.682], r: [0, -0.35, 0], s: [0.036, 0.088, 0.027] },
    { geo: sph(10, 8), p: [0.19, 0.665, 0.682], r: [0, 0.35, 0], s: [0.036, 0.088, 0.027] },
  ]);
  addPart(rig, pupilsGeo, pupilMat);
  const glintsGeo = mergedGeo('king_glints', [
    { geo: sph(8, 6), p: [-0.16, 0.71, 0.695], s: [0.03, 0.034, 0.016] },
    { geo: sph(8, 6), p: [0.16, 0.71, 0.695], s: [0.03, 0.034, 0.016] },
  ]);
  addPart(rig, glintsGeo, glintMat);

  // —— 颚 + 怒眉（深色部件合并为一个网格）
  const mandSweep = (side) => sweepGeo(
    `king_mand_${side}`,
    [[0, 0, 0], [side * 0.02, -0.02, 0.09], [side * -0.03, -0.055, 0.16], [side * -0.075, -0.075, 0.2]],
    [0.08, 0.07, 0.05, 0.018],
    10,
    8
  );
  const faceDarkParts = [
    { geo: mandSweep(-1), p: [-0.135, 0.38, 0.6] },
    { geo: mandSweep(1), p: [0.135, 0.38, 0.6] },
    { geo: sph(12, 8), p: [-0.165, 0.765, 0.6], r: [0, 0, -0.28], s: [0.14, 0.05, 0.085] },
    { geo: sph(12, 8), p: [0.165, 0.765, 0.6], r: [0, 0, 0.28], s: [0.14, 0.05, 0.085] },
  ];
  addPart(rig, mergedGeo('king_faceDark', faceDarkParts), legMat);

  // —— 一体式长弯角：单根扫掠几何体，根尖相连，挂在额前同一转轴 hornGroup
  const hornGroup = new THREE.Group();
  hornGroup.position.set(0, 0.78, 0.52);
  rig.add(hornGroup);
  const hornGeo = sweepGeo(
    'king_horn',
    [[0, 0, 0], [0, 0.11, 0.09], [0, 0.25, 0.17], [0, 0.39, 0.19], [0, 0.51, 0.14], [0, 0.6, 0.04], [0, 0.625, -0.02]],
    [0.15, 0.132, 0.11, 0.088, 0.062, 0.028, 0.004],
    16,
    12
  );
  addPart(hornGroup, hornGeo, hornMat, { outline: 1.045 });

  // —— 半透明紫翼（独立转轴）
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.26, 0.74, -0.06);
    rig.add(pivot);
    const mesh = addPart(pivot, wingGeo('king', side, buildKingWing), wingMat, {
      r: [-Math.PI / 2, 0, -side * 0.08],
    });
    mesh.renderOrder = 2;
    wings.push({ pivot, side, baseYaw: side * 0.3 });
  }

  // —— 六条粗壮甲腿
  const legGeo = (side) => sweepGeo(
    `king_leg_${side}`,
    [[0, 0, 0], [side * 0.16, 0.03, 0], [side * 0.28, -0.1, 0.02], [side * 0.26, -0.3, 0.05]],
    [0.095, 0.09, 0.072, 0.04],
    10,
    8
  );
  const hips = [
    [-0.36, 0.4, 0.24, 0.34], [0.36, 0.4, 0.24, -0.34],
    [-0.37, 0.395, 0.0, 0], [0.37, 0.395, 0.0, 0],
    [-0.36, 0.4, -0.26, -0.34], [0.36, 0.4, -0.26, 0.34],
  ];
  const legs = addLegs(rig, legMat, legGeo(-1), legGeo(1), hips, 1.05);

  // —— 紫红光晕
  const glowRed = addGlow(rig, mats, 0xff3f7a, 1.6, 0.42, [0, 0.62, 0.34]);
  const glowPurple = addGlow(rig, mats, 0x9a5cff, 2.6, 0.28, [0, 0.78, -0.08]);

  addShadow(group, mats, 1.95, 2.05, 0.85);

  let pitch = 0.05;
  let posY = 0;
  let lunge = 0;
  let roll = 0;
  let flapAmp = 0.14;

  const update = (tIn, dtIn, st) => {
    const t = Number.isFinite(tIn) ? tIn : 0;
    const dt = Number.isFinite(dtIn) ? Math.min(Math.max(dtIn, 0), 0.1) : 0;
    const { state, speed, seed } = readState(st);
    const mode = state === 'fall' || state === 'bite' ? state : 'seek';
    const walk = t * (4.6 + Math.min(speed, 2.2) * 3.8) + seed;
    const wb = t * 25.13 + seed;
    const pulse = Math.pow(Math.max(0, Math.sin(wb)), 1.4);

    let tPitch, tY, tZ, tRoll;
    if (mode === 'fall') {
      tPitch = 0.34 + Math.sin(t * 6 + seed) * 0.06; // 约 20°
      tY = 0.02 + Math.abs(Math.sin(t * 8 + seed)) * 0.04;
      tZ = 0;
      tRoll = Math.sin(t * 5 + seed) * 0.08;
    } else if (mode === 'bite') {
      tPitch = 0.1 + pulse * 0.24;
      tY = Math.abs(Math.sin(wb)) * 0.025;
      tZ = pulse * 0.13;
      tRoll = Math.sin(wb * 0.5) * 0.05;
    } else {
      tPitch = 0.05 + Math.sin(walk * 2) * 0.02;
      tY = Math.abs(Math.sin(walk)) * 0.04;
      tZ = 0;
      tRoll = Math.sin(walk) * 0.085;
    }
    pitch = damp(pitch, tPitch, dt, 11);
    posY = damp(posY, tY, dt, 14);
    lunge = damp(lunge, tZ, dt, 18);
    roll = damp(roll, tRoll, dt, 13);
    rig.position.set(0, posY, lunge);
    rig.rotation.set(
      pitch,
      mode === 'fall' ? Math.sin(t * 4 + seed) * 0.07 : Math.sin(walk * 0.5 + seed) * 0.04,
      roll
    );

    // 紫翼：下落展开大幅扑扇，爬行收拢微颤
    flapAmp = damp(flapAmp, mode === 'fall' ? 0.5 : mode === 'bite' ? 0.2 : 0.14, dt, 8);
    const osc = mode === 'fall'
      ? 0.9 + Math.sin(t * 30 + seed) * 0.9
      : mode === 'bite'
        ? 0.75 + Math.sin(t * 22 + seed) * 0.75
        : 0.75 + Math.sin(t * 9 + seed) * 0.5;
    const flap = flapAmp * osc;
    for (const w of wings) {
      w.pivot.rotation.set(0, w.baseYaw, w.side * (0.14 + flap));
    }

    // 长角整体绕额前转轴摆动（一体式，不会分节）；啃咬时随头俯仰约 10°
    if (mode === 'bite') {
      hornGroup.rotation.set(-0.06 + pulse * 0.3 + Math.sin(wb * 0.5) * 0.04, 0, 0);
    } else if (mode === 'fall') {
      hornGroup.rotation.set(0.06 + Math.sin(t * 5 + seed) * 0.04, 0, 0);
    } else {
      hornGroup.rotation.set(Math.sin(t * 3 + seed) * 0.055, 0, Math.sin(t * 2.3 + seed) * 0.035);
    }

    animLegs(legs, mode, t, walk, 0.36);

    glowRed.material.opacity = 0.38 + 0.14 * Math.sin(t * 6 + seed);
    glowRed.scale.setScalar(1.6 + 0.16 * Math.sin(t * 6 + seed));
    glowPurple.material.opacity = 0.24 + 0.09 * Math.sin(t * 3.2 + seed);
    glowPurple.scale.setScalar(2.6 + 0.22 * Math.sin(t * 3.2 + seed));
  };

  return finish(group, rig, mats, update);
}

/* ============================================================
 *  工厂入口
 * ============================================================ */

const BUILDERS = {
  aphid: createAphid,
  beetle: createBeetle,
  locust: createLocust,
  moth: createMoth,
  king: createKing,
};

export function createBugModel(type) {
  const builder = BUILDERS[type] || BUILDERS.aphid;
  return builder();
}

export default createBugModel;
