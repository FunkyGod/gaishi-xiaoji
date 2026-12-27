import * as THREE from 'three';
import { basicMat, toonMat, getGlowTexture, makeGrassTexture } from './models.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const SPH = new THREE.SphereGeometry(1, 18, 12);
const SPH_LOW = new THREE.SphereGeometry(1, 12, 8);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 16);
const CONE = new THREE.ConeGeometry(1, 1, 16);
const CONE_LOW = new THREE.ConeGeometry(1, 1, 7);

function obj(parent, geo, mat, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0], shadow = false) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(p[0], p[1], p[2]);
  m.scale.set(s[0], s[1], s[2]);
  m.rotation.set(r[0], r[1], r[2]);
  m.castShadow = shadow;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function makeGlow(color, size, opacity = 0.5) {
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
  );
  sp.scale.setScalar(size);
  return sp;
}

function createPond() {
  const g = new THREE.Group();
  g.position.set(-3.68, 0, 0.42);
  const rimMat = toonMat(0x8f9a7a);
  const waterMat = toonMat(0x4fd0cf, { emissive: 0x1a7686, emissiveIntensity: 0.5 });
  const waterDeep = toonMat(0x2b9fb8, { emissive: 0x0f4c66, emissiveIntensity: 0.35 });
  // 池塘外圈
  const outer = new THREE.Mesh(new THREE.CircleGeometry(1, 36), rimMat);
  outer.rotation.x = -Math.PI / 2;
  outer.scale.set(0.92, 0.7, 1);
  outer.position.y = 0.018;
  outer.receiveShadow = true;
  g.add(outer);
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 36), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.scale.set(0.8, 0.58, 1);
  water.position.y = 0.03;
  g.add(water);
  const deep = new THREE.Mesh(new THREE.CircleGeometry(1, 28), waterDeep);
  deep.rotation.x = -Math.PI / 2;
  deep.scale.set(0.54, 0.34, 1);
  deep.position.set(-0.08, 0.034, 0.02);
  g.add(deep);
  // 水波
  const ripples = [];
  for (let i = 0; i < 2; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xd6fff7,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.78, 0.84, 36, 1, 0.25, 1.3), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.scale.set(0.8, 0.58, 1);
    ring.position.y = 0.04;
    g.add(ring);
    ripples.push({ ring, mat, phase: i * 0.5 });
  }
  // 池边石头
  const stoneMats = [toonMat(0xb8b59f), toonMat(0xd9d2b8), toonMat(0x9aa58f)];
  const stones = [
    [-0.86, -0.35, 0.22], [-0.62, -0.6, 0.17], [-0.1, -0.69, 0.2], [0.45, -0.59, 0.18],
    [0.85, -0.3, 0.22], [0.84, 0.2, 0.17], [0.5, 0.55, 0.2], [-0.15, 0.65, 0.16], [-0.7, 0.45, 0.18],
  ];
  stones.forEach(([x, z, r], i) => {
    const m = obj(g, SPH_LOW, stoneMats[i % 3], [x, 0.08, z], [r, r * 0.62, r * 0.85], [0, i, 0]);
    m.receiveShadow = true;
  });
  // 荷叶与荷花
  const lilyMat = toonMat(0x4fae65);
  const lilyMat2 = toonMat(0x7acb71);
  obj(g, CYL, lilyMat, [0.25, 0.045, 0.08], [0.19, 0.018, 0.15], [0, 0.4, 0]);
  obj(g, CYL, lilyMat2, [-0.28, 0.045, 0.16], [0.14, 0.018, 0.12], [0, -0.3, 0]);
  const lotus = new THREE.Group();
  lotus.position.set(0.25, 0.08, 0.08);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    obj(lotus, SPH_LOW, toonMat(0xffa6c4, { emissive: 0x7a2442, emissiveIntensity: 0.3 }), [Math.cos(a) * 0.06, 0.03, Math.sin(a) * 0.06], [0.07, 0.03, 0.04], [0.4, a, 0]);
  }
  obj(lotus, SPH_LOW, toonMat(0xffe27a, { emissive: 0xc28a1a, emissiveIntensity: 0.4 }), [0, 0.05, 0], [0.035, 0.035, 0.035]);
  g.add(lotus);
  return {
    group: g,
    update(t) {
      ripples.forEach(({ ring, mat, phase }, i) => {
        const k = (t * 0.28 + phase) % 1;
        ring.scale.set(0.8 * (0.45 + k * 0.6), 0.58 * (0.45 + k * 0.6), 1);
        ring.position.y = 0.04 + (i % 1) * 0.001;
        mat.opacity = Math.sin(k * Math.PI) * 0.42;
      });
      lotus.position.y = 0.08 + Math.sin(t * 1.6) * 0.008;
      water.scale.set(0.8 + Math.sin(t * 1.1) * 0.008, 0.58 + Math.sin(t * 1.3) * 0.006, 1);
    },
  };
}

function createTree(x, z, scale = 1, apples = true, seed = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  const trunkMat = toonMat(0xa66a3d);
  const trunkDark = toonMat(0x7f4e2e);
  const leafMats = [toonMat(0x3f9b58), toonMat(0x4eb064), toonMat(0x68c677), toonMat(0x358a52)];
  const appleMat = toonMat(0xff5748, { emissive: 0x74150f, emissiveIntensity: 0.3 });
  obj(g, CYL, trunkMat, [0, 0.7, 0], [0.18, 1.4, 0.18], [0.03, seed, 0.05]);
  obj(g, CYL, trunkDark, [0.18, 0.95, 0.04], [0.09, 0.6, 0.09], [0.1, seed, -0.55]);
  obj(g, CYL, trunkDark, [-0.15, 0.98, -0.04], [0.085, 0.55, 0.085], [-0.06, seed, 0.6]);
  // 树冠球簇
  const blobs = [
    [0, 1.85, 0, 0.78], [-0.48, 1.58, 0.06, 0.58], [0.5, 1.64, 0.02, 0.6],
    [0.05, 2.35, -0.05, 0.56], [-0.25, 2.05, 0.36, 0.48], [0.31, 1.9, -0.38, 0.5],
  ];
  blobs.forEach(([bx, by, bz, br], i) => {
    const m = obj(g, SPH, leafMats[i % leafMats.length], [bx, by, bz], [br, br * 0.9, br], [0, i * 0.7 + seed, 0], i === 0);
    m.receiveShadow = false;
  });
  if (apples) {
    const spots = [
      [-0.44, 1.62, 0.5], [0.44, 1.76, 0.48], [0.12, 2.16, 0.47], [-0.18, 2.06, -0.42],
      [0.66, 1.5, 0.12], [-0.68, 1.75, 0.06], [0.42, 2.38, -0.18],
    ];
    spots.forEach(([ax, ay, az]) => obj(g, SPH_LOW, appleMat, [ax, ay, az], [0.095, 0.095, 0.095]));
  }
  return g;
}

