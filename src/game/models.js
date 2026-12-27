import * as THREE from 'three';

/* ============================================================
 *  共用贴图 / 材质 / 几何体缓存
 * ============================================================ */

const gradientData = new Uint8Array([38, 72, 120, 176]);
const toonGradient = new THREE.DataTexture(gradientData, 4, 1, THREE.RedFormat);
toonGradient.minFilter = THREE.NearestFilter;
toonGradient.magFilter = THREE.NearestFilter;
toonGradient.generateMipmaps = false;
toonGradient.needsUpdate = true;

export function toonMat(color, opts = {}) {
  const m = new THREE.MeshToonMaterial({
    color,
    gradientMap: toonGradient,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite ?? true,
  });
  if (opts.map) m.map = opts.map;
  return m;
}

export function basicMat(color, opts = {}) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite ?? true,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

const OUTLINE_DARK = basicMat(0x2a1822, { side: THREE.BackSide });
const OUTLINE_WARM = basicMat(0x4a2418, { side: THREE.BackSide });

function addOutline(mesh, scale = 1.055, warm = false) {
  const o = new THREE.Mesh(mesh.geometry, warm ? OUTLINE_WARM : OUTLINE_DARK);
  o.scale.setScalar(scale);
  o.castShadow = false;
  o.receiveShadow = false;
  o.frustumCulled = false;
  mesh.add(o);
  return mesh;
}