function createBarn() {
  const g = new THREE.Group();
  g.position.set(2.86, 0, -2.95);
  g.rotation.y = -0.15;

  const red = toonMat(0xc9563f);
  const redDark = toonMat(0xa44031);
  const trim = toonMat(0xffe3b8);
  const roofMat = toonMat(0x7c463a);
  const roofLight = toonMat(0x9c5a46);
  const doorMat = toonMat(0x6e412c);
  const goldMat = toonMat(0xffd469, { emissive: 0xffa61e, emissiveIntensity: 0.65 });
  const hayMat = toonMat(0xf2ca64);
  const hayDark = toonMat(0xd3a344);

  // 主体
  obj(g, UNIT_BOX, red, [0, 0.68, 0], [2.0, 1.36, 1.5], [0, 0, 0], true);
  // 底部石基与角柱
  obj(g, UNIT_BOX, redDark, [0, 0.1, 0], [2.08, 0.2, 1.58]);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      obj(g, UNIT_BOX, trim, [sx * 0.96, 0.7, sz * 0.72], [0.09, 1.32, 0.09]);
    }
  }
  // 山墙屋顶（三棱柱）
  const tri = new THREE.Shape();
  tri.moveTo(-1.13, 0);
  tri.lineTo(1.13, 0);
  tri.lineTo(0, 0.88);
  tri.lineTo(-1.13, 0);
  const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: 1.72, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
  roofGeo.translate(0, 0, -0.86);
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.set(0, 1.34, 0);
  roofMesh.castShadow = true;
  g.add(roofMesh);
  // 屋顶前檐装饰
  for (const side of [-1, 1]) {
    obj(g, UNIT_BOX, trim, [side * 0.58, 1.84, 0.89], [1.52, 0.08, 0.13], [0, 0, side * -0.662]);
    obj(g, UNIT_BOX, roofLight, [side * 0.6, 2.25, 0.0], [1.55, 0.07, 0.1], [0, 0, side * -0.662]);
  }
  // 阁楼圆窗
  obj(g, CYL, trim, [0, 1.82, 0.84], [0.21, 0.06, 0.21], [Math.PI / 2, 0, 0]);
  obj(g, CYL, goldMat, [0, 1.82, 0.875], [0.15, 0.04, 0.15], [Math.PI / 2, 0, 0]);
  // 双开谷仓门
  obj(g, UNIT_BOX, trim, [0, 0.62, 0.76], [0.82, 1.02, 0.07]);
  obj(g, UNIT_BOX, doorMat, [0, 0.6, 0.795], [0.7, 0.9, 0.06]);
  obj(g, UNIT_BOX, redDark, [0, 0.6, 0.829], [0.035, 0.9, 0.02]);
  for (const side of [-1, 1]) {
    obj(g, UNIT_BOX, trim, [side * 0.17, 0.6, 0.836], [0.54, 0.055, 0.02], [0, 0, side * 0.72]);
    obj(g, UNIT_BOX, trim, [side * 0.17, 0.6, 0.84], [0.54, 0.055, 0.02], [0, 0, side * -0.72]);
  }
  obj(g, SPH_LOW, goldMat, [0.09, 0.6, 0.86], [0.045, 0.045, 0.03]);
  // 两侧发光窗
  for (const side of [-1, 1]) {
    obj(g, UNIT_BOX, trim, [side * 0.76, 1.0, 0.76], [0.28, 0.34, 0.06]);
    obj(g, UNIT_BOX, goldMat, [side * 0.76, 1.0, 0.792], [0.2, 0.26, 0.03]);
    obj(g, UNIT_BOX, doorMat, [side * 0.76, 1.0, 0.81], [0.025, 0.26, 0.015]);
    obj(g, UNIT_BOX, doorMat, [side * 0.76, 1.0, 0.81], [0.2, 0.025, 0.015]);
  }
  // 侧窗（左侧可见）
  obj(g, UNIT_BOX, trim, [-1.005, 0.96, 0.15], [0.06, 0.36, 0.34]);
  obj(g, UNIT_BOX, goldMat, [-1.04, 0.96, 0.15], [0.03, 0.27, 0.25]);
  // 干草垛
  const hay1 = obj(g, CYL, hayMat, [-1.32, 0.24, 0.82], [0.24, 0.5, 0.24], [0, 0, Math.PI / 2], true);
  obj(g, CYL, hayDark, [-1.32, 0.24, 0.82], [0.245, 0.06, 0.245], [0, 0, Math.PI / 2]);
  const hay2 = obj(g, CYL, hayMat, [-1.08, 0.55, 0.82], [0.21, 0.44, 0.21], [0, 0, Math.PI / 2], true);
  obj(g, CYL, hayDark, [-1.08, 0.55, 0.82], [0.215, 0.055, 0.215], [0, 0, Math.PI / 2]);
  // 木桶
  obj(g, CYL, toonMat(0x8a5637), [1.28, 0.24, 0.92], [0.19, 0.44, 0.19], [0, 0, 0], true);
  obj(g, CYL, toonMat(0x5a3a2a), [1.28, 0.33, 0.92], [0.2, 0.04, 0.2]);
  obj(g, CYL, toonMat(0x5a3a2a), [1.28, 0.15, 0.92], [0.2, 0.04, 0.2]);

  // 暖光与炊烟
  const glow = makeGlow(0xffc76b, 2.0, 0.32);
  glow.position.set(0, 1.05, 1.0);
  g.add(glow);
  const smoke = [];
  for (let i = 0; i < 4; i++) {
    const sm = makeGlow(0xffeedd, 0.5 + i * 0.16, 0.22);
    sm.position.set(0.52, 2.8 + i * 0.28, -0.2);
    g.add(sm);
    smoke.push({ sp: sm, phase: i * 0.25 });
  }
  return {
    group: g,
    update(t) {
      glow.material.opacity = 0.28 + 0.08 * Math.sin(t * 2.2);
      smoke.forEach(({ sp, phase }, i) => {
        const k = (t * 0.11 + phase) % 1;
        sp.position.set(0.52 + Math.sin(k * 5 + i) * 0.14, 2.85 + k * 1.7, -0.25);
        sp.scale.setScalar(0.4 + k * 1.1);
        sp.material.opacity = Math.sin(k * Math.PI) * 0.24;
      });
    },
  };
}

function createWindmill() {
  const g = new THREE.Group();
  g.position.set(-3.08, 0, -3.18);
  g.rotation.y = 0.18;
  const towerMat = toonMat(0xe6c794);
  const towerBand = toonMat(0xb58455);
  const roofMat = toonMat(0xb94936);
  const woodMat = toonMat(0x8f5d3b);
  const bladeMat = toonMat(0xfff0cf);
  const bladeRed = toonMat(0xd8573d);

  obj(g, new THREE.CylinderGeometry(0.25, 0.45, 2.75, 12), towerMat, [0, 1.375, 0], [1, 1, 1], [0, 0, 0], true);
  for (const y of [0.45, 1.25, 2.05]) {
    obj(g, CYL, towerBand, [0, y, 0], [0.46 - y * 0.065, 0.07, 0.46 - y * 0.065]);
  }
  // 门与窗
  obj(g, UNIT_BOX, woodMat, [0, 0.42, 0.43], [0.28, 0.52, 0.06]);
  obj(g, UNIT_BOX, toonMat(0xffd469, { emissive: 0xffa61e, emissiveIntensity: 0.6 }), [0.02, 1.42, 0.35], [0.16, 0.22, 0.05]);
  // 顶帽
  obj(g, new THREE.ConeGeometry(0.38, 0.52, 12), roofMat, [0, 3.0, 0], [1, 1, 1], [0, 0, 0], true);
  obj(g, SPH_LOW, woodMat, [0, 3.28, 0], [0.06, 0.06, 0.06]);
  // 风车叶片
  const hub = new THREE.Group();
  hub.position.set(0, 2.68, 0.46);
  g.add(hub);
  obj(hub, SPH_LOW, woodMat, [0, 0, 0], [0.15, 0.15, 0.13]);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i / 4) * Math.PI * 2;
    hub.add(arm);
    obj(arm, UNIT_BOX, woodMat, [0, 0.72, 0], [0.075, 1.44, 0.06]);
    obj(arm, UNIT_BOX, bladeMat, [0.2, 0.9, 0.015], [0.34, 0.86, 0.045]);
    obj(arm, UNIT_BOX, bladeRed, [0.2, 1.35, 0.04], [0.34, 0.1, 0.02]);
    obj(arm, UNIT_BOX, woodMat, [0.37, 0.9, 0.02], [0.045, 0.98, 0.055]);
  }
  return {
    group: g,
    hub,
    update(t, dt) {
      this.hub.rotation.z -= dt * 0.55;
    },
  };
}

function createFence() {
  const g = new THREE.Group();
  const wood = toonMat(0xc18e5d);
  const woodDark = toonMat(0x9a6a45);
  const woodLight = toonMat(0xdfaf7c);
  const post = (x, z, ry = 0) => {
    const p = new THREE.Group();
    p.position.set(x, 0, z);
    p.rotation.y = ry;
    obj(p, UNIT_BOX, woodDark, [0, 0.3, 0], [0.16, 0.62, 0.16]);
    obj(p, UNIT_BOX, wood, [0, 0.64, 0], [0.2, 0.08, 0.2]);
    obj(p, new THREE.ConeGeometry(0.14, 0.16, 4), woodLight, [0, 0.76, 0], [1, 1, 1], [0, Math.PI / 4, 0]);
    g.add(p);
  };
  // 后排栅栏
  const zBack = -3.92;
  for (let i = 0; i < 12; i++) {
    const x = -4.1 + i * 0.745;
    post(x, zBack);
  }
  for (const y of [0.28, 0.52]) {
    obj(g, UNIT_BOX, y > 0.4 ? wood : woodDark, [0, y, zBack], [8.35, 0.085, 0.075]);
  }
  // 两侧短栅栏
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      post(side * 4.15, -3.65 + i * 0.72);
    }
    for (const y of [0.28, 0.52]) {
      obj(g, UNIT_BOX, y > 0.4 ? wood : woodDark, [side * 4.15, y, -2.57], [0.075, 0.085, 2.25]);
    }
  }
  return g;
}