const geoCache = new Map();
function cached(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

const sphereGeo = (w = 22, h = 16) => cached(`s${w}_${h}`, () => new THREE.SphereGeometry(1, w, h));
const coneGeo = (seg = 18) => cached(`c${seg}`, () => new THREE.ConeGeometry(1, 1, seg));
const cylGeo = (seg = 16) => cached(`cyl${seg}`, () => new THREE.CylinderGeometry(1, 1, 1, seg));
const torusGeo = (tube = 0.1, rad = 1, radSeg = 28, tubSeg = 8) =>
  cached(`t${tube}_${rad}_${radSeg}_${tubSeg}`, () => new THREE.TorusGeometry(rad, tube, tubSeg, radSeg));
const circleGeo = (seg = 28) => cached(`ci${seg}`, () => new THREE.CircleGeometry(1, seg));
const ringGeo = (inner = 0.72, outer = 1, seg = 40) =>
  cached(`r${inner}_${outer}_${seg}`, () => new THREE.RingGeometry(inner, outer, seg));
const planeGeo = () => cached('plane', () => new THREE.PlaneGeometry(1, 1));

function addMesh(parent, geo, mat, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  const [px, py, pz] = o.p || [0, 0, 0];
  const [rx, ry, rz] = o.r || [0, 0, 0];
  const [sx, sy, sz] = o.s || [1, 1, 1];
  m.position.set(px, py, pz);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  m.castShadow = o.shadow !== false;
  m.receiveShadow = !!o.receive;
  if (o.outline) addOutline(m, o.outline === true ? 1.055 : o.outline, !!o.warmOutline);
  parent.add(m);
  return m;
}

/* ============================================================
 *  程序化贴图（光晕 / 阴影 / 草地 / 果实 / 粒子）
 * ============================================================ */

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

let _glowTex;
export function getGlowTexture() {
  if (_glowTex) return _glowTex;
  const c = makeCanvas(128);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.28, 'rgba(255,255,255,0.75)');
  grd.addColorStop(0.62, 'rgba(255,255,255,0.22)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}

let _shadowTex;
export function getShadowTexture() {
  if (_shadowTex) return _shadowTex;
  const c = makeCanvas(128);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grd.addColorStop(0, 'rgba(24,20,35,0.62)');
  grd.addColorStop(0.45, 'rgba(24,20,35,0.36)');
  grd.addColorStop(0.8, 'rgba(24,20,35,0.08)');
  grd.addColorStop(1, 'rgba(24,20,35,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  _shadowTex = new THREE.CanvasTexture(c);
  return _shadowTex;
}

export function makeGrassTexture() {
  const c = makeCanvas(256);
  const g = c.getContext('2d');
  g.fillStyle = '#5bb565';
  g.fillRect(0, 0, 256, 256);
  const patches = [
    ['rgba(66,150,92,0.35)', 26],
    ['rgba(124,204,105,0.35)', 22],
    ['rgba(93,178,98,0.4)', 18],
  ];
  for (const [col, count] of patches) {
    g.fillStyle = col;
    for (let i = 0; i < count; i++) {
      g.beginPath();
      g.ellipse(Math.random() * 256, Math.random() * 256, 12 + Math.random() * 28, 7 + Math.random() * 18, Math.random() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.lineCap = 'round';
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const h = 3 + Math.random() * 5;
    g.strokeStyle = Math.random() > 0.45 ? 'rgba(172,223,112,0.55)' : 'rgba(42,116,78,0.45)';
    g.lineWidth = 0.8 + Math.random() * 0.9;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 4, y - h);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeFruitTexture() {
  const c = makeCanvas(128);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 128, 0, 0);
  grd.addColorStop(0, '#e83e55');
  grd.addColorStop(0.38, '#ff5d4a');
  grd.addColorStop(0.7, '#ff9b3d');
  grd.addColorStop(1, '#ffe066');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  // 细小果点与高光
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(255,236,170,${0.15 + Math.random() * 0.25})`;
    g.beginPath();
    g.arc(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2.4, 0, Math.PI * 2);
    g.fill();
  }
  const hl = g.createRadialGradient(44, 46, 2, 44, 46, 42);
  hl.addColorStop(0, 'rgba(255,255,240,0.65)');
  hl.addColorStop(1, 'rgba(255,255,240,0)');
  g.fillStyle = hl;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makePeachTexture() {
  const c = makeCanvas(128);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 128, 0, 0);
  grd.addColorStop(0, '#ff6f8f');
  grd.addColorStop(0.4, '#ff8fa2');
  grd.addColorStop(0.72, '#ffb7a4');
  grd.addColorStop(1, '#ffe0a6');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  // 桃面细小绒点与斜向高光
  for (let i = 0; i < 80; i++) {
    g.fillStyle = `rgba(255,244,225,${0.12 + Math.random() * 0.22})`;
    g.beginPath();
    g.arc(Math.random() * 128, Math.random() * 128, 0.8 + Math.random() * 1.8, 0, Math.PI * 2);
    g.fill();
  }
  const hl = g.createRadialGradient(42, 44, 2, 42, 44, 46);
  hl.addColorStop(0, 'rgba(255,255,244,0.8)');
  hl.addColorStop(1, 'rgba(255,255,244,0)');
  g.fillStyle = hl;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ============================================================
 *  盖世小鸡
 * ============================================================ */

function makeRibbon(mat, segments = 4, segLen = 0.24, width = 0.17) {
  const root = new THREE.Group();
  const chain = [];
  let parent = root;
  for (let i = 0; i < segments; i++) {
    const seg = new THREE.Group();
    seg.position.z = i === 0 ? 0 : -segLen;
    parent.add(seg);
    const w = width * (1 - i * 0.11);
    const mesh = new THREE.Mesh(planeGeo(), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.z = -segLen / 2;
    mesh.scale.set(w, segLen * 1.08, 1);
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    seg.add(mesh);
    chain.push(seg);
    parent = seg;
  }
  return { root, chain };
}

export function createChicken() {
  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);

  const white = toonMat(0xfff9ed);
  const whiteShade = toonMat(0xecdccb);
  const cream = toonMat(0xfff0d7);
  const orange = toonMat(0xff9a2e);
  const orangeDark = toonMat(0xe56b16);
  const red = toonMat(0xe93222);
  const redFold = toonMat(0xae1724);
  const redDouble = toonMat(0xe93222, { side: THREE.DoubleSide });
  const gold = toonMat(0xffca2e, { emissive: 0xb96a00, emissiveIntensity: 0.14 });
  const goldHi = toonMat(0xfff29a, { emissive: 0xffde6a, emissiveIntensity: 0.28 });
  const dark = toonMat(0x251729);
  const iris = toonMat(0x6f4424, { emissive: 0x2a1208, emissiveIntensity: 0.2 });
  const eyeWhite = toonMat(0xfffcf6);
  const brow = toonMat(0x4d291f);
  const mouth = toonMat(0x79271c);
  const tongue = toonMat(0xff8470);
  const blush = toonMat(0xf79b8d, { transparent: true, opacity: 0.8 });
  const wattle = toonMat(0xcc3926);

  // ---------- 身体（上窄下宽的梨形）+ 胸羽 ----------
  const body = addMesh(rig, sphereGeo(24, 18), white, {
    p: [0, 0.57, 0],
    s: [0.5, 0.47, 0.44],
    outline: 1.04,
    warmOutline: true,
  });
  addMesh(rig, sphereGeo(20, 14), white, { p: [0, 0.82, 0.04], s: [0.36, 0.31, 0.34], shadow: false });
  // 胸口三片交叠短羽
  addMesh(rig, sphereGeo(18, 12), cream, { p: [0, 0.62, 0.33], s: [0.27, 0.2, 0.16], shadow: false });
  addMesh(rig, sphereGeo(14, 10), white, { p: [-0.13, 0.54, 0.34], s: [0.15, 0.13, 0.1], shadow: false });
  addMesh(rig, sphereGeo(14, 10), white, { p: [0.13, 0.54, 0.34], s: [0.15, 0.13, 0.1], shadow: false });
  addMesh(rig, sphereGeo(12, 8), whiteShade, { p: [0, 0.37, 0.38], s: [0.18, 0.1, 0.08], shadow: false });

  // ---------- 头（约与身同宽） ----------
  const head = new THREE.Group();
  head.position.set(0, 1.02, 0.07);
  rig.add(head);
  addMesh(head, sphereGeo(24, 18), white, { s: [0.48, 0.445, 0.45], outline: 1.04, warmOutline: true });

  // 眼睛：眼白 + 琥珀虹膜 + 瞳孔 + 双高光
  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 0.195, 0.06, 0.365);
    eye.rotation.y = side * 0.22;
    head.add(eye);
    addMesh(eye, sphereGeo(18, 14), eyeWhite, { s: [0.127, 0.152, 0.062], shadow: false });
    addMesh(eye, sphereGeo(16, 12), iris, { p: [-side * 0.006, -0.004, 0.031], s: [0.092, 0.115, 0.047], shadow: false });
    addMesh(eye, sphereGeo(16, 12), dark, { p: [-side * 0.004, -0.008, 0.053], s: [0.064, 0.082, 0.036], shadow: false });
    addMesh(eye, sphereGeo(10, 8), eyeWhite, { p: [-0.025, 0.04, 0.076], s: [0.031, 0.035, 0.021], shadow: false });
    addMesh(eye, sphereGeo(8, 6), eyeWhite, { p: [0.023, -0.033, 0.078], s: [0.013, 0.015, 0.01], shadow: false });
    // 粉腮红
    addMesh(head, sphereGeo(12, 10), blush, {
      p: [side * 0.33, -0.075, 0.29],
      r: [0, side * 0.55, 0],
      s: [0.08, 0.052, 0.03],
      shadow: false,
    });
    eyes.push(eye);
  }
  // 英气圆眉（位于红带下方、虹膜内侧上方）
  addMesh(head, sphereGeo(12, 6), brow, {
    p: [-0.172, 0.172, 0.422],
    r: [0, 0.18, -0.36],
    s: [0.135, 0.032, 0.036],
    shadow: false,
  });
  addMesh(head, sphereGeo(12, 6), brow, {
    p: [0.172, 0.172, 0.422],
    r: [0, -0.18, 0.36],
    s: [0.135, 0.032, 0.036],
    shadow: false,
  });

  // 喙：圆润上喙 + 下喙 + 口腔 + 小舌头 + 肉垂
  addMesh(head, sphereGeo(14, 10), mouth, { p: [0, -0.055, 0.405], s: [0.115, 0.08, 0.07], shadow: false });
  addMesh(head, sphereGeo(12, 8), tongue, { p: [0, -0.092, 0.438], s: [0.06, 0.026, 0.055], shadow: false });
  addMesh(head, sphereGeo(14, 10), orange, { p: [0, -0.005, 0.455], s: [0.125, 0.075, 0.11], shadow: false });
  const beakUpper = addMesh(head, coneGeo(18), orange, {
    p: [0, -0.012, 0.555],
    r: [Math.PI / 2, 0, 0],
    s: [0.12, 0.21, 0.105],
    outline: 1.06,
    warmOutline: true,
    shadow: false,
  });
  const beakLower = addMesh(head, coneGeo(14), orangeDark, {
    p: [0, -0.102, 0.49],
    r: [Math.PI / 2 - 0.24, 0, 0],
    s: [0.09, 0.15, 0.075],
    outline: 1.06,
    warmOutline: true,
    shadow: false,
  });
  addMesh(head, sphereGeo(12, 8), wattle, { p: [-0.058, -0.172, 0.385], s: [0.045, 0.075, 0.05], shadow: false });
  addMesh(head, sphereGeo(12, 8), wattle, { p: [0.058, -0.172, 0.385], s: [0.045, 0.075, 0.05], shadow: false });

  // 金冠：两瓣连根水滴 + 小后瓣 + 高光
  const combGroup = new THREE.Group();
  combGroup.position.set(0, 0.385, 0.02);
  head.add(combGroup);
  addMesh(combGroup, sphereGeo(20, 16), gold, {
    p: [0.025, 0.12, 0],
    r: [0.12, 0, -0.18],
    s: [0.16, 0.24, 0.13],
    outline: 1.055,
    warmOutline: true,
  });
  addMesh(combGroup, sphereGeo(16, 12), gold, {
    p: [-0.14, 0.03, 0.02],
    r: [0.12, 0, 0.44],
    s: [0.1, 0.16, 0.092],
    outline: 1.055,
    warmOutline: true,
  });
  addMesh(combGroup, sphereGeo(14, 10), gold, {
    p: [0.125, 0.02, -0.045],
    r: [0.1, 0, -0.36],
    s: [0.08, 0.12, 0.08],
    outline: 1.055,
    warmOutline: true,
  });
  addMesh(combGroup, sphereGeo(12, 8), goldHi, { p: [0.05, 0.2, 0.075], s: [0.05, 0.07, 0.035], shadow: false });
  addMesh(combGroup, sphereGeo(10, 6), goldHi, { p: [-0.155, 0.09, 0.07], s: [0.028, 0.042, 0.022], shadow: false });

  // 红头带（贴合额头的扁布带）+ 布结 + 两条长短飘带
  const bandGeo = new THREE.CylinderGeometry(1, 1.015, 1, 30, 1, true);
  const headband = new THREE.Mesh(bandGeo, toonMat(0xe93222, { side: THREE.DoubleSide }));
  headband.position.set(0, 0.255, 0);
  headband.scale.set(0.487, 0.115, 0.455);
  headband.castShadow = false;
  head.add(headband);
  addMesh(head, sphereGeo(12, 9), redFold, { p: [-0.43, 0.245, -0.07], s: [0.075, 0.07, 0.07], shadow: false });
  addMesh(head, sphereGeo(10, 8), red, { p: [-0.45, 0.25, -0.035], s: [0.057, 0.055, 0.055], shadow: false });
  const headRibbonA = makeRibbon(redDouble, 4, 0.26, 0.18);
  headRibbonA.root.position.set(-0.45, 0.25, -0.08);
  headRibbonA.root.rotation.y = 0.92;
  headRibbonA.root.rotation.z = 0.12;
  head.add(headRibbonA.root);
  const headRibbonB = makeRibbon(redDouble, 3, 0.21, 0.13);
  headRibbonB.root.position.set(-0.43, 0.235, -0.11);
  headRibbonB.root.rotation.y = 1.28;
  headRibbonB.root.rotation.x = 0.15;
  head.add(headRibbonB.root);

  // 红腰带（扁布带）+ 金边 + 布结 + 两条飘带
  const beltBand = new THREE.Mesh(bandGeo, toonMat(0xe93222, { side: THREE.DoubleSide }));
  beltBand.position.set(0, 0.43, 0.01);
  beltBand.scale.set(0.492, 0.12, 0.442);
  beltBand.castShadow = false;
  rig.add(beltBand);
  for (const y of [0.495, 0.365]) {
    const trim = new THREE.Mesh(bandGeo, toonMat(0xffc748, { side: THREE.DoubleSide, emissive: 0x8a5200, emissiveIntensity: 0.15 }));
    trim.position.set(0, y, 0.01);
    trim.scale.set(0.497, 0.017, 0.447);
    trim.castShadow = false;
    rig.add(trim);
  }
  addMesh(rig, sphereGeo(12, 9), redFold, { p: [-0.42, 0.44, 0.17], s: [0.08, 0.08, 0.075], shadow: false });
  addMesh(rig, sphereGeo(10, 8), red, { p: [-0.445, 0.44, 0.205], s: [0.055, 0.055, 0.05], shadow: false });
  const beltRibbonA = makeRibbon(redDouble, 3, 0.2, 0.16);
  beltRibbonA.root.position.set(-0.45, 0.43, 0.14);
  beltRibbonA.root.rotation.y = 1.0;
  rig.add(beltRibbonA.root);
  const beltRibbonB = makeRibbon(redDouble, 3, 0.17, 0.13);
  beltRibbonB.root.position.set(-0.43, 0.42, 0.1);
  beltRibbonB.root.rotation.y = 1.36;
  rig.add(beltRibbonB.root);

  // 翅膀：圆肩 + 3 枚错层主羽
  const makeWing = (side) => {
    const wing = new THREE.Group();
    wing.position.set(side * 0.47, 0.68, 0.02);
    rig.add(wing);
    addMesh(wing, sphereGeo(18, 12), white, { p: [side * 0.03, -0.03, 0.01], s: [0.115, 0.22, 0.23], outline: 1.05, warmOutline: true });
    const featherSets = [
      [0.07, -0.1, 0.08, 0.16, 0.078, 0.27, 0.28],
      [0.15, -0.16, -0.06, 0.15, 0.068, 0.26, 0.5],
      [0.22, -0.22, -0.18, 0.13, 0.062, 0.23, 0.7],
    ];
    featherSets.forEach(([fx, fy, fz, sx, sy, sz, rz], i) => {
      addMesh(wing, sphereGeo(14, 10), i === 1 ? cream : i === 2 ? whiteShade : white, {
        p: [side * fx, fy, fz],
        r: [0, side * -0.2 * i, side * rz],
        s: [sx, sy, sz],
        outline: 1.05,
        warmOutline: true,
        shadow: i === 0,
      });
    });
    return wing;
  };
  const wingL = makeWing(-1);
  const wingR = makeWing(1);
  wingL.rotation.z = 0.28;
  wingR.rotation.z = -0.28;

  // 尾羽：4 枚扇形
  const tail = new THREE.Group();
  tail.position.set(0, 0.68, -0.4);
  rig.add(tail);
  const tailDefs = [
    [-0.17, 0.29, 0.82],
    [-0.055, 0.37, 0.88],
    [0.055, 0.36, 0.88],
    [0.17, 0.28, 0.82],
  ];
  tailDefs.forEach(([tx, len, rx], i) => {
    addMesh(tail, sphereGeo(14, 10), i % 2 === 0 ? white : cream, {
      p: [tx, 0.12, -0.06],
      r: [-rx, 0, tx * 1.9],
      s: [0.092, len, 0.092],
      outline: 1.055,
      warmOutline: true,
      shadow: false,
    });
  });

  // 脚：腿 + 扁掌 + 三前趾 + 后趾
  const feet = [];
  for (const side of [-1, 1]) {
    const foot = new THREE.Group();
    foot.position.set(side * 0.24, 0.03, 0.04);
    foot.rotation.y = side * 0.15;
    rig.add(foot);
    addMesh(foot, cylGeo(10), orange, { p: [0, 0.12, 0], s: [0.052, 0.24, 0.052], shadow: false });
    addMesh(foot, sphereGeo(14, 10), orange, { p: [0, 0.025, 0.06], s: [0.14, 0.055, 0.18], outline: 1.06, warmOutline: true });
    for (const tx of [-0.085, 0, 0.085]) {
      addMesh(foot, sphereGeo(12, 8), orange, {
        p: [tx, 0.022, 0.2],
        r: [0, tx * 2.2, 0],
        s: [0.045, 0.044, 0.115],
        shadow: false,
      });
    }
    addMesh(foot, sphereGeo(10, 6), orangeDark, { p: [0, 0.022, -0.06], s: [0.04, 0.04, 0.075], shadow: false });
    feet.push(foot);
  }

  const model = {
    group,
    rig,
    parts: { body, head, eyes, beakUpper, beakLower, wingL, wingR, feet, tail, headRibbonA, headRibbonB, beltRibbonA, beltRibbonB, combGroup },
    _spin: 0,
    update(t, dt, p = {}) {
      const moving = !!p.moving;
      const speed = p.speed || 0;
      const peckTimer = p.peckTimer || 0;
      const peckDuration = p.peckDuration || 0.2;
      const furyActive = p.furyActive || 0;
      const furyReady = !!p.furyReady;

      const idleBob = Math.sin(t * 2.7) * 0.024;
      const runBob = moving ? Math.abs(Math.sin(t * 11.5)) * 0.07 : 0;
      let rigY = idleBob + runBob;
      let rigZ = 0;
      let rigRotX = moving ? -0.1 - Math.min(0.1, speed * 0.014) : 0;
      let rigRotZ = moving ? Math.sin(t * 11.5) * 0.07 : 0;
      let rigRotY = 0;
      let rigScaleX = 1;
      let rigScaleY = 1;
      let rigScaleZ = 1;

      // 待机时头微微抬起，减少俯视造成的低头感
      head.rotation.x = moving ? -0.035 : -0.05 + Math.sin(t * 1.6) * 0.025;

      if (peckTimer > 0) {
        const pr = Math.min(1, Math.max(0, 1 - peckTimer / peckDuration));
        // 前 16% 轻微蓄力回拉，随后快速前冲并回正（手机小屏也能看清啄击节奏）
        let windup = 0;
        let strike = 0;
        if (pr < 0.16) windup = Math.sin((pr / 0.16) * Math.PI * 0.5);
        else strike = Math.sin(Math.min(1, (pr - 0.14) / 0.8) * Math.PI);
        rigRotX += -windup * 0.14 + strike * 0.52;
        rigZ += -windup * 0.05 + strike * 0.2;
        rigY += windup * 0.02 - strike * 0.055;
        rigScaleX = 1 + strike * 0.055;
        rigScaleY = 1 - strike * 0.09 + windup * 0.03;
        rigScaleZ = 1 + strike * 0.04;
        head.rotation.x = -windup * 0.08 + strike * 0.26;
        // 头部独立向前探出，形成清晰的“伸颈—点头—回正”啄击，而不是整个身体前翻
        head.position.set(0, 1.02 - strike * 0.08 + windup * 0.025, 0.07 + strike * 0.2 - windup * 0.05);
        beakLower.rotation.x = Math.PI / 2 - 0.24 - strike * 0.46;
      } else {
        beakLower.rotation.x += (Math.PI / 2 - 0.24 - beakLower.rotation.x) * Math.min(1, dt * 14);
        head.position.y += (1.02 - head.position.y) * Math.min(1, dt * 18);
        head.position.z += (0.07 - head.position.z) * Math.min(1, dt * 18);
      }

      if (furyActive > 0) {
        this._spin += dt * 23;
        rigRotY = this._spin;
        rigY += 0.24 + Math.sin(t * 28) * 0.05;
        rigRotZ += Math.sin(t * 30) * 0.06;
        wingL.rotation.z = 1.14 + Math.sin(t * 32) * 0.3;
        wingR.rotation.z = -1.14 - Math.sin(t * 32) * 0.3;
      } else {
        this._spin = 0;
        const restingFlap = moving ? Math.abs(Math.sin(t * 13)) * 0.44 : 0.06 + Math.sin(t * 2.6) * 0.05;
        const readySpread = furyReady ? 0.8 + Math.sin(t * 9) * 0.09 : 0;
        wingL.rotation.z += (0.28 + restingFlap + readySpread - wingL.rotation.z) * Math.min(1, dt * 16);
        wingR.rotation.z += (-0.28 - restingFlap - readySpread - wingR.rotation.z) * Math.min(1, dt * 16);
        if (furyReady) {
          // 功夫满槽：挺胸、展翼、金色光环（与待机/移动/啄击一眼区分）
          rigY += 0.06 + Math.abs(Math.sin(t * 7.5)) * 0.045;
          rigRotX -= 0.08;
          rigRotZ += Math.sin(t * 7.5) * 0.035;
        }
      }

      rig.position.set(0, rigY, rigZ);
      rig.rotation.set(rigRotX, rigRotY, rigRotZ);
      rig.scale.set(rigScaleX, rigScaleY, rigScaleZ);

      feet.forEach((foot, i) => {
        if (moving && !furyActive) {
          const phase = t * 11.5 + (i === 0 ? 0 : Math.PI);
          foot.position.y = 0.03 + Math.max(0, Math.sin(phase)) * 0.125;
          foot.rotation.x = Math.sin(phase) * 0.55;
        } else {
          foot.position.y += (0.03 - foot.position.y) * Math.min(1, dt * 12);
          foot.rotation.x *= Math.max(0, 1 - dt * 10);
        }
      });

      tail.rotation.x = Math.sin(t * 3.1) * 0.05 - (moving ? 0.12 : 0);
      tail.rotation.z = Math.sin(t * 2.4 + 0.6) * 0.06;

      const wind = (moving ? 1.7 : 1) * (furyActive > 0 ? 1.9 : 1) * (furyReady ? 1.25 : 1);
      const wave = (rib, phase, base) => {
        rib.chain.forEach((seg, i) => {
          seg.rotation.y = base + Math.sin(t * 5.4 * wind - i * 0.85 + phase) * 0.2 * (0.7 + i * 0.1);
          seg.rotation.z = Math.sin(t * 4.1 * wind - i * 0.65 + phase) * 0.11;
        });
      };
      headRibbonA.root.rotation.y = 0.92 + Math.sin(t * 3.2) * 0.08;
      wave(headRibbonA, 0.2, -0.16);
      wave(headRibbonB, 1.7, -0.2);
      wave(beltRibbonA, 2.4, -0.14);
      wave(beltRibbonB, 0.8, -0.18);

      const blinkCycle = t % 4.0;
      const blink = blinkCycle > 3.86 ? 0.12 : 1;
      eyes.forEach((eye) => {
        eye.scale.y += (blink - eye.scale.y) * Math.min(1, dt * 26);
      });

      combGroup.rotation.z = Math.sin(t * 5.2 + 0.4) * 0.045 + (moving ? Math.sin(t * 11) * 0.04 : 0);
    },
  };
  model.update(0, 0.016, {});
  return model;
}

/* ============================================================
 *  三株珍稀植物（v2.0：固定花盆 + 生长阶段 + 四形态）
 * ============================================================ */

function makeGlowSprite(color, size = 1, opacity = 0.6) {
  const mat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.setScalar(size);
  return sprite;
}

function makePot(root) {
  const potMat = toonMat(0xd98652);
  const rimMat = toonMat(0xffc97a);
  const soilMat = toonMat(0x5a3a28);
  addMesh(root, new THREE.CylinderGeometry(0.42, 0.33, 0.36, 20), potMat, { p: [0, 0.2, 0], outline: 1.045, warmOutline: true });
  addMesh(root, new THREE.CylinderGeometry(0.47, 0.44, 0.1, 20), rimMat, { p: [0, 0.4, 0], outline: 1.045, warmOutline: true });
  addMesh(root, new THREE.CylinderGeometry(0.39, 0.39, 0.05, 20), soilMat, { p: [0, 0.455, 0], shadow: false });
}

const _clamp01 = (v) => Math.max(0, Math.min(1, v));
function _smoothstep(a, b, x) {
  const t = _clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
const PLANT_STRESS_TINT = new THREE.Color(0x858774);
const PLANT_DEAD_TINT = new THREE.Color(0x766b60);
const FRUIT_GREEN_TINT = new THREE.Color(0x9ccf63);

function regMat(store, mat, extra = {}) {
  store.push({
    mat,
    color: mat.color.clone(),
    emissive: mat.emissive.clone(),
    ei: mat.emissiveIntensity,
    ...extra,
  });
  return mat;
}

function addPlantLeaf(parent, mat, p, r, len, wid) {
  return addMesh(parent, sphereGeo(14, 10), mat, {
    p,
    r,
    s: [wid, len, wid * 0.36],
    outline: 1.05,
    warmOutline: true,
    shadow: false,
  });
}

function applyPlantMaterial(entry, form, hit, bloomOpen) {
  const { mat, color, emissive, ei } = entry;
  mat.color.copy(color);
  if (entry.fruit) {
    const green = 1 - _smoothstep(0.58, 0.96, bloomOpen);
    if (green > 0.001 && form !== 'withered') mat.color.lerp(FRUIT_GREEN_TINT, green * 0.86);
  }
  if (form === 'stressed') mat.color.lerp(PLANT_STRESS_TINT, 0.42);
  else if (form === 'withered') mat.color.lerp(PLANT_DEAD_TINT, 0.86);

  if (hit > 0.001) {
    mat.emissive.set(0xff3b30);
    mat.emissiveIntensity = 1.2 + (hit / 0.22) * 2.6;
  } else {
    mat.emissive.copy(emissive);
    mat.emissiveIntensity = ei * (form === 'withered' ? 0.05 : form === 'stressed' ? 0.35 : 1);
  }
}

function createOrchidModel() {
  const group = new THREE.Group();
  const pot = new THREE.Group();
  group.add(pot);
  makePot(pot);

  const plantGroup = new THREE.Group();
  plantGroup.position.y = 0.47;
  group.add(plantGroup);

  const mats = [];
  const glows = [];
  const reg = (m, extra) => regMat(mats, m, extra);
  const stemMat = reg(toonMat(0x3c9a6c, { emissive: 0x0b3a28, emissiveIntensity: 0.22 }));
  const leafMat = reg(toonMat(0x277d68, { emissive: 0x0a2f26, emissiveIntensity: 0.2 }));
  const leafLight = reg(toonMat(0x47c98b, { emissive: 0x0f3f2c, emissiveIntensity: 0.22 }));
  const petalDark = reg(toonMat(0x6a58e8, { emissive: 0x4a34ff, emissiveIntensity: 0.45 }));
  const petalLight = reg(toonMat(0x8f7eff, { emissive: 0x5f4cff, emissiveIntensity: 0.5 }));
  const petalEdge = reg(toonMat(0xb7e9ff, { emissive: 0x7cbcff, emissiveIntensity: 0.55 }));
  const petalInner = reg(toonMat(0xd8d0ff, { emissive: 0x8b7cff, emissiveIntensity: 0.5 }));
  const goldMat = reg(toonMat(0xfff1ab, { emissive: 0xffb02e, emissiveIntensity: 0.85 }));
  const calyxMat = reg(toonMat(0x4f9f6f, { emissive: 0x0f3f2a, emissiveIntensity: 0.2 }));

  // 幼苗：两片剑形叶 + 小芽
  const baseGroup = new THREE.Group();
  plantGroup.add(baseGroup);
  addPlantLeaf(baseGroup, leafMat, [-0.09, 0.22, 0.03], [-0.18, 0.25, 0.62], 0.33, 0.085);
  addPlantLeaf(baseGroup, leafLight, [0.09, 0.22, 0.01], [-0.14, -0.25, -0.62], 0.33, 0.085);
  addMesh(baseGroup, sphereGeo(10, 8), calyxMat, { p: [0, 0.3, 0.02], s: [0.055, 0.1, 0.055], shadow: false, outline: 1.06, warmOutline: true });

  const matureGroup = new THREE.Group();
  plantGroup.add(matureGroup);
  const stemGroup = new THREE.Group();
  matureGroup.add(stemGroup);
  addMesh(stemGroup, cylGeo(10), stemMat, { p: [0, 0.28, 0], r: [0.06, 0, 0.05], s: [0.032, 0.56, 0.032] });
  addMesh(stemGroup, cylGeo(10), stemMat, { p: [0.03, 0.66, 0.02], r: [0.12, 0, -0.1], s: [0.027, 0.3, 0.027] });

  const leaves = [];
  const leafPos = [
    [-0.15, 0.27, 0.05, -0.15, 0.25, 0.92, 0.34, 0.085, leafMat],
    [0.16, 0.3, 0.0, -0.1, -0.3, -0.88, 0.36, 0.09, leafLight],
    [-0.12, 0.46, 0.1, -0.35, 0.25, 0.65, 0.3, 0.08, leafLight],
    [0.13, 0.52, -0.02, -0.2, -0.3, -0.6, 0.29, 0.075, leafMat],
    [-0.05, 0.62, 0.1, -0.4, 0.1, 0.38, 0.26, 0.07, leafLight],
  ];
  leafPos.forEach(([x, y, z, rx, ry, rz, len, wid, m]) => {
    leaves.push(addPlantLeaf(stemGroup, m, [x, y, z], [rx, ry, rz], len, wid));
  });

  const bloomGroup = new THREE.Group();
  bloomGroup.position.set(0.02, 1.0, 0.05);
  bloomGroup.rotation.x = 0.55;
  stemGroup.add(bloomGroup);

  const petals = [];
  const petalPivots = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.12;
    const pivot = new THREE.Group();
    pivot.rotation.y = a;
    bloomGroup.add(pivot);
    petalPivots.push(pivot);
    petals.push(addMesh(pivot, sphereGeo(16, 10), i % 2 === 0 ? petalDark : petalLight, {
      p: [0, 0.03, 0.21],
      r: [-0.28, 0, 0],
      s: [0.105, 0.055, 0.25],
      outline: 1.05,
    }));
    addMesh(pivot, sphereGeo(8, 6), petalEdge, { p: [0, 0.068, 0.22], r: [-0.28, 0, 0], s: [0.032, 0.018, 0.19], shadow: false });
  }
  const innerPetals = [];
  const innerPivots = [];
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 3) * Math.PI * 2 + 0.65;
    bloomGroup.add(pivot);
    innerPivots.push(pivot);
    innerPetals.push(addMesh(pivot, sphereGeo(12, 8), petalInner, { p: [0, 0.09, 0.11], r: [-0.5, 0, 0], s: [0.07, 0.035, 0.15], outline: 1.05 }));
  }
  const core = addMesh(bloomGroup, sphereGeo(16, 12), goldMat, { p: [0, 0.14, 0], s: [0.105, 0.095, 0.105], outline: 1.06, warmOutline: true });
  const stamens = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    stamens.push(addMesh(bloomGroup, sphereGeo(8, 6), goldMat, { p: [Math.cos(a) * 0.11, 0.21, Math.sin(a) * 0.11], s: [0.026, 0.058, 0.026], shadow: false }));
  }

  const glow = makeGlowSprite(0x8d82ff, 1.2, 0.5);
  glow.position.set(0.02, 1.45, 0.08);
  plantGroup.add(glow);
  glows.push({ sp: glow, baseScale: 1.2, baseOp: 0.5 });
  const glowCore = makeGlowSprite(0xcfeaff, 0.52, 0.5);
  glowCore.position.set(0.02, 1.5, 0.1);
  plantGroup.add(glowCore);
  glows.push({ sp: glowCore, baseScale: 0.52, baseOp: 0.5 });

  // 盛放专属：侧花 + 星光
  const extraGroup = new THREE.Group();
  plantGroup.add(extraGroup);
  addMesh(extraGroup, cylGeo(8), stemMat, { p: [-0.25, 0.5, 0.04], r: [0.1, 0, 0.66], s: [0.022, 0.56, 0.022] });
  const sideBloom = new THREE.Group();
  sideBloom.position.set(-0.47, 0.76, 0.06);
  sideBloom.rotation.x = 0.5;
  extraGroup.add(sideBloom);
  for (let i = 0; i < 5; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 5) * Math.PI * 2 + 0.4;
    sideBloom.add(pivot);
    addMesh(pivot, sphereGeo(12, 8), i % 2 ? petalLight : petalDark, { p: [0, 0.02, 0.105], r: [-0.28, 0, 0], s: [0.06, 0.035, 0.135], outline: 1.05 });
  }
  addMesh(sideBloom, sphereGeo(12, 9), goldMat, { p: [0, 0.08, 0], s: [0.06, 0.055, 0.06], outline: 1.06, warmOutline: true });
  const sideGlow = makeGlowSprite(0x9d92ff, 0.7, 0.45);
  sideGlow.position.set(-0.47, 0.91, 0.08);
  plantGroup.add(sideGlow);
  glows.push({ sp: sideGlow, baseScale: 0.7, baseOp: 0.45, extra: true });
  const sparkles = [];
  for (let i = 0; i < 3; i++) {
    const sp = makeGlowSprite(i === 0 ? 0xfff2a8 : 0xbfeaff, 0.26, 0.85);
    plantGroup.add(sp);
    glows.push({ sp, baseScale: 0.26, baseOp: 0.85, extra: true });
    sparkles.push({ sp, phase: i * 2.1 });
  }

  return {
    group,
    plantGroup,
    mats,
    glows,
    phase: 0.3,
    update(t, s) {
      const { form, stage, bloomOpen, extraOpen, plantScale } = s;
      const withered = form === 'withered';
      const stressed = form === 'stressed';
      const sway = withered ? 0.12 : stressed ? 0.5 : 1;
      plantGroup.rotation.z = Math.sin(t * 1.5 + 0.3) * 0.032 * sway + (withered ? 0.07 : stressed ? 0.04 : 0);
      plantGroup.rotation.x = Math.sin(t * 1.2 + 0.5) * 0.02 * sway;
      baseGroup.visible = true;
      matureGroup.visible = stage >= 1;
      stemGroup.rotation.z = (withered ? 0.26 : stressed ? 0.16 : 0) + Math.sin(t * 1.2 + 0.3) * 0.025 * sway;
      bloomGroup.visible = stage >= 1;
      const bloomForm = form === 'radiant' ? 1.06 : form === 'healthy' ? 1 : stressed ? 0.68 : 0.5;
      bloomGroup.scale.setScalar(bloomOpen * bloomForm * (stage === 1 ? 0.62 : 1));
      bloomGroup.position.y = 1.0 - (stressed ? 0.07 : withered ? 0.2 : 0) - (stage === 1 ? 0.12 : 0);
      bloomGroup.rotation.z = withered ? 1.15 : stressed ? 0.5 : Math.sin(t * 1.9 + 0.7) * 0.055 * sway;
      bloomGroup.rotation.x = 0.55 + (withered ? 0.45 : stressed ? 0.22 : 0) + Math.sin(t * 1.6 + 0.2) * 0.025 * sway;

      const pcount = withered ? 2 : stressed ? 4 : 6;
      petals.forEach((p, i) => (p.visible = i < pcount));
      innerPetals.forEach((p, i) => (p.visible = !withered && (stressed ? i < 1 : true)));
      // 含苞阶段花瓣向内收拢成苞，接近成熟再充分展开
      const clusterOpen = _smoothstep(0.45, 0.92, bloomOpen);
      const clusterScale = 0.68 + 0.32 * clusterOpen;
      petalPivots.forEach((pv, i) => {
        const k = withered ? 0.72 : stressed ? 0.82 : clusterScale;
        const lift = (1 - clusterOpen) * (withered ? 0.02 : stressed ? 0.03 : 0.065);
        pv.scale.set(k, 1, k);
        if (petals[i]) petals[i].position.y = 0.03 + lift;
      });
      innerPivots.forEach((pv) => {
        const k = withered ? 0.75 : stressed ? 0.82 : 0.7 + 0.3 * clusterOpen;
        pv.scale.set(k, 1, k);
      });
      stamens.forEach((p) => (p.visible = !withered && !stressed));
      core.visible = !withered;
      const lcount = withered ? 2 : stressed ? 3 : 5;
      leaves.forEach((m, i) => (m.visible = i < lcount));

      extraGroup.visible = form === 'radiant' && extraOpen > 0.01 && stage >= 2;
      if (extraGroup.visible) {
        extraGroup.scale.setScalar(extraOpen);
        extraGroup.rotation.z = Math.sin(t * 1.4 + 1.1) * 0.035;
      }

      glows.forEach((g, gi) => {
        const isExtra = !!g.extra;
        const baseVis = form === 'radiant' ? 1 : form === 'healthy' ? 0.52 : form === 'stressed' ? 0.28 : 0;
        const op = (isExtra ? (extraGroup.visible ? extraOpen : 0) : baseVis * Math.min(1, s.growth * 3 + 0.1));
        const pulse = 0.86 + 0.14 * Math.sin(t * 2.2 + gi * 0.9);
        g.sp.material.opacity = g.baseOp * op * pulse;
        g.sp.scale.setScalar(g.baseScale * (isExtra ? Math.max(0.2, extraOpen) : 0.55 + 0.45 * plantScale) * pulse);
        g.sp.visible = op > 0.01;
      });
      sparkles.forEach(({ sp, phase }, i) => {
        const a = t * 0.9 + phase;
        sp.position.set(Math.cos(a) * (0.35 + i * 0.08), 1.42 + Math.sin(a * 1.7 + i) * 0.22, 0.1 + Math.sin(a) * 0.14);
        sp.material.opacity = extraGroup.visible ? extraOpen * (0.45 + 0.4 * Math.sin(a * 2.3 + i)) : 0;
      });

      this.barTopY = 0.47 + (stage === 0 ? 0.42 : 0.95 + 0.5 * bloomOpen) * plantScale * (withered ? 0.86 : 1);
    },
  };
}

function createFruitModel() {
  const group = new THREE.Group();
  const pot = new THREE.Group();
  group.add(pot);
  makePot(pot);
  const plantGroup = new THREE.Group();
  plantGroup.position.y = 0.47;
  group.add(plantGroup);

  const mats = [];
  const glows = [];
  const reg = (m, extra) => regMat(mats, m, extra);
  const trunkMat = reg(toonMat(0x6d9a47, { emissive: 0x1b3c18, emissiveIntensity: 0.18 }));
  const leafMat = reg(toonMat(0x729c32, { emissive: 0x1a3d16, emissiveIntensity: 0.2 }));
  const leafLight = reg(toonMat(0x9bcb52, { emissive: 0x24481c, emissiveIntensity: 0.22 }));
  const calyxMat = reg(toonMat(0x4f8a35, { emissive: 0x143415, emissiveIntensity: 0.2 }));
  const fruitTex = makeFruitTexture();
  const fruitMat = reg(toonMat(0xffffff, { map: fruitTex, emissive: 0x8a2600, emissiveIntensity: 0.26 }), { fruit: true });
  fruitMat.color.set(0xffffff);
  const goldMat = reg(toonMat(0xfff0a0, { emissive: 0xffb02e, emissiveIntensity: 0.65 }));
  const hiMat = reg(toonMat(0xfff6c8, { emissive: 0xffd35a, emissiveIntensity: 0.5 }));

  // 幼苗：短茎 + 两片圆宽子叶
  const baseGroup = new THREE.Group();
  plantGroup.add(baseGroup);
  addMesh(baseGroup, cylGeo(10), trunkMat, { p: [0, 0.12, 0], s: [0.045, 0.24, 0.045], outline: 1.06, warmOutline: true });
  addPlantLeaf(baseGroup, leafMat, [-0.12, 0.24, 0.03], [-0.15, 0.3, 0.86], 0.27, 0.115);
  addPlantLeaf(baseGroup, leafLight, [0.12, 0.24, 0.01], [-0.12, -0.3, -0.86], 0.27, 0.115);
  addMesh(baseGroup, cylGeo(8), calyxMat, { p: [0, 0.24, 0.02], s: [0.032, 0.14, 0.032], shadow: false, outline: 1.06, warmOutline: true });

  const matureGroup = new THREE.Group();
  plantGroup.add(matureGroup);
  const canopy = new THREE.Group();
  canopy.position.set(0, 0.04, 0);
  matureGroup.add(canopy);
  // 主干与枝
  addMesh(canopy, cylGeo(12), trunkMat, { p: [0, 0.35, 0], r: [0.04, 0, 0.06], s: [0.085, 0.68, 0.085], outline: 1.05, warmOutline: true });
  addMesh(canopy, cylGeo(10), trunkMat, { p: [-0.2, 0.68, 0.0], r: [0, 0, 0.78], s: [0.052, 0.42, 0.052] });
  addMesh(canopy, cylGeo(10), trunkMat, { p: [0.2, 0.66, 0.02], r: [0, 0, -0.72], s: [0.052, 0.44, 0.052] });
  addMesh(canopy, cylGeo(10), trunkMat, { p: [0.0, 0.8, -0.02], r: [0.22, 0, 0], s: [0.05, 0.28, 0.05] });

  const leaves = [];
  const leafDefs = [
    [-0.26, 0.92, 0.06, -0.1, 0.3, 0.85, 0.34, 0.175, leafMat],
    [0.27, 0.9, 0.0, -0.1, -0.35, -0.82, 0.35, 0.18, leafLight],
    [-0.04, 1.06, -0.02, -0.25, 0.1, 0.22, 0.34, 0.18, leafLight],
    [0.16, 1.0, 0.14, -0.45, -0.25, -0.55, 0.29, 0.15, leafMat],
    [-0.2, 0.86, -0.16, -0.35, 0.4, 0.58, 0.27, 0.14, leafMat],
  ];
  leafDefs.forEach(([x, y, z, rx, ry, rz, len, wid, m]) => {
    leaves.push(addPlantLeaf(canopy, m, [x, y, z], [rx, ry, rz], len, wid));
  });

  // 主果（以果柄为轴）
  const fruitGroup = new THREE.Group();
  fruitGroup.position.set(0, 0.94, 0.14);
  canopy.add(fruitGroup);
  const mainFruit = new THREE.Group();
  fruitGroup.add(mainFruit);
  addMesh(mainFruit, cylGeo(8), trunkMat, { p: [0, 0.12, 0], s: [0.026, 0.24, 0.026], shadow: false });
  addMesh(mainFruit, sphereGeo(22, 16), fruitMat, { p: [0, -0.16, 0], s: [0.33, 0.4, 0.305], outline: 1.045, warmOutline: true });
  // 果肩高光与果尖金光
  const shoulderHi = addMesh(mainFruit, sphereGeo(12, 8), hiMat, { p: [-0.11, -0.01, 0.23], r: [0.2, -0.25, 0.2], s: [0.075, 0.045, 0.04], shadow: false });
  const tipGlow = addMesh(mainFruit, sphereGeo(10, 8), goldMat, { p: [0, -0.54, 0.02], s: [0.055, 0.032, 0.045], shadow: false });
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3;
    addMesh(mainFruit, sphereGeo(10, 6), calyxMat, {
      p: [Math.cos(a) * 0.13, 0.24, Math.sin(a) * 0.13],
      r: [0.3 * Math.cos(a), 0, -0.3 * Math.sin(a)],
      s: [0.12, 0.035, 0.07],
      shadow: false,
    });
  }

  // 盛放专属：两侧小果 + 2 片额外顶叶 + 光晕/闪耀
  const extraGroup = new THREE.Group();
  plantGroup.add(extraGroup);
  const sideFruits = [];
  for (const side of [-1, 1]) {
    const sg = new THREE.Group();
    sg.position.set(side * 0.41, 0.8, 0.14);
    extraGroup.add(sg);
    addMesh(sg, sphereGeo(16, 12), fruitMat, { p: [0, 0, 0], s: [0.16, 0.18, 0.15], outline: 1.05, warmOutline: true });
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + side * 0.3;
      addMesh(sg, sphereGeo(8, 6), calyxMat, { p: [Math.cos(a) * 0.06, 0.15, Math.sin(a) * 0.06], s: [0.06, 0.025, 0.04], shadow: false });
    }
    addMesh(sg, cylGeo(6), trunkMat, { p: [side * -0.03, 0.19, -0.02], r: [0, 0, side * 0.45], s: [0.018, 0.14, 0.018], shadow: false });
    sideFruits.push(sg);
  }
  const extraLeaves = [
    addPlantLeaf(extraGroup, leafLight, [-0.34, 0.94, -0.08], [-0.3, 0.5, 0.98], 0.3, 0.15),
    addPlantLeaf(extraGroup, leafMat, [0.34, 0.95, -0.06], [-0.25, -0.5, -0.98], 0.3, 0.15),
  ];
  const halo = makeGlowSprite(0xffa64d, 1.05, 0.34);
  halo.position.set(0, 0.95, 0.14);
  plantGroup.add(halo);
  glows.push({ sp: halo, baseScale: 1.05, baseOp: 0.34 });
  const extraHalo = makeGlowSprite(0xffd76a, 0.8, 0.4);
  extraHalo.position.set(0, 0.9, 0.18);
  plantGroup.add(extraHalo);
  glows.push({ sp: extraHalo, baseScale: 0.8, baseOp: 0.4, extra: true });
  const sparkles = [];
  for (let i = 0; i < 3; i++) {
    const sp = makeGlowSprite(0xfff0a0, 0.26, 0.85);
    plantGroup.add(sp);
    glows.push({ sp, baseScale: 0.26, baseOp: 0.85, extra: true });
    sparkles.push({ sp, phase: i * 1.9 });
  }

  return {
    group,
    plantGroup,
    mats,
    glows,
    phase: 1.4,
    update(t, s) {
      const { form, stage, bloomOpen, extraOpen, plantScale } = s;
      const withered = form === 'withered';
      const stressed = form === 'stressed';
      const sway = withered ? 0.12 : stressed ? 0.5 : 1;
      plantGroup.rotation.z = Math.sin(t * 1.35 + 1.2) * 0.03 * sway + (withered ? 0.07 : stressed ? 0.04 : 0);
      plantGroup.rotation.x = Math.sin(t * 1.25 + 0.8) * 0.018 * sway;
      baseGroup.visible = true;
      matureGroup.visible = stage >= 1;
      canopy.rotation.z = (withered ? 0.2 : stressed ? 0.12 : 0) + Math.sin(t * 1.4 + 1.2) * 0.025 * sway;

      const leafLimit = withered ? 2 : stressed ? 3 : 5;
      leaves.forEach((m, i) => (m.visible = i < leafLimit));

      const fScale = form === 'radiant' ? 1.08 : form === 'healthy' ? 1 : stressed ? 0.7 : 0.3;
      fruitGroup.visible = stage >= 1;
      fruitGroup.position.y = 0.94 - (stressed ? 0.07 : withered ? 0.22 : 0) - (stage === 1 ? 0.12 : 0);
      fruitGroup.rotation.z = withered ? 0.95 : stressed ? 0.42 : Math.sin(t * 1.9 + 1.4) * 0.05 * sway;
      fruitGroup.rotation.x = Math.sin(t * 1.5 + 0.4) * 0.025 * sway;
      mainFruit.scale.setScalar(bloomOpen * fScale * (stage === 1 ? 0.58 : 1));
      shoulderHi.visible = !withered && !stressed;
      tipGlow.visible = !withered;

      extraGroup.visible = form === 'radiant' && extraOpen > 0.01 && stage >= 2;
      if (extraGroup.visible) {
        extraGroup.scale.setScalar(extraOpen);
        extraGroup.rotation.z = Math.sin(t * 1.5 + 1.0) * 0.03;
        sideFruits.forEach((sg, i) => { sg.position.y = 0.8 + Math.sin(t * 2.0 + i * 1.3) * 0.02; });
      }

      glows.forEach((g, gi) => {
        const isExtra = !!g.extra;
        const baseVis = form === 'radiant' ? 1 : form === 'healthy' ? 0.46 : form === 'stressed' ? 0.22 : 0;
        const op = isExtra ? (extraGroup.visible ? extraOpen : 0) : baseVis * Math.min(1, s.growth * 3 + 0.1);
        const pulse = 0.86 + 0.14 * Math.sin(t * 2.0 + gi * 0.8);
        g.sp.material.opacity = g.baseOp * op * pulse;
        g.sp.scale.setScalar(g.baseScale * (isExtra ? Math.max(0.2, extraOpen) : 0.55 + 0.45 * plantScale) * pulse);
        g.sp.visible = op > 0.01;
      });
      sparkles.forEach(({ sp, phase }, i) => {
        const a = t * 0.85 + phase;
        sp.position.set(Math.cos(a) * (0.38 + i * 0.07), 0.96 + Math.sin(a * 1.6 + i) * 0.24, 0.2 + Math.sin(a) * 0.14);
        sp.material.opacity = extraGroup.visible ? extraOpen * (0.45 + 0.4 * Math.sin(a * 2.3 + i)) : 0;
      });

      this.barTopY = 0.47 + (stage === 0 ? 0.42 : 0.92 + 0.55 * bloomOpen) * plantScale * (withered ? 0.86 : 1);
    },
  };
}

function createVineModel() {
  const group = new THREE.Group();
  const pot = new THREE.Group();
  group.add(pot);
  makePot(pot);
  const plantGroup = new THREE.Group();
  plantGroup.position.y = 0.47;
  group.add(plantGroup);

  const mats = [];
  const glows = [];
  const reg = (m, extra) => regMat(mats, m, extra);
  const vineMat = reg(toonMat(0x17845d, { emissive: 0x0a5a48, emissiveIntensity: 0.3 }));
  const vineLight = reg(toonMat(0x47c98b, { emissive: 0x17806a, emissiveIntensity: 0.3 }));
  const leafMat = reg(toonMat(0x2eaa72, { emissive: 0x0b4a34, emissiveIntensity: 0.24 }));
  const leafLight = reg(toonMat(0x7bdfa4, { emissive: 0x1d6b43, emissiveIntensity: 0.26 }));
  const dropMat = reg(toonMat(0x14d9d0, { emissive: 0x33f2e6, emissiveIntensity: 0.95 }));
  const dropHi = reg(toonMat(0xc6fff4, { emissive: 0x9bfff2, emissiveIntensity: 0.9 }));

  // 幼苗：两片心形叶 + 向右弯的嫩梢
  const baseGroup = new THREE.Group();
  plantGroup.add(baseGroup);
  addPlantLeaf(baseGroup, leafMat, [-0.1, 0.2, 0.03], [-0.18, 0.3, 0.74], 0.22, 0.14);
  addPlantLeaf(baseGroup, leafLight, [0.11, 0.19, 0.0], [-0.15, -0.3, -0.74], 0.22, 0.14);
  const shootCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0),
    new THREE.Vector3(0.04, 0.16, 0.02),
    new THREE.Vector3(0.14, 0.26, 0.03),
    new THREE.Vector3(0.18, 0.34, 0.02),
  ]);
  addMesh(baseGroup, new THREE.TubeGeometry(shootCurve, 10, 0.028, 6, false), vineLight, { shadow: false });

  const matureGroup = new THREE.Group();
  plantGroup.add(matureGroup);
  const stemGroup = new THREE.Group();
  matureGroup.add(stemGroup);

  // 主藤（S 形 + 顶部卷曲）
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0),
    new THREE.Vector3(-0.12, 0.32, 0.03),
    new THREE.Vector3(0.06, 0.58, -0.03),
    new THREE.Vector3(0.22, 0.8, 0.02),
    new THREE.Vector3(0.06, 1.02, 0.05),
    new THREE.Vector3(-0.18, 1.12, 0.02),
    new THREE.Vector3(-0.36, 1.05, -0.02),
    new THREE.Vector3(-0.36, 0.9, 0.0),
    new THREE.Vector3(-0.22, 0.86, 0.03),
    new THREE.Vector3(-0.14, 0.97, 0.04),
  ]);
  const mainTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 46, 0.05, 8, false), vineMat);
  mainTube.castShadow = true;
  stemGroup.add(mainTube);
  addMesh(stemGroup, sphereGeo(12, 8), vineLight, { p: [-0.14, 0.97, 0.04], s: [0.075, 0.095, 0.075], outline: 1.06, warmOutline: true });
  const sideCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02, 0.42, 0),
    new THREE.Vector3(0.22, 0.52, 0.05),
    new THREE.Vector3(0.4, 0.66, 0.07),
    new THREE.Vector3(0.42, 0.82, 0.05),
    new THREE.Vector3(0.33, 0.9, 0.05),
  ]);
  const sideTube = new THREE.Mesh(new THREE.TubeGeometry(sideCurve, 22, 0.036, 7, false), vineLight);
  sideTube.castShadow = true;
  stemGroup.add(sideTube);

  // 6 片基础心形叶
  const leaves = [];
  const leafDefs = [
    [-0.17, 0.4, 0.06, -0.15, 0.4, 0.92, 0.23, 0.15, leafMat],
    [0.15, 0.55, 0.02, -0.12, -0.5, -0.9, 0.24, 0.155, leafLight],
    [-0.07, 0.74, -0.04, -0.25, 0.2, 0.55, 0.21, 0.14, leafMat],
    [0.24, 0.85, 0.06, -0.1, -0.3, -0.72, 0.2, 0.14, leafLight],
    [0.37, 0.66, 0.08, -0.2, -0.6, -0.6, 0.2, 0.135, leafMat],
    [-0.28, 0.6, 0.06, -0.15, 0.6, 0.72, 0.19, 0.13, leafLight],
  ];
  leafDefs.forEach(([x, y, z, rx, ry, rz, len, wid, m]) => {
    leaves.push(addPlantLeaf(stemGroup, m, [x, y, z], [rx, ry, rz], len, wid));
  });

  // 露滴（主藤 1 枚 + 侧藤 1 枚；第 3 枚在盛放组）
  const drops = [];
  const makeDrop = (parent, x, y, z, r, phase) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    const mesh = addMesh(g, sphereGeo(14, 10), dropMat, { p: [0, 0, 0], s: [r * 0.85, r * 1.32, r * 0.85], outline: 1.07, warmOutline: true, shadow: false });
    addMesh(g, sphereGeo(10, 6), dropHi, { p: [-r * 0.28, r * 0.45, r * 0.55], s: [r * 0.26, r * 0.34, r * 0.2], shadow: false });
    const glow = makeGlowSprite(0x7ffff2, r * 7.5, 0.55);
    g.add(glow);
    drops.push({ g, mesh, glow, baseY: y, baseR: r, phase, glowBaseScale: r * 7.5 });
    return g;
  };
  makeDrop(stemGroup, -0.24, 0.98, 0.11, 0.085, 0);
  makeDrop(stemGroup, 0.36, 0.86, 0.11, 0.07, 1.2);

  // 盛放专属：额外下卷侧藤 + 第 3 枚露滴 + 2 片新叶 + 闪点
  const extraGroup = new THREE.Group();
  plantGroup.add(extraGroup);
  const extraCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.02, 0.3, 0),
    new THREE.Vector3(-0.24, 0.36, 0.03),
    new THREE.Vector3(-0.42, 0.5, 0.05),
    new THREE.Vector3(-0.44, 0.68, 0.04),
    new THREE.Vector3(-0.33, 0.76, 0.05),
  ]);
  const extraTube = new THREE.Mesh(new THREE.TubeGeometry(extraCurve, 22, 0.036, 7, false), vineLight);
  extraTube.castShadow = true;
  extraGroup.add(extraTube);
  const extraLeaves = [
    addPlantLeaf(extraGroup, leafLight, [-0.3, 0.48, 0.08], [-0.2, 0.5, 0.82], 0.2, 0.13),
    addPlantLeaf(extraGroup, leafMat, [0.02, 0.98, -0.02], [-0.25, 0.2, -0.45], 0.19, 0.125),
  ];
  const extraDrop = makeDrop(extraGroup, -0.48, 0.74, 0.1, 0.072, 2.4);
  drops[drops.length - 1].extra = true;
  const extraSparkles = [];
  for (let i = 0; i < 3; i++) {
    const sp = makeGlowSprite(0xa8fff2, 0.24, 0.85);
    plantGroup.add(sp);
    glows.push({ sp, baseScale: 0.24, baseOp: 0.85, extra: true });
    extraSparkles.push({ sp, phase: i * 1.7 });
  }
  glows.push({ sp: drops[0].glow, baseScale: drops[0].glowBaseScale, baseOp: 0.55, dropGlow: true });
  glows.push({ sp: drops[1].glow, baseScale: drops[1].glowBaseScale, baseOp: 0.55, dropGlow: true });
  glows.push({ sp: extraDrop === extraGroup ? null : drops[2].glow, baseScale: drops[2].glowBaseScale, baseOp: 0.55, dropGlow: true, extra: true });

  return {
    group,
    plantGroup,
    mats,
    glows,
    phase: 2.3,
    update(t, s) {
      const { form, stage, bloomOpen, extraOpen, plantScale } = s;
      const withered = form === 'withered';
      const stressed = form === 'stressed';
      const sway = withered ? 0.12 : stressed ? 0.5 : 1;
      plantGroup.rotation.z = Math.sin(t * 1.4 + 2.2) * 0.032 * sway + (withered ? 0.08 : stressed ? 0.04 : 0);
      plantGroup.rotation.x = Math.sin(t * 1.2 + 1.7) * 0.018 * sway;
      baseGroup.visible = true;
      matureGroup.visible = stage >= 1;
      stemGroup.rotation.z = (withered ? 0.28 : stressed ? 0.16 : 0) + Math.sin(t * 1.45 + 2.2) * 0.03 * sway;
      stemGroup.rotation.x = Math.sin(t * 1.25 + 0.5) * 0.02 * sway;
      stemGroup.scale.y = (stage === 1 ? 0.72 : 1) * (withered ? 0.86 : 1);

      const leafLimit = withered ? 2 : stressed ? 4 : 6;
      leaves.forEach((m, i) => (m.visible = i < leafLimit));

      // 露滴：枯萎无；受创只剩 1 枚且缩小；健康 2 枚；盛放 3 枚
      const dropsAllowed = withered ? 0 : stressed ? 1 : 2;
      drops.forEach((d, i) => {
        const isExtra = !!d.extra;
        const show = stage >= 2 && (isExtra ? extraGroup.visible : i < dropsAllowed);
        d.g.visible = show;
        if (!show) return;
        const sz = (stressed ? 0.62 : 1) * (isExtra ? extraOpen : 1);
        const pulse = 0.9 + 0.12 * Math.sin(t * 2.6 + d.phase);
        d.mesh.scale.set(d.baseR * 0.85 * sz, d.baseR * 1.32 * sz * pulse, d.baseR * 0.85 * sz);
        d.g.position.y = d.baseY + Math.sin(t * 2.1 + d.phase) * 0.022 * sway;
      });

      extraGroup.visible = form === 'radiant' && extraOpen > 0.01 && stage >= 2;
      if (extraGroup.visible) {
        extraGroup.scale.setScalar(extraOpen);
        extraGroup.rotation.z = Math.sin(t * 1.35 + 1.4) * 0.03;
      }

      glows.forEach((g, gi) => {
        if (!g.sp) return;
        const isExtra = !!g.extra;
        const baseVis = form === 'radiant' ? 1 : form === 'healthy' ? 0.5 : form === 'stressed' ? 0.24 : 0;
        const op = isExtra ? (extraGroup.visible && extraDrop.visible ? extraOpen : 0) : baseVis * Math.min(1, s.growth * 3 + 0.1);
        const pulse = 0.85 + 0.15 * Math.sin(t * 2.5 + gi * 0.9);
        g.sp.material.opacity = g.baseOp * op * pulse * (g.dropGlow ? (stage >= 2 ? 1 : 0) : 1);
        g.sp.scale.setScalar(g.baseScale * (isExtra ? Math.max(0.2, extraOpen) : (g.dropGlow ? (stressed ? 0.64 : 1) : 0.55 + 0.45 * plantScale)) * pulse);
        g.sp.visible = op > 0.01;
      });
      extraSparkles.forEach(({ sp, phase }, i) => {
        const a = t * 0.8 + phase;
        sp.position.set(Math.cos(a) * (0.36 + i * 0.08), 0.9 + Math.sin(a * 1.7 + i) * 0.25, 0.18 + Math.sin(a) * 0.14);
        sp.material.opacity = extraGroup.visible ? extraOpen * (0.45 + 0.4 * Math.sin(a * 2.3 + i)) : 0;
      });

      this.barTopY = 0.47 + (stage === 0 ? 0.36 : 0.95 + 0.42 * bloomOpen) * plantScale * (withered ? 0.85 : 1);
    },
  };
}

function createSunModel() {
  const group = new THREE.Group();
  const pot = new THREE.Group();
  group.add(pot);
  makePot(pot);
  const plantGroup = new THREE.Group();
  plantGroup.position.y = 0.47;
  group.add(plantGroup);

  const mats = [];
  const glows = [];
  const reg = (m, extra) => regMat(mats, m, extra);
  const stemMat = reg(toonMat(0x3f9e5c, { emissive: 0x0c3a24, emissiveIntensity: 0.22 }));
  const leafMat = reg(toonMat(0x2f8f55, { emissive: 0x0a2f1e, emissiveIntensity: 0.2 }));
  const leafLight = reg(toonMat(0x6bc86b, { emissive: 0x174a26, emissiveIntensity: 0.22 }));
  const petalGold = reg(toonMat(0xffb52e, { emissive: 0xff8a00, emissiveIntensity: 0.35 }));
  const petalLight = reg(toonMat(0xffdf6a, { emissive: 0xffba2a, emissiveIntensity: 0.45 }));
  const petalDark = reg(toonMat(0xf08d1c, { emissive: 0xc75f00, emissiveIntensity: 0.28 }));
  const coreMat = reg(toonMat(0x7a4a1d, { emissive: 0x4a2400, emissiveIntensity: 0.2 }));
  const seedMat = reg(toonMat(0xffeaa0, { emissive: 0xffc23a, emissiveIntensity: 0.7 }));
  const calyxMat = reg(toonMat(0x4f9f4f, { emissive: 0x0f3b20, emissiveIntensity: 0.2 }));

  // 幼苗：两片宽叶 + 小芽
  const baseGroup = new THREE.Group();
  plantGroup.add(baseGroup);
  addPlantLeaf(baseGroup, leafMat, [-0.1, 0.22, 0.03], [-0.16, 0.25, 0.68], 0.3, 0.12);
  addPlantLeaf(baseGroup, leafLight, [0.1, 0.22, 0.01], [-0.12, -0.25, -0.68], 0.3, 0.12);
  addMesh(baseGroup, sphereGeo(10, 8), calyxMat, { p: [0, 0.3, 0.02], s: [0.06, 0.11, 0.06], shadow: false, outline: 1.06, warmOutline: true });

  const matureGroup = new THREE.Group();
  plantGroup.add(matureGroup);
  const stemGroup = new THREE.Group();
  matureGroup.add(stemGroup);
  addMesh(stemGroup, cylGeo(10), stemMat, { p: [0, 0.3, 0], r: [0.05, 0, 0.04], s: [0.04, 0.6, 0.04] });
  addMesh(stemGroup, cylGeo(10), stemMat, { p: [0.02, 0.68, 0.02], r: [0.1, 0, -0.08], s: [0.032, 0.26, 0.032] });

  const leaves = [];
  const leafPos = [
    [-0.17, 0.25, 0.05, -0.15, 0.3, 0.95, 0.32, 0.17, leafMat],
    [0.18, 0.28, 0.0, -0.1, -0.35, -0.9, 0.33, 0.175, leafLight],
    [-0.13, 0.45, 0.1, -0.3, 0.25, 0.65, 0.3, 0.16, leafLight],
    [0.14, 0.5, -0.03, -0.2, -0.3, -0.6, 0.28, 0.15, leafMat],
    [-0.04, 0.58, 0.1, -0.38, 0.1, 0.36, 0.26, 0.145, leafLight],
  ];
  leafPos.forEach(([x, y, z, rx, ry, rz, len, wid, m]) => {
    leaves.push(addPlantLeaf(stemGroup, m, [x, y, z], [rx, ry, rz], len, wid));
  });

  const bloomGroup = new THREE.Group();
  bloomGroup.position.set(0.02, 1.0, 0.05);
  bloomGroup.rotation.x = 0.5;
  stemGroup.add(bloomGroup);

  const petals = [];
  const petalPivots = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.1;
    const pivot = new THREE.Group();
    pivot.rotation.y = a;
    bloomGroup.add(pivot);
    petalPivots.push(pivot);
    petals.push(
      addMesh(pivot, sphereGeo(16, 10), i % 2 === 0 ? petalGold : petalLight, {
        p: [0, 0.03, 0.2],
        r: [-0.22, 0, 0],
        s: [0.135, 0.055, 0.25],
        outline: 1.05,
        warmOutline: true,
      })
    );
    addMesh(pivot, sphereGeo(8, 6), petalDark, { p: [0, 0.075, 0.22], r: [-0.22, 0, 0], s: [0.035, 0.02, 0.16], shadow: false });
  }
  const innerPetals = [];
  const innerPivots = [];
  for (let i = 0; i < 6; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 6) * Math.PI * 2 + 0.42;
    bloomGroup.add(pivot);
    innerPivots.push(pivot);
    innerPetals.push(addMesh(pivot, sphereGeo(12, 8), petalLight, { p: [0, 0.08, 0.1], r: [-0.42, 0, 0], s: [0.085, 0.04, 0.14], outline: 1.05, warmOutline: true }));
  }
  const core = addMesh(bloomGroup, sphereGeo(18, 14), coreMat, { p: [0, 0.13, 0], s: [0.16, 0.1, 0.16], outline: 1.06, warmOutline: true });
  const seeds = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 === 0 ? 0.11 : 0.065;
    seeds.push(addMesh(bloomGroup, sphereGeo(8, 6), seedMat, { p: [Math.cos(a) * r, 0.205, Math.sin(a) * r], s: [0.026, 0.024, 0.026], shadow: false }));
  }
  addMesh(bloomGroup, sphereGeo(10, 8), seedMat, { p: [0, 0.215, 0], s: [0.035, 0.028, 0.035], shadow: false });

  const glow = makeGlowSprite(0xffc64a, 1.25, 0.48);
  glow.position.set(0.02, 1.42, 0.08);
  plantGroup.add(glow);
  glows.push({ sp: glow, baseScale: 1.25, baseOp: 0.48 });
  const glowCore = makeGlowSprite(0xfff0b0, 0.55, 0.5);
  glowCore.position.set(0.02, 1.48, 0.1);
  plantGroup.add(glowCore);
  glows.push({ sp: glowCore, baseScale: 0.55, baseOp: 0.5 });

  const extraGroup = new THREE.Group();
  plantGroup.add(extraGroup);
  addMesh(extraGroup, cylGeo(8), stemMat, { p: [-0.25, 0.5, 0.04], r: [0.1, 0, 0.66], s: [0.022, 0.56, 0.022] });
  const sideBloom = new THREE.Group();
  sideBloom.position.set(-0.48, 0.76, 0.06);
  sideBloom.rotation.x = 0.5;
  extraGroup.add(sideBloom);
  for (let i = 0; i < 6; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 6) * Math.PI * 2 + 0.4;
    sideBloom.add(pivot);
    addMesh(pivot, sphereGeo(12, 8), i % 2 ? petalLight : petalDark, { p: [0, 0.02, 0.1], r: [-0.24, 0, 0], s: [0.065, 0.035, 0.135], outline: 1.05, warmOutline: true });
  }
  addMesh(sideBloom, sphereGeo(12, 9), coreMat, { p: [0, 0.07, 0], s: [0.075, 0.055, 0.075], outline: 1.06, warmOutline: true });
  const sideGlow = makeGlowSprite(0xffd36a, 0.7, 0.42);
  sideGlow.position.set(-0.48, 0.9, 0.08);
  plantGroup.add(sideGlow);
  glows.push({ sp: sideGlow, baseScale: 0.7, baseOp: 0.42, extra: true });
  const sparkles = [];
  for (let i = 0; i < 3; i++) {
    const sp = makeGlowSprite(i === 0 ? 0xfff2a8 : 0xffd45c, 0.26, 0.85);
    plantGroup.add(sp);
    glows.push({ sp, baseScale: 0.26, baseOp: 0.85, extra: true });
    sparkles.push({ sp, phase: i * 2.1 });
  }

  return {
    group,
    plantGroup,
    mats,
    glows,
    update(t, s) {
      const { form, stage, bloomOpen, extraOpen, plantScale } = s;
      const withered = form === 'withered';
      const stressed = form === 'stressed';
      const sway = withered ? 0.12 : stressed ? 0.5 : 1;
      plantGroup.rotation.z = Math.sin(t * 1.5 + 0.6) * 0.032 * sway + (withered ? 0.07 : stressed ? 0.04 : 0);
      plantGroup.rotation.x = Math.sin(t * 1.2 + 0.9) * 0.02 * sway;
      baseGroup.visible = true;
      matureGroup.visible = stage >= 1;
      stemGroup.rotation.z = (withered ? 0.26 : stressed ? 0.16 : 0) + Math.sin(t * 1.25 + 0.3) * 0.025 * sway;
      bloomGroup.visible = stage >= 1;
      const bloomForm = form === 'radiant' ? 1.06 : form === 'healthy' ? 1 : stressed ? 0.68 : 0.5;
      bloomGroup.scale.setScalar(bloomOpen * bloomForm * (stage === 1 ? 0.6 : 1));
      bloomGroup.position.y = 1.0 - (stressed ? 0.07 : withered ? 0.2 : 0) - (stage === 1 ? 0.12 : 0);
      bloomGroup.rotation.z = withered ? 1.15 : stressed ? 0.5 : Math.sin(t * 1.8 + 0.7) * 0.055 * sway;
      bloomGroup.rotation.x = 0.5 + (withered ? 0.45 : stressed ? 0.22 : 0) + Math.sin(t * 1.55 + 0.2) * 0.025 * sway;
      const pcount = withered ? 2 : stressed ? 5 : 8;
      petals.forEach((p, i) => (p.visible = i < pcount));
      innerPetals.forEach((p, i) => (p.visible = !withered && (stressed ? i < 2 : true)));
      const clusterOpen = _smoothstep(0.45, 0.92, bloomOpen);
      const clusterScale = 0.68 + 0.32 * clusterOpen;
      petalPivots.forEach((pv) => {
        const k = withered ? 0.72 : stressed ? 0.82 : clusterScale;
        pv.scale.set(k, 1, k);
      });
      innerPivots.forEach((pv) => {
        const k = withered ? 0.75 : stressed ? 0.82 : 0.7 + 0.3 * clusterOpen;
        pv.scale.set(k, 1, k);
      });
      seeds.forEach((m) => (m.visible = !withered && !stressed));
      core.visible = !withered;
      const lcount = withered ? 2 : stressed ? 3 : 5;
      leaves.forEach((m, i) => (m.visible = i < lcount));

      extraGroup.visible = form === 'radiant' && extraOpen > 0.01 && stage >= 2;
      if (extraGroup.visible) {
        extraGroup.scale.setScalar(extraOpen);
        extraGroup.rotation.z = Math.sin(t * 1.4 + 1.1) * 0.035;
      }
      glows.forEach((g, gi) => {
        const isExtra = !!g.extra;
        const baseVis = form === 'radiant' ? 1 : form === 'healthy' ? 0.52 : form === 'stressed' ? 0.28 : 0;
        const op = isExtra ? (extraGroup.visible ? extraOpen : 0) : baseVis * Math.min(1, s.growth * 3 + 0.1);
        const pulse = 0.86 + 0.14 * Math.sin(t * 2.2 + gi * 0.9);
        g.sp.material.opacity = g.baseOp * op * pulse;
        g.sp.scale.setScalar(g.baseScale * (isExtra ? Math.max(0.2, extraOpen) : 0.55 + 0.45 * plantScale) * pulse);
        g.sp.visible = op > 0.01;
      });
      sparkles.forEach(({ sp, phase }, i) => {
        const a = t * 0.9 + phase;
        sp.position.set(Math.cos(a) * (0.36 + i * 0.08), 1.4 + Math.sin(a * 1.7 + i) * 0.22, 0.1 + Math.sin(a) * 0.14);
        sp.material.opacity = extraGroup.visible ? extraOpen * (0.45 + 0.4 * Math.sin(a * 2.3 + i)) : 0;
      });
      this.barTopY = 0.47 + (stage === 0 ? 0.42 : 0.95 + 0.48 * bloomOpen) * plantScale * (withered ? 0.86 : 1);
    },
  };
}

function createPeachModel() {
  const group = new THREE.Group();
  const pot = new THREE.Group();
  group.add(pot);
  makePot(pot);
  const plantGroup = new THREE.Group();
  plantGroup.position.y = 0.47;
  group.add(plantGroup);

  const mats = [];
  const glows = [];
  const reg = (m, extra) => regMat(mats, m, extra);
  const trunkMat = reg(toonMat(0x8a5a3c, { emissive: 0x1e0e08, emissiveIntensity: 0.2 }));
  const leafMat = reg(toonMat(0x4f9a4a, { emissive: 0x113514, emissiveIntensity: 0.2 }));
  const leafLight = reg(toonMat(0x7ac56a, { emissive: 0x1c431c, emissiveIntensity: 0.22 }));
  const calyxMat = reg(toonMat(0x4a8a3f, { emissive: 0x123414, emissiveIntensity: 0.2 }));
  const peachTex = makePeachTexture();
  const fruitMat = reg(toonMat(0xffffff, { map: peachTex, emissive: 0x8a2a3a, emissiveIntensity: 0.22 }), { fruit: true });
  fruitMat.color.set(0xffffff);
  const goldMat = reg(toonMat(0xfff0a0, { emissive: 0xffb02e, emissiveIntensity: 0.6 }));
  const hiMat = reg(toonMat(0xfff3d6, { emissive: 0xffd9a0, emissiveIntensity: 0.45 }));
  const creaseMat = reg(toonMat(0xff6a7a, { emissive: 0x7a1a2a, emissiveIntensity: 0.2 }));

  const baseGroup = new THREE.Group();
  plantGroup.add(baseGroup);
  addMesh(baseGroup, cylGeo(10), trunkMat, { p: [0, 0.12, 0], s: [0.045, 0.24, 0.045], outline: 1.06, warmOutline: true });
  addPlantLeaf(baseGroup, leafMat, [-0.12, 0.24, 0.03], [-0.15, 0.3, 0.86], 0.27, 0.115);
  addPlantLeaf(baseGroup, leafLight, [0.12, 0.24, 0.01], [-0.12, -0.3, -0.86], 0.27, 0.115);
  addMesh(baseGroup, cylGeo(8), calyxMat, { p: [0, 0.24, 0.02], s: [0.032, 0.14, 0.032], shadow: false, outline: 1.06, warmOutline: true });

  const matureGroup = new THREE.Group();
  plantGroup.add(matureGroup);
  const canopy = new THREE.Group();
  canopy.position.set(0, 0.04, 0);
  matureGroup.add(canopy);
  addMesh(canopy, cylGeo(12), trunkMat, { p: [0, 0.35, 0], r: [0.04, 0, 0.06], s: [0.085, 0.68, 0.085], outline: 1.05, warmOutline: true });
  addMesh(canopy, cylGeo(10), trunkMat, { p: [-0.2, 0.68, 0.0], r: [0, 0, 0.78], s: [0.052, 0.42, 0.052] });
  addMesh(canopy, cylGeo(10), trunkMat, { p: [0.2, 0.66, 0.02], r: [0, 0, -0.72], s: [0.052, 0.44, 0.052] });
  addMesh(canopy, cylGeo(10), trunkMat, { p: [0.0, 0.8, -0.02], r: [0.22, 0, 0], s: [0.05, 0.28, 0.05] });

  const leaves = [];
  const leafDefs = [
    [-0.26, 0.92, 0.06, -0.1, 0.3, 0.85, 0.34, 0.175, leafMat],
    [0.27, 0.9, 0.0, -0.1, -0.35, -0.82, 0.35, 0.18, leafLight],
    [-0.04, 1.06, -0.02, -0.25, 0.1, 0.22, 0.34, 0.18, leafLight],
    [0.16, 1.0, 0.14, -0.45, -0.25, -0.55, 0.29, 0.15, leafMat],
    [-0.2, 0.86, -0.16, -0.35, 0.4, 0.58, 0.27, 0.14, leafMat],
  ];
  leafDefs.forEach(([x, y, z, rx, ry, rz, len, wid, m]) => {
    leaves.push(addPlantLeaf(canopy, m, [x, y, z], [rx, ry, rz], len, wid));
  });

  const fruitGroup = new THREE.Group();
  fruitGroup.position.set(0, 0.94, 0.14);
  canopy.add(fruitGroup);
  const mainFruit = new THREE.Group();
  fruitGroup.add(mainFruit);
  addMesh(mainFruit, cylGeo(8), trunkMat, { p: [0, 0.12, 0], s: [0.026, 0.24, 0.026], shadow: false });
  addMesh(mainFruit, sphereGeo(22, 16), fruitMat, { p: [0, -0.16, 0], s: [0.33, 0.39, 0.305], outline: 1.045, warmOutline: true });
  // 桃子中缝与底部小尖
  addMesh(mainFruit, sphereGeo(12, 10), creaseMat, { p: [0, -0.14, 0.285], r: [0.06, 0, 0], s: [0.022, 0.25, 0.035], shadow: false });
  addMesh(mainFruit, sphereGeo(14, 10), fruitMat, { p: [0, -0.47, 0.02], s: [0.1, 0.11, 0.1], outline: 1.05, warmOutline: true });
  const shoulderHi = addMesh(mainFruit, sphereGeo(12, 8), hiMat, { p: [-0.11, 0.0, 0.225], r: [0.2, -0.25, 0.2], s: [0.08, 0.05, 0.04], shadow: false });
  const tipGlow = addMesh(mainFruit, sphereGeo(10, 8), goldMat, { p: [0, -0.57, 0.02], s: [0.055, 0.032, 0.045], shadow: false });
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3;
    addMesh(mainFruit, sphereGeo(10, 6), calyxMat, {
      p: [Math.cos(a) * 0.13, 0.24, Math.sin(a) * 0.13],
      r: [0.3 * Math.cos(a), 0, -0.3 * Math.sin(a)],
      s: [0.125, 0.038, 0.075],
      shadow: false,
    });
  }

  const extraGroup = new THREE.Group();
  plantGroup.add(extraGroup);
  const sideFruits = [];
  for (const side of [-1, 1]) {
    const sg = new THREE.Group();
    sg.position.set(side * 0.41, 0.8, 0.14);
    extraGroup.add(sg);
    addMesh(sg, sphereGeo(16, 12), fruitMat, { p: [0, 0, 0], s: [0.165, 0.185, 0.155], outline: 1.05, warmOutline: true });
    addMesh(sg, sphereGeo(8, 6), creaseMat, { p: [0, 0, 0.145], s: [0.012, 0.12, 0.02], shadow: false });
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + side * 0.3;
      addMesh(sg, sphereGeo(8, 6), calyxMat, { p: [Math.cos(a) * 0.06, 0.155, Math.sin(a) * 0.06], s: [0.06, 0.025, 0.04], shadow: false });
    }
    addMesh(sg, cylGeo(6), trunkMat, { p: [side * -0.03, 0.19, -0.02], r: [0, 0, side * 0.45], s: [0.018, 0.14, 0.018], shadow: false });
    sideFruits.push(sg);
  }
  addPlantLeaf(extraGroup, leafLight, [-0.34, 0.94, -0.08], [-0.3, 0.5, 0.98], 0.3, 0.15);
  addPlantLeaf(extraGroup, leafMat, [0.34, 0.95, -0.06], [-0.25, -0.5, -0.98], 0.3, 0.15);
  const halo = makeGlowSprite(0xffa6a6, 1.05, 0.34);
  halo.position.set(0, 0.95, 0.14);
  plantGroup.add(halo);
  glows.push({ sp: halo, baseScale: 1.05, baseOp: 0.34 });
  const extraHalo = makeGlowSprite(0xffd9a8, 0.8, 0.38);
  extraHalo.position.set(0, 0.92, 0.18);
  plantGroup.add(extraHalo);
  glows.push({ sp: extraHalo, baseScale: 0.8, baseOp: 0.38, extra: true });
  const sparkles = [];
  for (let i = 0; i < 3; i++) {
    const sp = makeGlowSprite(i === 0 ? 0xfff0c8 : 0xffc2c8, 0.26, 0.85);
    plantGroup.add(sp);
    glows.push({ sp, baseScale: 0.26, baseOp: 0.85, extra: true });
    sparkles.push({ sp, phase: i * 1.9 });
  }

  return {
    group,
    plantGroup,
    mats,
    glows,
    update(t, s) {
      const { form, stage, bloomOpen, extraOpen, plantScale } = s;
      const withered = form === 'withered';
      const stressed = form === 'stressed';
      const sway = withered ? 0.12 : stressed ? 0.5 : 1;
      plantGroup.rotation.z = Math.sin(t * 1.35 + 1.5) * 0.03 * sway + (withered ? 0.07 : stressed ? 0.04 : 0);
      plantGroup.rotation.x = Math.sin(t * 1.25 + 1.1) * 0.018 * sway;
      baseGroup.visible = true;
      matureGroup.visible = stage >= 1;
      canopy.rotation.z = (withered ? 0.2 : stressed ? 0.12 : 0) + Math.sin(t * 1.4 + 1.5) * 0.025 * sway;
      const leafLimit = withered ? 2 : stressed ? 3 : 5;
      leaves.forEach((m, i) => (m.visible = i < leafLimit));
      const fScale = form === 'radiant' ? 1.08 : form === 'healthy' ? 1 : stressed ? 0.7 : 0.3;
      fruitGroup.visible = stage >= 1;
      fruitGroup.position.y = 0.94 - (stressed ? 0.07 : withered ? 0.22 : 0) - (stage === 1 ? 0.12 : 0);
      fruitGroup.rotation.z = withered ? 0.95 : stressed ? 0.42 : Math.sin(t * 1.9 + 1.7) * 0.05 * sway;
      fruitGroup.rotation.x = Math.sin(t * 1.5 + 0.7) * 0.025 * sway;
      mainFruit.scale.setScalar(bloomOpen * fScale * (stage === 1 ? 0.58 : 1));
      shoulderHi.visible = !withered && !stressed;
      tipGlow.visible = !withered;
      extraGroup.visible = form === 'radiant' && extraOpen > 0.01 && stage >= 2;
      if (extraGroup.visible) {
        extraGroup.scale.setScalar(extraOpen);
        extraGroup.rotation.z = Math.sin(t * 1.5 + 1.2) * 0.03;
        sideFruits.forEach((sg, i) => { sg.position.y = 0.8 + Math.sin(t * 2.0 + i * 1.3) * 0.02; });
      }
      glows.forEach((g, gi) => {
        const isExtra = !!g.extra;
        const baseVis = form === 'radiant' ? 1 : form === 'healthy' ? 0.46 : form === 'stressed' ? 0.22 : 0;
        const op = isExtra ? (extraGroup.visible ? extraOpen : 0) : baseVis * Math.min(1, s.growth * 3 + 0.1);
        const pulse = 0.86 + 0.14 * Math.sin(t * 2.0 + gi * 0.8);
        g.sp.material.opacity = g.baseOp * op * pulse;
        g.sp.scale.setScalar(g.baseScale * (isExtra ? Math.max(0.2, extraOpen) : 0.55 + 0.45 * plantScale) * pulse);
        g.sp.visible = op > 0.01;
      });
      sparkles.forEach(({ sp, phase }, i) => {
        const a = t * 0.85 + phase;
        sp.position.set(Math.cos(a) * (0.38 + i * 0.07), 0.96 + Math.sin(a * 1.6 + i) * 0.24, 0.2 + Math.sin(a) * 0.14);
        sp.material.opacity = extraGroup.visible ? extraOpen * (0.45 + 0.4 * Math.sin(a * 2.3 + i)) : 0;
      });
      this.barTopY = 0.47 + (stage === 0 ? 0.42 : 0.92 + 0.55 * bloomOpen) * plantScale * (withered ? 0.86 : 1);
    },
  };
}

const PLANT_BUILDERS = {
  orchid: createOrchidModel,
  fruit: createFruitModel,
  vine: createVineModel,
  sun: createSunModel,
  peach: createPeachModel,
};

function makePlantVisual(model) {
  model.barTopY = 2.2;
  model.setVisual = function setVisual(t, state = {}) {
    const growth = _clamp01(state.growth ?? 1);
    const form = state.form || (state.wither ? 'withered' : 'radiant');
    const stage = state.stage ?? (growth >= 0.95 ? 3 : growth >= 0.55 ? 2 : growth >= 0.2 ? 1 : 0);
    const hit = state.hitFlash || 0;
    const bloomOpen = 0.2 + 0.8 * _smoothstep(0.55, 1.0, growth);
    const extraOpen = form === 'radiant' ? _clamp01((growth - 0.62) / 0.23) : 0;
    const formScale = form === 'stressed' ? 0.8 : form === 'withered' ? 0.56 : 1;
    const plantScale = (0.6 + 0.4 * (2 * growth - growth * growth)) * formScale;
    const s = { growth, form, stage, hitFlash: hit, bloomOpen, extraOpen, formScale, plantScale };
    this.plantGroup.scale.setScalar(plantScale);
    this.update(t, s);
    for (const entry of this.mats) applyPlantMaterial(entry, form, hit, bloomOpen);
  };
  return model;
}

export function createPlant(type) {
  const builder = PLANT_BUILDERS[type] || createOrchidModel;
  const model = makePlantVisual(builder());
  model.setVisual(0, { growth: 0, stage: 0, form: 'radiant' });
  return model;
}

/* ============================================================
 *  入侵虫群
 * ============================================================ */

function makeBugBase() {
  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);
  const mats = [];
  const reg = (m) => {
    mats.push(m);
    return m;
  };
  return { group, rig, mats, reg };
}

function disposeBug(model) {
  for (const m of model.mats) {
    if (m && typeof m.dispose === 'function') m.dispose();
  }
  if (model.extraDisposables) {
    for (const x of model.extraDisposables) if (x && x.dispose) x.dispose();
  }
}

function createAphid() {
  const { group, rig, mats, reg } = makeBugBase();
  const bodyMat = reg(toonMat(0xa9e24a));
  const stripeMat = reg(toonMat(0x6fb934));
  const headMat = reg(toonMat(0x4f9f3b));
  const darkMat = reg(toonMat(0x2f4a28));
  const tipMat = reg(toonMat(0xd8ff8a, { emissive: 0x7fcf3a, emissiveIntensity: 0.55 }));
  const whiteMat = toonMat(0xfffdf2);
  const pupilMat = toonMat(0x221a18);

  addMesh(rig, sphereGeo(20, 14), bodyMat, { p: [0, 0.36, -0.02], s: [0.28, 0.25, 0.33], outline: 1.06 });
  addMesh(rig, sphereGeo(16, 10), stripeMat, { p: [0, 0.52, -0.06], s: [0.19, 0.1, 0.24], shadow: false });
  addMesh(rig, sphereGeo(10, 8), stripeMat, { p: [0, 0.6, -0.03], s: [0.09, 0.045, 0.12], shadow: false });
  addMesh(rig, sphereGeo(12, 8), stripeMat, { p: [0.14, 0.46, 0.14], s: [0.08, 0.06, 0.1], shadow: false });
  // 头
  addMesh(rig, sphereGeo(18, 14), headMat, { p: [0, 0.33, 0.29], s: [0.2, 0.19, 0.19], outline: 1.065 });
  // 眼睛
  for (const side of [-1, 1]) {
    addMesh(rig, sphereGeo(12, 8), whiteMat, { p: [side * 0.115, 0.4, 0.43], s: [0.068, 0.078, 0.045], shadow: false });
    addMesh(rig, sphereGeo(10, 6), pupilMat, { p: [side * 0.105, 0.395, 0.468], s: [0.035, 0.045, 0.022], shadow: false });
    addMesh(rig, sphereGeo(8, 6), whiteMat, { p: [side * 0.095, 0.415, 0.485], s: [0.012, 0.014, 0.01], shadow: false });
    // 触角
    const ant = addMesh(rig, cylGeo(6), darkMat, { p: [side * 0.13, 0.58, 0.39], r: [0.45, 0, side * 0.62], s: [0.018, 0.3, 0.018], shadow: false });
    addMesh(rig, sphereGeo(10, 8), tipMat, { p: [side * 0.27, 0.73, 0.52], s: [0.065, 0.065, 0.065], outline: 1.07 });
    // 小眉毛
    addMesh(rig, planeGeo(), darkMat, { p: [side * 0.115, 0.475, 0.44], r: [0, side * 0.2, side * 0.45], s: [0.11, 0.026, 1], shadow: false });
  }
  // 六条小短腿
  for (const side of [-1, 1]) {
    for (const z of [-0.2, -0.02, 0.16]) {
      addMesh(rig, cylGeo(6), darkMat, {
        p: [side * 0.27, 0.2, z],
        r: [0, 0, side * 0.85],
        s: [0.035, 0.25, 0.035],
        shadow: false,
      });
      addMesh(rig, sphereGeo(8, 6), darkMat, { p: [side * 0.36, 0.09, z], s: [0.055, 0.04, 0.075], shadow: false });
    }
  }
  const shadow = new THREE.Mesh(planeGeo(), new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, depthWrite: false, opacity: 0.75 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  shadow.scale.set(1.1, 1.2, 1);
  group.add(shadow);

  return {
    group,
    rig,
    mats,
    dispose: () => disposeBug({ mats }),
    update(t, dt, s) {
      const air = s.state === 'fall';
      const bite = s.state === 'bite';
      const spd = air ? 10 : bite ? 16 : 8;
      rig.position.y = Math.abs(Math.sin(t * spd)) * (air ? 0.05 : 0.045);
      rig.rotation.z = Math.sin(t * spd * 0.9) * (air ? 0.18 : 0.09);
      rig.rotation.x = air ? -0.28 + Math.sin(t * 9) * 0.08 : bite ? Math.sin(t * 16) * 0.18 : 0.03;
      if (s.state === 'fall') rig.rotation.y = Math.sin(t * 7 + s.seed) * 0.35;
    },
  };
}

function createBeetle() {
  const { group, rig, mats, reg } = makeBugBase();
  const shellMat = reg(toonMat(0xe24734, { emissive: 0x4a0d08, emissiveIntensity: 0.22 }));
  const shellDark = reg(toonMat(0xa52a26));
  const shellHi = reg(toonMat(0xff8b5e));
  const underMat = reg(toonMat(0x4a2138));
  const headMat = reg(toonMat(0x3a1a30));
  const legMat = reg(toonMat(0x2c1824));
  const eyeMat = reg(toonMat(0xffe066, { emissive: 0xffa31a, emissiveIntensity: 0.65 }));
  const whiteMat = toonMat(0xfffdf2);
  const pupilMat = toonMat(0x221a18);

  // 腹部与胸部
  addMesh(rig, sphereGeo(18, 12), underMat, { p: [0, 0.3, 0.04], s: [0.28, 0.2, 0.31], outline: 1.06 });
  // 两片鞘翅
  const shellL = addMesh(rig, sphereGeo(20, 14), shellMat, { p: [-0.12, 0.4, -0.04], r: [0, 0, 0.14], s: [0.21, 0.25, 0.35], outline: 1.055 });
  const shellR = addMesh(rig, sphereGeo(20, 14), shellMat, { p: [0.12, 0.4, -0.04], r: [0, 0, -0.14], s: [0.21, 0.25, 0.35], outline: 1.055 });
  // 中缝
  addMesh(rig, sphereGeo(10, 8), shellDark, { p: [0, 0.62, -0.04], s: [0.022, 0.035, 0.32], shadow: false });
  // 高光与斑点
  addMesh(rig, sphereGeo(12, 8), shellHi, { p: [-0.19, 0.58, 0.08], r: [0, 0, 0.5], s: [0.065, 0.035, 0.16], shadow: false });
  addMesh(rig, sphereGeo(12, 8), shellHi, { p: [0.19, 0.58, 0.08], r: [0, 0, -0.5], s: [0.065, 0.035, 0.16], shadow: false });
  for (const [x, y, z] of [[-0.17, 0.62, -0.2], [0.17, 0.62, -0.2], [-0.2, 0.54, -0.3], [0.2, 0.54, -0.3]]) {
    addMesh(rig, sphereGeo(10, 6), shellDark, { p: [x, y, z], s: [0.055, 0.025, 0.07], shadow: false });
  }
  // 头
  addMesh(rig, sphereGeo(18, 14), headMat, { p: [0, 0.33, 0.34], s: [0.19, 0.18, 0.19], outline: 1.06 });
  // 小角
  addMesh(rig, coneGeo(12), underMat, { p: [0, 0.52, 0.42], r: [0.9, 0, 0], s: [0.06, 0.22, 0.06], outline: 1.06 });
  for (const side of [-1, 1]) {
    addMesh(rig, sphereGeo(12, 8), eyeMat, { p: [side * 0.11, 0.37, 0.46], s: [0.06, 0.07, 0.04], shadow: false });
    addMesh(rig, sphereGeo(10, 6), pupilMat, { p: [side * 0.1, 0.37, 0.49], s: [0.03, 0.04, 0.02], shadow: false });
    // 触角
    addMesh(rig, cylGeo(6), legMat, { p: [side * 0.13, 0.52, 0.4], r: [0.5, 0, side * 0.7], s: [0.022, 0.26, 0.022], shadow: false });
    addMesh(rig, sphereGeo(8, 6), legMat, { p: [side * 0.27, 0.65, 0.52], s: [0.055, 0.055, 0.055], shadow: false });
  }
  // 六条粗腿
  for (const side of [-1, 1]) {
    for (const z of [-0.22, 0.0, 0.2]) {
      addMesh(rig, cylGeo(6), legMat, {
        p: [side * 0.32, 0.2, z],
        r: [0, 0, side * 0.95],
        s: [0.048, 0.3, 0.048],
        shadow: false,
      });
      addMesh(rig, sphereGeo(8, 6), legMat, { p: [side * 0.44, 0.08, z], s: [0.065, 0.045, 0.085], shadow: false });
    }
  }
  const shadow = new THREE.Mesh(planeGeo(), new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  shadow.scale.set(1.25, 1.32, 1);
  group.add(shadow);

  return {
    group,
    rig,
    mats,
    dispose: () => disposeBug({ mats }),
    update(t, dt, s) {
      const air = s.state === 'fall';
      const bite = s.state === 'bite';
      const spd = air ? 9 : bite ? 13 : 6.5;
      rig.position.y = Math.abs(Math.sin(t * spd)) * 0.035;
      rig.rotation.z = Math.sin(t * spd * 0.85) * (air ? 0.16 : 0.075);
      rig.rotation.x = air ? -0.24 + Math.sin(t * 8) * 0.06 : bite ? Math.sin(t * 13) * 0.16 : 0.02;
      if (air) {
        const open = 0.2 + Math.sin(t * 24) * 0.14;
        shellL.rotation.z = 0.14 + open;
        shellR.rotation.z = -0.14 - open;
      } else {
        shellL.rotation.z += (0.14 - shellL.rotation.z) * Math.min(1, dt * 8);
        shellR.rotation.z += (-0.14 - shellR.rotation.z) * Math.min(1, dt * 8);
      }
    },
  };
}

function createLocust() {
  const { group, rig, mats, reg } = makeBugBase();
  const bodyMat = reg(toonMat(0xa8cb3e));
  const bodyDark = reg(toonMat(0x6f8f2a));
  const stripeMat = reg(toonMat(0x4c6622));
  const headMat = reg(toonMat(0x86af36));
  const legMat = reg(toonMat(0x63842a));
  const wingMat = reg(toonMat(0xeaf08a, { emissive: 0x6f7a1a, emissiveIntensity: 0.25, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false }));
  const eyeMat = reg(toonMat(0xfff3a6));
  const pupilMat = toonMat(0x201812);

  addMesh(rig, sphereGeo(18, 12), bodyMat, { p: [0, 0.33, -0.08], s: [0.21, 0.17, 0.32], outline: 1.06 });
  addMesh(rig, sphereGeo(14, 10), bodyDark, { p: [0, 0.32, -0.3], s: [0.16, 0.14, 0.22], outline: 1.06 });
  addMesh(rig, sphereGeo(12, 8), stripeMat, { p: [0, 0.43, -0.16], s: [0.11, 0.05, 0.1], shadow: false });
  addMesh(rig, sphereGeo(12, 8), stripeMat, { p: [0, 0.43, -0.3], s: [0.1, 0.045, 0.09], shadow: false });
  // 胸
  addMesh(rig, sphereGeo(16, 12), headMat, { p: [0, 0.36, 0.15], s: [0.21, 0.19, 0.22], outline: 1.06 });
  // 头
  addMesh(rig, sphereGeo(16, 12), headMat, { p: [0, 0.4, 0.4], s: [0.18, 0.18, 0.18], outline: 1.065 });
  for (const side of [-1, 1]) {
    addMesh(rig, sphereGeo(14, 10), eyeMat, { p: [side * 0.13, 0.45, 0.48], s: [0.07, 0.085, 0.06], outline: 1.07 });
    addMesh(rig, sphereGeo(10, 6), pupilMat, { p: [side * 0.14, 0.45, 0.53], s: [0.032, 0.045, 0.02], shadow: false });
    // 触角
    addMesh(rig, cylGeo(6), legMat, { p: [side * 0.1, 0.63, 0.47], r: [0.55, 0, side * 0.5], s: [0.017, 0.32, 0.017], shadow: false });
    // 折叠的大后腿（两段）
    addMesh(rig, cylGeo(8), legMat, { p: [side * 0.27, 0.4, -0.13], r: [-0.55, 0, side * 0.65], s: [0.055, 0.4, 0.055], outline: 1.06 });
    addMesh(rig, cylGeo(8), bodyDark, { p: [side * 0.32, 0.18, 0.02], r: [0.75, 0, side * -0.25], s: [0.04, 0.36, 0.04] });
    addMesh(rig, sphereGeo(8, 6), legMat, { p: [side * 0.27, 0.06, 0.18], s: [0.055, 0.04, 0.1], shadow: false });
    // 前中腿
    for (const z of [0.12, 0.26]) {
      addMesh(rig, cylGeo(6), legMat, { p: [side * 0.24, 0.19, z], r: [0, 0, side * 0.9], s: [0.032, 0.24, 0.032], shadow: false });
    }
  }
  // 翅膀
  const wingL = addMesh(rig, sphereGeo(14, 8), wingMat, { p: [-0.29, 0.5, -0.12], r: [0.02, 0.22, 0.08], s: [0.23, 0.026, 0.46], shadow: false });
  const wingR = addMesh(rig, sphereGeo(14, 8), wingMat, { p: [0.29, 0.5, -0.12], r: [0.02, -0.22, -0.08], s: [0.23, 0.026, 0.46], shadow: false });
  const shadow = new THREE.Mesh(planeGeo(), new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, depthWrite: false, opacity: 0.7 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  shadow.scale.set(1.05, 1.3, 1);
  group.add(shadow);

  return {
    group,
    rig,
    mats,
    dispose: () => disposeBug({ mats }),
    update(t, dt, s) {
      const air = s.state === 'fall';
      const bite = s.state === 'bite';
      const spd = air ? 26 : bite ? 20 : 14;
      rig.position.y = air ? Math.sin(t * 5) * 0.03 : Math.abs(Math.sin(t * spd * 0.5)) * 0.035;
      rig.rotation.z = Math.sin(t * 8) * 0.05;
      rig.rotation.x = air ? -0.34 + Math.sin(t * 12) * 0.06 : bite ? Math.sin(t * 20) * 0.2 : 0.04;
      const flap = air ? 0.55 + Math.sin(t * 38) * 0.6 : 0.12 + Math.sin(t * 13) * 0.14;
      wingL.rotation.z = flap;
      wingR.rotation.z = -flap;
      wingL.rotation.y = 0.22 - flap * 0.35;
      wingR.rotation.y = -0.22 + flap * 0.35;
      if (s.state === 'seek' && s.speed > 1.5) rig.position.y += 0.02;
    },
  };
}

function createMoth() {
  const { group, rig, mats, reg } = makeBugBase();
  const bodyMat = reg(toonMat(0xfff1c4, { emissive: 0x6b4a10, emissiveIntensity: 0.25 }));
  const bodyGold = reg(toonMat(0xffc83a, { emissive: 0xa35d00, emissiveIntensity: 0.5 }));
  const wingMat = reg(toonMat(0xffca3a, { emissive: 0xc9840d, emissiveIntensity: 0.65, side: THREE.DoubleSide, transparent: true, opacity: 0.96 }));
  const wingLight = reg(toonMat(0xfff1a8, { emissive: 0xffcf55, emissiveIntensity: 0.65, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }));
  const spotMat = reg(toonMat(0xfff8d8, { emissive: 0xffe58a, emissiveIntensity: 0.7 }));
  const darkMat = reg(toonMat(0x4a2a1a));
  const eyeMat = toonMat(0x2a1a16);
  const whiteMat = toonMat(0xfffdf2);

  // 身体
  addMesh(rig, sphereGeo(16, 12), bodyMat, { p: [0, 0.4, 0.02], s: [0.17, 0.17, 0.3], outline: 1.06 });
  addMesh(rig, sphereGeo(14, 10), bodyGold, { p: [0, 0.38, -0.28], s: [0.13, 0.13, 0.22], outline: 1.06 });
  // 头
  addMesh(rig, sphereGeo(14, 12), bodyMat, { p: [0, 0.43, 0.33], s: [0.16, 0.16, 0.16], outline: 1.065 });
  for (const side of [-1, 1]) {
    addMesh(rig, sphereGeo(12, 8), eyeMat, { p: [side * 0.095, 0.46, 0.44], s: [0.06, 0.07, 0.045], shadow: false });
    addMesh(rig, sphereGeo(8, 6), whiteMat, { p: [side * 0.08, 0.48, 0.47], s: [0.02, 0.022, 0.015], shadow: false });
    // 羽状触角
    addMesh(rig, coneGeo(8), darkMat, { p: [side * 0.14, 0.63, 0.42], r: [0.55, 0, side * 0.75], s: [0.035, 0.3, 0.035], shadow: false });
  }
  // 四片翅膀
  const wingUL = addMesh(rig, sphereGeo(18, 10), wingMat, { p: [-0.34, 0.45, 0.08], r: [0.06, 0.24, 0.12], s: [0.36, 0.028, 0.43], shadow: false });
  const wingUR = addMesh(rig, sphereGeo(18, 10), wingMat, { p: [0.34, 0.45, 0.08], r: [0.06, -0.24, -0.12], s: [0.36, 0.028, 0.43], shadow: false });
  const wingLL = addMesh(rig, sphereGeo(16, 8), wingLight, { p: [-0.26, 0.4, -0.2], r: [0.08, 0.5, 0.08], s: [0.26, 0.024, 0.3], shadow: false });
  const wingLR = addMesh(rig, sphereGeo(16, 8), wingLight, { p: [0.26, 0.4, -0.2], r: [0.08, -0.5, -0.08], s: [0.26, 0.024, 0.3], shadow: false });
  // 翅膀斑点
  for (const side of [-1, 1]) {
    addMesh(rig, sphereGeo(12, 6), spotMat, { p: [side * 0.43, 0.49, 0.13], r: [0.05, 0, 0], s: [0.09, 0.02, 0.11], shadow: false });
    addMesh(rig, sphereGeo(10, 6), spotMat, { p: [side * 0.33, 0.46, -0.22], r: [0.05, 0, 0], s: [0.06, 0.018, 0.075], shadow: false });
  }
  const glow = makeGlowSprite(0xffd35a, 1.5, 0.55);
  glow.position.set(0, 0.45, 0);
  group.add(glow);
  const shadow = new THREE.Mesh(planeGeo(), new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, depthWrite: false, opacity: 0.55 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  shadow.scale.set(1.25, 1.2, 1);
  group.add(shadow);

  return {
    group,
    rig,
    mats,
    dispose: () => disposeBug({ mats }),
    update(t, dt, s) {
      const air = s.state === 'fall';
      const bite = s.state === 'bite';
      const flap = air ? 0.5 + Math.sin(t * 30) * 0.65 : bite ? 0.12 + Math.sin(t * 15) * 0.25 : 0.25 + Math.sin(t * 22) * 0.45;
      wingUL.rotation.z = 0.12 + flap;
      wingUR.rotation.z = -0.12 - flap;
      wingLL.rotation.z = 0.08 + flap * 0.7;
      wingLR.rotation.z = -0.08 - flap * 0.7;
      rig.position.y = air ? Math.sin(t * 6) * 0.04 : 0.04 + Math.sin(t * 4.2) * 0.06;
      rig.rotation.z = Math.sin(t * 5) * 0.07;
      rig.rotation.x = air ? -0.22 : bite ? Math.sin(t * 15) * 0.12 : 0.02;
      glow.material.opacity = 0.4 + 0.18 * Math.sin(t * 5);
      glow.scale.setScalar(1.4 + 0.2 * Math.sin(t * 5));
    },
  };
}

function createKing() {
  const { group, rig, mats, reg } = makeBugBase();
  const shellMat = reg(toonMat(0x4d2a6b, { emissive: 0x241040, emissiveIntensity: 0.3 }));
  const shellMid = reg(toonMat(0x6c3d9b, { emissive: 0x33145c, emissiveIntensity: 0.3 }));
  const shellHi = reg(toonMat(0x9b6ee0, { emissive: 0x5a2caa, emissiveIntensity: 0.35 }));
  const hornMat = reg(toonMat(0xc19cff, { emissive: 0x6d3cff, emissiveIntensity: 0.42 }));
  const hornDark = reg(toonMat(0x7f52c9, { emissive: 0x3a1b88, emissiveIntensity: 0.3 }));
  const legMat = reg(toonMat(0x2f1945));
  const eyeMat = reg(toonMat(0xff5d78, { emissive: 0xff234c, emissiveIntensity: 1.0 }));
  const pupilMat = toonMat(0x290d1e);
  const whiteMat = toonMat(0xfffdf2);
  const goldMat = reg(toonMat(0xffcb47, { emissive: 0xb46b00, emissiveIntensity: 0.45 }));
  const wingMat = reg(toonMat(0xa45cff, { emissive: 0x5b23b8, emissiveIntensity: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.62, depthWrite: false }));

  // 巨腹
  addMesh(rig, sphereGeo(22, 16), shellMat, { p: [0, 0.52, -0.22], s: [0.4, 0.36, 0.45], outline: 1.05 });
  // 层叠肩甲
  addMesh(rig, sphereGeo(20, 14), shellMid, { p: [-0.25, 0.57, 0.06], r: [0.1, 0.15, 0.25], s: [0.29, 0.26, 0.3], outline: 1.055 });
  addMesh(rig, sphereGeo(20, 14), shellMid, { p: [0.25, 0.57, 0.06], r: [0.1, -0.15, -0.25], s: [0.29, 0.26, 0.3], outline: 1.055 });
  // 背甲高光板
  addMesh(rig, sphereGeo(18, 12), shellHi, { p: [0, 0.78, -0.08], r: [0.12, 0, 0], s: [0.23, 0.14, 0.27], outline: 1.06 });
  addMesh(rig, sphereGeo(16, 10), shellHi, { p: [0, 0.72, -0.36], r: [-0.2, 0, 0], s: [0.2, 0.12, 0.2], outline: 1.06 });
  addMesh(rig, sphereGeo(16, 14), shellMat, { p: [0, 0.45, 0.12], s: [0.34, 0.27, 0.3], outline: 1.06 });
  // 背刺
  for (const [x, z, s] of [[-0.16, -0.36, 0.12], [0.16, -0.36, 0.12], [0, -0.52, 0.15]]) {
    addMesh(rig, coneGeo(10), hornMat, { p: [x, 0.86, z], r: [-0.5, 0, x * -1.2], s: [0.075, s * 2.2, 0.075], outline: 1.07 });
  }
  // 头
  addMesh(rig, sphereGeo(22, 16), shellMat, { p: [0, 0.52, 0.42], s: [0.32, 0.3, 0.3], outline: 1.055 });
  // 脸部甲片
  addMesh(rig, sphereGeo(16, 12), shellMid, { p: [0, 0.4, 0.57], s: [0.24, 0.16, 0.16], outline: 1.06 });
  for (const side of [-1, 1]) {
    // 发光的眼睛
    addMesh(rig, sphereGeo(14, 10), eyeMat, { p: [side * 0.17, 0.61, 0.62], r: [0, side * 0.35, 0], s: [0.085, 0.1, 0.06], outline: 1.07 });
    addMesh(rig, sphereGeo(10, 6), pupilMat, { p: [side * 0.18, 0.61, 0.675], s: [0.024, 0.066, 0.02], shadow: false });
    addMesh(rig, sphereGeo(8, 6), whiteMat, { p: [side * 0.15, 0.645, 0.685], s: [0.02, 0.024, 0.014], shadow: false });
    // 眉甲
    addMesh(rig, sphereGeo(12, 8), hornDark, { p: [side * 0.17, 0.74, 0.6], r: [0.1, 0, side * 0.38], s: [0.16, 0.055, 0.09], outline: 1.07 });
    // 侧角
    addMesh(rig, coneGeo(10), hornDark, { p: [side * 0.29, 0.65, 0.52], r: [0.55, 0, side * -0.85], s: [0.07, 0.36, 0.07], outline: 1.07 });
    // 颚
    addMesh(rig, sphereGeo(10, 8), legMat, { p: [side * 0.17, 0.35, 0.7], r: [0, 0, side * 0.4], s: [0.075, 0.045, 0.12], outline: 1.07 });
  }
  // 大独角：两段弯曲，挂在同一额前轴心上整体摆动，避免断角
  const hornGroup = new THREE.Group();
  hornGroup.position.set(0, 0.62, 0.46);
  rig.add(hornGroup);
  const hornBase = addMesh(hornGroup, coneGeo(16), hornMat, { p: [0, 0.26, 0.22], r: [0.82, 0, 0], s: [0.135, 0.72, 0.135], outline: 1.05 });
  const hornTip = addMesh(hornGroup, coneGeo(14), hornMat, { p: [0, 0.54, 0.56], r: [0.32, 0, 0], s: [0.085, 0.42, 0.085], outline: 1.05 });
  addMesh(rig, sphereGeo(14, 10), goldMat, { p: [0, 0.78, 0.57], s: [0.16, 0.13, 0.14], outline: 1.06, warmOutline: true });
  // 翅膀
  const wingL = addMesh(rig, sphereGeo(18, 10), wingMat, { p: [-0.56, 0.74, -0.1], r: [0.02, 0.32, 0.18], s: [0.48, 0.035, 0.55], shadow: false });
  const wingR = addMesh(rig, sphereGeo(18, 10), wingMat, { p: [0.56, 0.74, -0.1], r: [0.02, -0.32, -0.18], s: [0.48, 0.035, 0.55], shadow: false });
  // 六条粗壮甲腿
  for (const side of [-1, 1]) {
    for (const z of [-0.32, -0.04, 0.24]) {
      addMesh(rig, cylGeo(8), legMat, {
        p: [side * 0.42, 0.27, z],
        r: [0, 0, side * 0.95],
        s: [0.075, 0.46, 0.075],
        outline: 1.07,
      });
      addMesh(rig, sphereGeo(10, 6), legMat, { p: [side * 0.62, 0.08, z + 0.04], s: [0.11, 0.06, 0.14], shadow: false });
    }
  }
  const glowRed = makeGlowSprite(0xff3c64, 1.5, 0.5);
  glowRed.position.set(0, 0.55, 0.35);
  group.add(glowRed);
  const glowPurple = makeGlowSprite(0x9a5cff, 2.2, 0.32);
  glowPurple.position.set(0, 0.8, -0.1);
  group.add(glowPurple);
  const shadow = new THREE.Mesh(planeGeo(), new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, depthWrite: false, opacity: 0.85 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  shadow.scale.set(1.85, 1.95, 1);
  group.add(shadow);

  return {
    group,
    rig,
    mats,
    dispose: () => disposeBug({ mats }),
    update(t, dt, s) {
      const air = s.state === 'fall';
      const bite = s.state === 'bite';
      const spd = air ? 8 : bite ? 10 : 5.5;
      rig.position.y = Math.abs(Math.sin(t * spd)) * 0.045;
      rig.rotation.z = Math.sin(t * spd * 0.8) * 0.06;
      rig.rotation.x = air ? -0.2 + Math.sin(t * 6) * 0.05 : bite ? Math.sin(t * 12) * 0.2 : 0.03;
      const flap = air ? 0.4 + Math.sin(t * 22) * 0.42 : 0.2 + Math.sin(t * 8) * 0.16;
      wingL.rotation.z = 0.18 + flap;
      wingR.rotation.z = -0.18 - flap;
      hornGroup.rotation.x = -Math.sin(t * (bite ? 12 : 3)) * (bite ? 0.15 : 0.04);
      glowRed.material.opacity = 0.4 + 0.2 * Math.sin(t * 6);
      glowPurple.material.opacity = 0.26 + 0.1 * Math.sin(t * 3.2);
    },
  };
}

const BUG_BUILDERS = {
  aphid: createAphid,
  beetle: createBeetle,
  locust: createLocust,
  moth: createMoth,
  king: createKing,
};

export function createBugModel(type) {
  const builder = BUG_BUILDERS[type] || createAphid;
  const model = builder();
  model.flash = function flash(amount, matsOverride) {
    if (!this.mats) return;
    for (const m of this.mats) {
      if (!m.emissive) continue;
      if (!m.userData._baseEmissive) {
        m.userData._baseEmissive = m.emissive.clone();
        m.userData._baseEI = m.emissiveIntensity;
      }
      if (amount > 0.001) {
        m.emissive.set(0xffffff);
        m.emissiveIntensity = 2.5 * amount + m.userData._baseEI;
      } else {
        m.emissive.copy(m.userData._baseEmissive);
        m.emissiveIntensity = m.userData._baseEI;
      }
    }
  };
  return model;
}

export const GEO = { circleGeo, ringGeo, planeGeo, sphereGeo };