function createFlower(x, z, color, centerColor, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  const stemMat = toonMat(0x3f9954);
  obj(g, CYL, stemMat, [0, 0.15, 0], [0.018, 0.3, 0.018]);
  obj(g, SPH_LOW, stemMat, [0.05, 0.13, 0.02], [0.08, 0.03, 0.04], [0, 0, 0.5]);
  obj(g, SPH_LOW, stemMat, [-0.05, 0.1, -0.02], [0.075, 0.028, 0.038], [0, 0, -0.55]);
  const petalMat = toonMat(color, { emissive: new THREE.Color(color).multiplyScalar(0.25).getHex(), emissiveIntensity: 0.3 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    obj(g, SPH_LOW, petalMat, [Math.cos(a) * 0.075, 0.34, Math.sin(a) * 0.075], [0.065, 0.035, 0.065], [0, a, 0]);
  }
  obj(g, SPH_LOW, toonMat(centerColor, { emissive: 0x8a5d00, emissiveIntensity: 0.35 }), [0, 0.365, 0], [0.05, 0.04, 0.05]);
  return g;
}


function buildFlowerField(root, spots, colors) {
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const total = spots.length;
  const stemGeo = new THREE.CylinderGeometry(0.018, 0.024, 0.3, 5);
  const leafGeo = new THREE.SphereGeometry(1, 5, 3);
  const petalGeo = new THREE.SphereGeometry(1, 7, 4);
  const centerGeo = new THREE.SphereGeometry(1, 6, 4);
  const stemMat = new THREE.MeshLambertMaterial({ color: 0x3f9954 });
  const petalMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x58b468 });
  const centerMat = new THREE.MeshLambertMaterial({ color: 0xffffff });

  const stems = new THREE.InstancedMesh(stemGeo, stemMat, total);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, total * 2);
  const petals = new THREE.InstancedMesh(petalGeo, petalMat, total * 5);
  const centers = new THREE.InstancedMesh(centerGeo, centerMat, total);

  let pi = 0;
  let ci = 0;
  let li = 0;
  spots.forEach(([x, z, sc], i) => {
    const [c, cc] = colors[i % colors.length];
    // 花茎
    dummy.position.set(x, 0.15 * sc, z);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    stems.setMatrixAt(ci, dummy.matrix);
    // 两片叶
    for (const side of [-1, 1]) {
      dummy.position.set(x + side * 0.05 * sc, 0.13 * sc, z + 0.015 * sc);
      dummy.rotation.set(0, i * 0.5, side * 0.52);
      dummy.scale.set(0.08 * sc, 0.03 * sc, 0.04 * sc);
      dummy.updateMatrix();
      leaves.setMatrixAt(li++, dummy.matrix);
    }
    // 五瓣
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + i * 0.4;
      dummy.position.set(x + Math.cos(a) * 0.075 * sc, 0.34 * sc, z + Math.sin(a) * 0.075 * sc);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(0.068 * sc, 0.036 * sc, 0.068 * sc);
      dummy.updateMatrix();
      petals.setMatrixAt(pi, dummy.matrix);
      petals.setColorAt(pi, color.set(c));
      pi++;
    }
    dummy.position.set(x, 0.368 * sc, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.052 * sc, 0.042 * sc, 0.052 * sc);
    dummy.updateMatrix();
    centers.setMatrixAt(ci, dummy.matrix);
    centers.setColorAt(ci, color.set(cc));
    ci++;
  });
  for (const m of [stems, leaves, petals, centers]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    root.add(m);
  }
}

function buildTrees(root) {
  const defs = [
    { x: -3.95, z: -2.45, s: 1.02, apples: true, seed: 0.4 },
    { x: 3.95, z: -2.05, s: 0.86, apples: true, seed: 1.7 },
    { x: -4.05, z: 2.45, s: 0.78, apples: true, seed: 2.9 },
    { x: 4.0, z: 2.75, s: 0.72, apples: false, seed: 0.2 },
  ];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const trunkGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
  const blobGeo = new THREE.SphereGeometry(1, 12, 8);
  const appleGeo = new THREE.SphereGeometry(1, 7, 5);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const appleMat = new THREE.MeshLambertMaterial({ color: 0xff5748, emissive: 0x4a0d0a, emissiveIntensity: 0.25 });

  const trunkCount = defs.length * 3;
  const blobCount = defs.length * 6;
  const appleCount = defs.reduce((n, d) => n + (d.apples ? 7 : 0), 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trunkCount);
  const blobs = new THREE.InstancedMesh(blobGeo, leafMat, blobCount);
  const apples = new THREE.InstancedMesh(appleGeo, appleMat, appleCount);

  const leafPalette = [0x3f9b58, 0x4eb064, 0x68c677, 0x358a52];
  const trunkPalette = [0xa66a3d, 0x7f4e2e];
  let ti = 0;
  let bi = 0;
  let ai = 0;

  const pushTrunk = (tx, tz, s, lx, ly, lz, rx, ry, rz, scale, col) => {
    dummy.position.set(tx + lx * s, ly * s, tz + lz * s);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(scale[0] * s, scale[1] * s, scale[2] * s);
    dummy.updateMatrix();
    trunks.setMatrixAt(ti, dummy.matrix);
    trunks.setColorAt(ti, color.set(col));
    ti++;
  };
  const pushBlob = (tx, tz, s, lx, ly, lz, r, col, sy = 0.9) => {
    dummy.position.set(tx + lx * s, ly * s, tz + lz * s);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r * s, r * sy * s, r * s);
    dummy.updateMatrix();
    blobs.setMatrixAt(bi, dummy.matrix);
    blobs.setColorAt(bi, color.set(col));
    bi++;
  };

  for (const d of defs) {
    const { x, z, s, seed } = d;
    pushTrunk(x, z, s, 0, 0.7, 0, 0.03, seed, 0.05, [0.18, 1.4, 0.18], trunkPalette[0]);
    pushTrunk(x, z, s, 0.18, 0.95, 0.04, 0.1, seed, -0.55, [0.09, 0.6, 0.09], trunkPalette[1]);
    pushTrunk(x, z, s, -0.15, 0.98, -0.04, -0.06, seed, 0.6, [0.085, 0.55, 0.085], trunkPalette[1]);
    const cellBlobs = [
      [0, 1.85, 0, 0.78], [-0.48, 1.58, 0.06, 0.58], [0.5, 1.64, 0.02, 0.6],
      [0.05, 2.35, -0.05, 0.56], [-0.25, 2.05, 0.36, 0.48], [0.31, 1.9, -0.38, 0.5],
    ];
    cellBlobs.forEach(([bx, by, bz, br], i) => pushBlob(x, z, s, bx, by, bz, br, leafPalette[i % leafPalette.length]));
    if (d.apples) {
      const spots = [
        [-0.44, 1.62, 0.5], [0.44, 1.76, 0.48], [0.12, 2.16, 0.47], [-0.18, 2.06, -0.42],
        [0.66, 1.5, 0.12], [-0.68, 1.75, 0.06], [0.42, 2.38, -0.18],
      ];
      for (const [ax, ay, az] of spots) {
        dummy.position.set(x + ax * s, ay * s, z + az * s);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.095 * s);
        dummy.updateMatrix();
        apples.setMatrixAt(ai++, dummy.matrix);
      }
    }
  }
  for (const m of [trunks, blobs]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = true;
    m.receiveShadow = false;
    m.frustumCulled = false;
    root.add(m);
  }
  apples.instanceMatrix.needsUpdate = true;
  apples.castShadow = false;
  apples.frustumCulled = false;
  root.add(apples);
}

function buildBushes(root) {
  const spots = [
    [-3.5, -1.75, 0.34], [-4.25, -1.9, 0.28], [3.45, -1.55, 0.3], [4.2, -1.45, 0.24],
    [-3.9, 2.95, 0.3], [3.65, 3.1, 0.28], [2.25, -3.55, 0.26], [-1.65, -3.62, 0.28],
    [-4.3, 5.5, 0.42], [-3.9, 6.5, 0.34], [4.3, 5.55, 0.42], [3.9, 6.55, 0.34],
  ];
  const mats = [0x3d9a5c, 0x56b36f, 0x2f8555];
  const geo = new THREE.SphereGeometry(1, 8, 5);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length * 2);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let idx = 0;
  spots.forEach(([x, z, r], i) => {
    dummy.position.set(x, r * 0.62, z);
    dummy.rotation.set(0, i * 0.8, 0);
    dummy.scale.set(r, r * 0.7, r);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
    mesh.setColorAt(idx, color.set(mats[i % 3]));
    idx++;
    dummy.position.set(x + r * 0.55, r * 0.48, z + 0.08);
    dummy.rotation.set(0, i, 0);
    dummy.scale.set(r * 0.7, r * 0.55, r * 0.7);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
    mesh.setColorAt(idx, color.set(mats[(i + 1) % 3]));
    idx++;
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  root.add(mesh);
}

function buildFence(root) {
  const wood = new THREE.Color(0xc18e5d);
  const woodDark = new THREE.Color(0x9a6a45);
  const woodLight = new THREE.Color(0xdfaf7c);
  const dummy = new THREE.Object3D();
  const posts = [];
  const zBack = -3.92;
  for (let i = 0; i < 12; i++) posts.push([-4.1 + i * 0.745, zBack]);
  for (let i = 0; i < 4; i++) {
    posts.push([-4.15, -3.65 + i * 0.72]);
    posts.push([4.15, -3.65 + i * 0.72]);
  }
  const postGeo = new THREE.BoxGeometry(0.16, 0.62, 0.16);
  const capGeo = new THREE.ConeGeometry(0.14, 0.16, 4);
  const railGeo = new THREE.BoxGeometry(1, 1, 1);
  const postMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const capMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const railMat = new THREE.MeshLambertMaterial({ color: 0xffffff });

  const postMesh = new THREE.InstancedMesh(postGeo, postMat, posts.length);
  const capMesh = new THREE.InstancedMesh(capGeo, capMat, posts.length);
  const rails = [
    { p: [0, 0.28, zBack], s: [8.35, 0.085, 0.075], c: woodDark },
    { p: [0, 0.52, zBack], s: [8.35, 0.085, 0.075], c: wood },
    { p: [-4.15, 0.28, -2.57], s: [0.075, 0.085, 2.25], c: woodDark },
    { p: [-4.15, 0.52, -2.57], s: [0.075, 0.085, 2.25], c: wood },
    { p: [4.15, 0.28, -2.57], s: [0.075, 0.085, 2.25], c: woodDark },
    { p: [4.15, 0.52, -2.57], s: [0.075, 0.085, 2.25], c: wood },
  ];
  const railMesh = new THREE.InstancedMesh(railGeo, railMat, rails.length);

  posts.forEach(([x, z], i) => {
    dummy.position.set(x, 0.3, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    postMesh.setMatrixAt(i, dummy.matrix);
    postMesh.setColorAt(i, woodDark);
    dummy.position.set(x, 0.76, z);
    dummy.rotation.set(0, Math.PI / 4, 0);
    dummy.updateMatrix();
    capMesh.setMatrixAt(i, dummy.matrix);
    capMesh.setColorAt(i, woodLight);
  });
  rails.forEach((r, i) => {
    dummy.position.set(...r.p);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(...r.s);
    dummy.updateMatrix();
    railMesh.setMatrixAt(i, dummy.matrix);
    railMesh.setColorAt(i, r.c);
  });
  for (const m of [postMesh, capMesh, railMesh]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = false;
    m.frustumCulled = false;
    root.add(m);
  }
}

export function buildEnvironment(scene) {
  const root = new THREE.Group();
  scene.add(root);

  // ---------- 地面 / 悬浮农场岛 ----------
  const grassTex = makeGrassTexture();
  const islandW = 9.4;
  const islandH = 8.4;
  const shape = roundedRectShape(islandW, islandH, 0.95);
  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 0.8,
    bevelEnabled: true,
    bevelSize: 0.2,
    bevelThickness: 0.18,
    bevelSegments: 3,
    curveSegments: 10,
  });
  const soilMat = toonMat(0x8a5a3e);
  const soilDark = toonMat(0x6f4632);
  const island = new THREE.Mesh(extrude, [soilDark, soilMat]);
  island.rotation.x = -Math.PI / 2;
  island.position.y = -0.98;
  island.receiveShadow = true;
  root.add(island);

  // 顶面草地（重映射 UV，让草纹理均匀平铺）
  const topGeo = new THREE.ShapeGeometry(shape, 12);
  const posAttr = topGeo.attributes.position;
  const uvAttr = topGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    uvAttr.setXY(i, posAttr.getX(i) / islandW + 0.5, posAttr.getY(i) / islandH + 0.5);
  }
  uvAttr.needsUpdate = true;
  const grassMat = new THREE.MeshLambertMaterial({ map: grassTex, color: 0xffffff });
  const top = new THREE.Mesh(topGeo, grassMat);
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.012;
  top.receiveShadow = true;
  root.add(top);

  // 前景草地：把竖屏下半部铺满，避免露出背景底色
  const fgTex = grassTex.clone();
  fgTex.needsUpdate = true;
  fgTex.repeat.set(10, 4.6);
  const fgMat = new THREE.MeshLambertMaterial({ map: fgTex, color: 0xf2ffe6 });
  const fgGeo = new THREE.PlaneGeometry(36, 12.6);
  fgGeo.rotateX(-Math.PI / 2);
  const foreground = new THREE.Mesh(fgGeo, fgMat);
  foreground.position.set(0, 0.018, 10.2);
  foreground.receiveShadow = true;
  root.add(foreground);

  // 岛沿深色土层边
  const islandEdgeMat = toonMat(0xa8c765);
  // 散落草色斑块（边缘，不干扰可玩区）
  const patchMatA = new THREE.MeshBasicMaterial({ color: 0x79c66e, transparent: true, opacity: 0.28, depthWrite: false });
  const patchMatB = new THREE.MeshBasicMaterial({ color: 0x2f8b5c, transparent: true, opacity: 0.2, depthWrite: false });
  [
    [-3.3, -1.6, 0.9, 0.5, patchMatA], [3.4, -1.2, 0.8, 0.45, patchMatB], [-2.8, 2.55, 0.85, 0.38, patchMatB],
    [2.9, 2.65, 0.95, 0.4, patchMatA], [0, -2.1, 1.0, 0.38, patchMatA], [3.75, 1.35, 0.55, 0.4, patchMatA],
  ].forEach(([x, z, sx, sz, mat]) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.018, z);
    m.scale.set(sx, sz, 1);
    root.add(m);
  });

  // ---------- 远景牧场与山丘（贴近地平线，后方露出晚霞天空） ----------
  const farTex = grassTex.clone();
  farTex.needsUpdate = true;
  farTex.repeat.set(10, 1.9);
  const farPlane = new THREE.PlaneGeometry(52, 6.2);
  farPlane.rotateX(-Math.PI / 2);
  const farGround = new THREE.Mesh(farPlane, new THREE.MeshLambertMaterial({ map: farTex, color: 0xe6f7d8 }));
  farGround.position.set(0, -0.06, -6.85);
  root.add(farGround);
  // 远处农田色块
  const fieldMats = [
    new THREE.MeshBasicMaterial({ color: 0xd9b55d }), new THREE.MeshBasicMaterial({ color: 0x96c76c }),
    new THREE.MeshBasicMaterial({ color: 0x6cab63 }), new THREE.MeshBasicMaterial({ color: 0xe6c977 }),
  ];
  [
    [-5.0, -5.7, 3.2, 1.1, 0], [0.4, -6.1, 3.6, 1.15, 1], [5.2, -5.6, 3.0, 1.05, 3],
    [-2.1, -7.8, 4.2, 1.25, 2], [4.2, -8.1, 3.8, 1.2, 0], [-6.6, -8.4, 3.6, 1.15, 1],
  ].forEach(([x, z, sx, sz, mi]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fieldMats[mi]);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, -0.052 + 0.002 * mi, z);
    m.scale.set(sx, sz, 1);
    root.add(m);
  });
  // 远河
  const river = new THREE.Mesh(new THREE.PlaneGeometry(16, 0.65), new THREE.MeshBasicMaterial({ color: 0x86d5da }));
  river.rotation.x = -Math.PI / 2;
  river.rotation.z = 0.12;
  river.position.set(-0.6, -0.044, -7.1);
  root.add(river);

  // 山丘：贴着远景牧场尽头，高度控制在晚霞下方
  const hillColors = [0x58a985, 0x6fb0a0, 0x86a9c8];
  const haze = new THREE.Color(0xffd9b8);
  const hillDefs = [
    [-10.5, -12.2, 5.4, 1.15, 0], [-4.2, -12.9, 5.2, 1.5, 1], [2.8, -12.5, 5.4, 1.3, 0],
    [9.0, -13.1, 5.8, 1.55, 2], [-17.0, -13.5, 6.4, 1.75, 2], [1.0, -14.1, 6.8, 1.8, 2],
    [15.0, -13.9, 6.4, 1.65, 2], [-8.0, -14.3, 5.8, 1.65, 2], [21.5, -13.8, 6.2, 1.55, 2], [-22.5, -13.8, 6.2, 1.6, 2],
  ];
  const hills = [];
  hillDefs.forEach(([x, z, r, h, ci], i) => {
    const col = new THREE.Color(hillColors[ci]);
    if (ci === 1) col.lerp(haze, 0.12);
    else if (ci === 2) col.lerp(haze, 0.2);
    const mat = new THREE.MeshLambertMaterial({ color: col, flatShading: false });
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 16), mat);
    m.position.set(x, -0.12 + h / 2, z);
    m.rotation.y = i * 0.7;
    root.add(m);
    hills.push(m);
  });
  // 远景地平线灌木带：遮住树干根部，让草场与远山自然衔接
  {
    const hedgeMat = new THREE.MeshLambertMaterial({ color: 0x559f76 });
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(42, 0.5, 0.9), hedgeMat);
    hedge.position.set(0, 0.12, -9.2);
    root.add(hedge);
    const hedgeGeo = new THREE.SphereGeometry(1, 8, 5);
    const hedgeInst = new THREE.InstancedMesh(hedgeGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), 28);
    const dummyH = new THREE.Object3D();
    const cH = new THREE.Color();
    for (let i = 0; i < 28; i++) {
      const x = -20 + (i * 1.47) % 40;
      const z = -8.7 - ((i * 0.41) % 1.4);
      const r = 0.65 + ((i * 0.37) % 0.5);
      dummyH.position.set(x, 0.2 + r * 0.15, z);
      dummyH.scale.set(r * 1.25, r * 0.75, r);
      dummyH.updateMatrix();
      hedgeInst.setMatrixAt(i, dummyH.matrix);
      hedgeInst.setColorAt(i, cH.set([0x4d9a70, 0x5ea980, 0x438e69][i % 3]));
    }
    hedgeInst.instanceMatrix.needsUpdate = true;
    if (hedgeInst.instanceColor) hedgeInst.instanceColor.needsUpdate = true;
    hedgeInst.castShadow = false;
    hedgeInst.frustumCulled = false;
    root.add(hedgeInst);
  }

  // 远处树线（InstancedMesh）
  const farTreeMats = [0x3d8b5f, 0x4fa26b, 0x2f7a58, 0x62b377];
  {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const n = 20;
    const trunkGeo = new THREE.CylinderGeometry(1, 1, 1, 7);
    const canopyGeo = new THREE.SphereGeometry(1, 7, 5);
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x7d583e }), n);
    const canopyMesh = new THREE.InstancedMesh(canopyGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), n * 2);
    for (let i = 0; i < n; i++) {
      const x = -14 + ((i * 1.63 + 0.7) % 28);
      const z = -5.9 - ((i * 0.57) % 2.6);
      const sc = 0.48 + ((i * 0.37) % 1) * 0.52;
      dummy.position.set(x, -0.06 + 0.55 * sc, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.1 * sc, 1.1 * sc, 0.1 * sc);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, -0.06 + 1.42 * sc, z);
      dummy.scale.set(0.58 * sc, 0.72 * sc, 0.58 * sc);
      dummy.updateMatrix();
      canopyMesh.setMatrixAt(i * 2, dummy.matrix);
      canopyMesh.setColorAt(i * 2, color.set(farTreeMats[i % 4]));
      dummy.position.set(x + 0.28 * sc, -0.06 + 1.08 * sc, z + 0.1 * sc);
      dummy.scale.set(0.42 * sc, 0.48 * sc, 0.42 * sc);
      dummy.updateMatrix();
      canopyMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
      canopyMesh.setColorAt(i * 2 + 1, color.set(farTreeMats[(i + 1) % 4]));
    }
    for (const m of [trunkMesh, canopyMesh]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = false;
      m.frustumCulled = false;
      root.add(m);
    }
  }
  // 远处小风车剪影
  const farMill = new THREE.Group();
  farMill.position.set(-5.6, -0.06, -7.4);
  farMill.scale.setScalar(0.9);
  obj(farMill, new THREE.CylinderGeometry(0.18, 0.34, 2.0, 8), toonMat(0xf0d29e), [0, 1.0, 0]);
  obj(farMill, new THREE.ConeGeometry(0.28, 0.4, 8), toonMat(0xb94c3e), [0, 2.2, 0]);
  const farHub = new THREE.Group();
  farHub.position.set(0, 1.95, 0.3);
  farMill.add(farHub);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i / 4) * Math.PI * 2;
    obj(arm, UNIT_BOX, toonMat(0xfff0d3), [0, 0.6, 0], [0.13, 1.1, 0.04]);
    farHub.add(arm);
  }
  root.add(farMill);

  // ---------- 池塘、树、谷仓、风车、栅栏、花 ----------
  const pond = createPond();
  root.add(pond.group);
  buildTrees(root);
  buildBushes(root);

  const barn = createBarn();
  root.add(barn.group);
  const windmill = createWindmill();
  root.add(windmill.group);
  buildFence(root);

  // 花丛（左右边缘与岛前沿）
  const flowerColors = [
    [0xff8fbc, 0xffe27a], [0xffe066, 0xffa63d], [0xfff8e8, 0xffd45c], [0xc4a5ff, 0xffe27a], [0xff9d7a, 0xffe27a],
  ];
  const flowerSpots = [
    [-3.35, -0.95, 1.1], [-3.55, -1.35, 0.9], [-3.15, -1.6, 1.0], [-3.9, -0.55, 0.85], [-3.45, -0.35, 0.95],
    [3.5, 0.7, 1.15], [3.75, 0.25, 0.95], [3.35, 0.05, 0.9], [3.85, 1.05, 1.0], [3.55, 1.55, 1.05],
    [-3.35, 2.95, 1.15], [-2.85, 3.2, 0.95], [2.85, 3.2, 1.05], [3.45, 3.0, 1.15], [2.3, 3.22, 0.85],
    [-3.65, 1.85, 0.95], [3.9, 2.15, 0.9], [-4.15, 0.0, 0.8], [4.1, 1.85, 0.85],
    [-3.7, 4.45, 1.15], [-4.3, 5.0, 1.0], [3.75, 4.4, 1.15], [4.35, 5.05, 1.0], [-2.6, 4.95, 0.95], [2.55, 5.05, 1.0],
    [-3.35, 5.65, 1.35], [-2.45, 5.95, 1.2], [-4.15, 6.15, 1.25], [3.3, 5.7, 1.35], [2.4, 6.05, 1.2],
    [4.1, 6.2, 1.25], [-3.65, 6.95, 1.45], [-2.85, 7.35, 1.25], [3.65, 7.0, 1.45], [2.85, 7.4, 1.25],
  ];
  buildFlowerField(root, flowerSpots, flowerColors);

  // 草簇（InstancedMesh）
  const tuftGeo = new THREE.ConeGeometry(0.075, 0.34, 4);
  tuftGeo.translate(0, 0.17, 0);
  const tuftMat = toonMat(0x4aa65c);
  const tuftCount = 56;
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  const dummy = new THREE.Object3D();
  const tuftPositions = [];
  for (let i = 0; i < tuftCount; i++) {
    let x, z;
    if (i < 22) { x = -3.2 - Math.random() * 0.9; z = -2.2 + Math.random() * 4.8; }
    else if (i < 44) { x = 3.2 + Math.random() * 0.95; z = -2.2 + Math.random() * 4.8; }
    else { x = -3.0 + Math.random() * 6.0; z = -3.5 + Math.random() * 1.1; }
    if (Math.hypot(x + 3.68, z - 0.42) < 1.0) { x += 0.9; }
    tuftPositions.push([x, z, 0.7 + Math.random() * 0.8]);
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.25);
    dummy.scale.setScalar(0.7 + Math.random() * 0.7);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
    tufts.setColorAt(i, new THREE.Color().setHSL(0.31 + Math.random() * 0.05, 0.5, 0.38 + Math.random() * 0.12));
  }
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  tufts.frustumCulled = false;
  root.add(tufts);

  // 石板小径（从谷仓通向三株植物后方）
  const stoneMat = toonMat(0xe3c8a0);
  const stoneMat2 = toonMat(0xcfb188);
  const pathStones = [
    [1.85, -2.05, 0.34, 0.26], [1.5, -1.65, 0.3, 0.23], [1.14, -1.24, 0.32, 0.24],
    [0.78, -0.86, 0.28, 0.22], [0.38, -0.5, 0.31, 0.23], [0.02, -0.14, 0.27, 0.21],
    [-0.95, 0.72, 0.26, 0.2], [0.95, 0.74, 0.27, 0.2],
    [-2.2, 0.62, 0.3, 0.2], [2.2, 0.62, 0.3, 0.2],
  ];
  pathStones.forEach(([x, z, sx, sz], i) => {
    const m = obj(root, CYL, i % 2 ? stoneMat : stoneMat2, [x, 0.025, z], [sx, 0.035, sz], [0, i * 0.8, 0]);
    m.receiveShadow = true;
  });

  // ---------- 萤火虫 ----------
  const fireflies = [];
  for (let i = 0; i < 26; i++) {
    const sp = makeGlow(i % 3 === 0 ? 0x9dffca : 0xffea8a, 0.24 + Math.random() * 0.14, 0.55);
    const edge = i % 4;
    let x, z;
    if (edge === 0) { x = -4.3 + Math.random() * 1.4; z = -3.3 + Math.random() * 5.5; }
    else if (edge === 1) { x = 3.0 + Math.random() * 1.4; z = -3.3 + Math.random() * 5.8; }
    else if (edge === 2) { x = -3.5 + Math.random() * 7.0; z = -3.9 + Math.random() * 1.6; }
    else { x = -3.4 + Math.random() * 6.8; z = 2.6 + Math.random() * 2.0; }
    const base = new THREE.Vector3(x, 0.45 + Math.random() * 1.9, z);
    sp.position.copy(base);
    root.add(sp);
    fireflies.push({ sp, base, phase: Math.random() * 6.28, speed: 0.4 + Math.random() * 0.7, amp: 0.25 + Math.random() * 0.4 });
  }

  // ---------- 天空装饰：柔光 / 云影 / 飘浮花粉 ----------
  const sunGlow = makeGlow(0xffcf80, 3.8, 0.38);
  sunGlow.position.set(-2.6, 2.75, -12.7);
  root.add(sunGlow);
  const sunHalo = makeGlow(0xfff3c8, 0.95, 0.95);
  sunHalo.position.set(-2.6, 2.6, -12.6);
  root.add(sunHalo);

  // 岛周围的低云 / 雾带
  const mist = makeGlow(0xffe9c9, 9, 0.14);
  mist.position.set(0, -0.15, -5.4);
  root.add(mist);

  // 花瓣/花粉光点（在场景中缓慢上升）
  const motes = [];
  for (let i = 0; i < 16; i++) {
    const sp = makeGlow(i % 2 ? 0xffe0a0 : 0xfff4d6, 0.16 + Math.random() * 0.1, 0.4);
    root.add(sp);
    motes.push({
      sp,
      x: -4.2 + Math.random() * 8.4,
      y: Math.random() * 3.2,
      z: -3.4 + Math.random() * 6.6,
      phase: Math.random() * 6.28,
      speed: 0.12 + Math.random() * 0.16,
    });
  }

  // 小蝴蝶
  const butterflies = [];
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Group();
    const mat = toonMat([0xfff1a8, 0xffb1d0, 0xcfe7ff][i], { emissive: 0x665533, emissiveIntensity: 0.25, side: THREE.DoubleSide });
    const wl = new THREE.Mesh(SPH_LOW, mat);
    wl.scale.set(0.075, 0.018, 0.1);
    wl.position.x = -0.06;
    const wr = new THREE.Mesh(SPH_LOW, mat);
    wr.scale.set(0.075, 0.018, 0.1);
    wr.position.x = 0.06;
    b.add(wl, wr);
    root.add(b);
    butterflies.push({
      g: b, wl, wr,
      cx: [-2.6, 2.9, -3.0][i], cz: [-0.6, 1.0, 2.4][i],
      rx: 0.7 + i * 0.25, rz: 0.5 + i * 0.18, speed: 0.5 + i * 0.17, phase: i * 2.3,
    });
  }

  return {
    root,
    update(t, dt) {
      pond.update(t);
      barn.update(t);
      windmill.update(t, dt);
      farHub.rotation.z -= dt * 0.4;
      sunGlow.material.opacity = 0.36 + 0.05 * Math.sin(t * 0.8);
      sunHalo.scale.setScalar(0.95 + Math.sin(t * 1.2) * 0.04);
      mist.material.opacity = 0.11 + 0.03 * Math.sin(t * 0.5);
      fireflies.forEach(({ sp, base, phase, speed, amp }) => {
        sp.position.set(
          base.x + Math.sin(t * speed + phase) * amp,
          base.y + Math.sin(t * speed * 1.7 + phase * 2) * 0.24,
          base.z + Math.cos(t * speed * 0.8 + phase) * amp * 0.7
        );
        sp.material.opacity = 0.32 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.3 + phase));
      });
      motes.forEach((m) => {
        const k = (t * m.speed + m.phase) % 4.2;
        m.sp.position.set(m.x + Math.sin(t * 0.5 + m.phase) * 0.4, 0.2 + k, m.z + Math.cos(t * 0.4 + m.phase) * 0.3);
        m.sp.material.opacity = Math.sin(Math.min(1, k / 4.2) * Math.PI) * 0.42;
      });
      butterflies.forEach((b) => {
        const a = t * b.speed + b.phase;
        b.g.position.set(b.cx + Math.cos(a) * b.rx, 0.85 + Math.sin(a * 2.2) * 0.32, b.cz + Math.sin(a) * b.rz);
        b.g.rotation.y = -a + 0.6;
        const flap = Math.abs(Math.sin(t * 15 + b.phase)) * 0.95;
        b.wl.rotation.z = 0.35 + flap;
        b.wr.rotation.z = -0.35 - flap;
      });
    },
  };
}
