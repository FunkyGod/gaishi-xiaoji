// 《盖世小鸡 · 珍植保卫战》核心配置（与 docs/game-design.md 保持一致）

export const GAME_DURATION = 60;
export const MAX_BUGS = 28;
export const BEST_KEY = 'gaishi-best-score';
export const MUTE_KEY = 'gaishi-muted';

export const FIELD = {
  minX: -2.6,
  maxX: 2.6,
  minZ: -1.9,
  maxZ: 6.35,
  peckRange: 0.98,
  peckCooldown: 0.18,
  peckWindup: 0.055,
  moveSpeed: 6.5,
};

export const PLANT_DEFS = [
  {
    id: 'orchid',
    name: '星辉兰',
    en: 'STAR ORCHID',
    desc: '星光凝成的花瓣，只在黄昏盛放',
    color: '#8a7bff',
    accent: '#a8ecff',
    x: -2.1,
    z: -0.35,
  },
  {
    id: 'fruit',
    name: '虹彩果',
    en: 'PRISM FRUIT',
    desc: '虹彩流转的珍果，甜香能引来整片晚霞',
    color: '#ff6a5a',
    accent: '#ffd15c',
    x: 2.1,
    z: -0.25,
  },
  {
    id: 'vine',
    name: '月露藤',
    en: 'MOONDEW VINE',
    desc: '月华凝成露珠，一滴便是一夜好梦',
    color: '#25d6bd',
    accent: '#b4fff1',
    x: 0.05,
    z: 1.55,
  },
  {
    id: 'sun',
    name: '金阳花',
    en: 'SUNBLOOM',
    desc: '追着晚霞转头的金瓣花，花盘里盛满阳光',
    color: '#ffb52e',
    accent: '#ffe27a',
    x: -1.45,
    z: 4.55,
  },
  {
    id: 'peach',
    name: '蜜光桃',
    en: 'HONEYPEACH',
    desc: '蜜色果肉透着柔光，是农场最甜的宝贝',
    color: '#ff8f9c',
    accent: '#ffd9c2',
    x: 1.45,
    z: 4.55,
  },
];

export const PLANT_MAX_HP = 100;
export const GUARDIAN_HP_FLOOR = 55;

export const BUG_DEFS = {
  aphid: {
    name: '青蚜虫',
    label: '普通',
    hp: 1,
    score: 10,
    fury: 10,
    fall: 1.15,
    seekSpeed: 1.4,
    biteDps: 3,
    scale: 1.12,
    landingMin: 1.35,
    landingDist: 1.38,
    desc: '圆滚滚的贪吃鬼，专挑嫩叶下口',
  },
  beetle: {
    name: '赤壳甲虫',
    label: '硬壳',
    hp: 2,
    score: 20,
    fury: 12,
    fall: 1.3,
    seekSpeed: 0.92,
    biteDps: 5,
    scale: 1.28,
    landingMin: 1.35,
    landingDist: 1.48,
    desc: '披着朱砂硬壳，得啄两口才服气',
  },
  locust: {
    name: '飞蝗',
    label: '快攻',
    hp: 1,
    score: 15,
    fury: 12,
    fall: 0.95,
    seekSpeed: 1.95,
    biteDps: 3,
    scale: 1.15,
    landingMin: 1.6,
    landingDist: 1.62,
    desc: '俯冲最快，落地后像一支离弦的箭',
  },
  moth: {
    name: '金翅蛾',
    label: '奖励',
    hp: 1,
    score: 30,
    fury: 15,
    fall: 1.0,
    seekSpeed: 1.2,
    biteDps: 2.25,
    scale: 1.18,
    landingMin: 1.35,
    landingDist: 1.32,
    furyBonus: 12,
    desc: '一身金粉的稀客，吃掉它功夫值额外 +12',
  },
  king: {
    name: '独角虫王',
    label: '精英',
    hp: 5,
    score: 80,
    fury: 25,
    fall: 1.8,
    seekSpeed: 0.72,
    biteDps: 7.5,
    scale: 1.92,
    landingMin: 1.65,
    landingDist: 1.6,
    elite: true,
    desc: '紫晶甲壳的虫群统领，独角所指寸草难安',
  },
};

// 各阶段刷怪参数（已进行秒数 elapsed 的分段）
export const SPAWN_STAGES = [
  {
    from: 0,
    to: 10,
    interval: [1.65, 1.25],
    weights: { aphid: 100, beetle: 0, locust: 0, moth: 0 },
  },
  {
    from: 10,
    to: 30,
    interval: [1.2, 0.95],
    weights: { aphid: 55, beetle: 20, locust: 15, moth: 10 },
  },
  {
    from: 30,
    to: 50,
    interval: [0.95, 0.78],
    weights: { aphid: 45, beetle: 22, locust: 18, moth: 15 },
  },
  {
    from: 50,
    to: 60,
    interval: [0.68, 0.68],
    weights: { aphid: 38, beetle: 22, locust: 25, moth: 15 },
  },
];

export const ELITE_SCHEDULE = [10, 25, 40, 55];

export const COMBO_WINDOW = 2.5;
export const FURY_COST = 100;
export const FURY_DURATION = 0.7;
export const FURY_HIT_RADIUS = 0.82;

// 评级最终口径（v1.1，与 docs/design-review.md 的调参建议一致）
export const RANK_RULES = {
  S_SCORE: 1400,
  A_SCORE: 1500,
  A_ALIVE_MIN: 3,
  A_ALIVE_SCORE: 900,
  B_SCORE: 900,
  B_ALIVE_MIN: 2,
  B_ALIVE_SCORE: 500,
};

// ---------- v2.0 植物生长与形态 ----------
export const GROWTH_DURATION = 40;
export const GROWTH_STAGE_TIMES = [8, 22, 38];
export const GROWTH_STAGE_NAMES = ['幼苗', '抽芽', '含苞', '成熟'];
export const PLANT_FORM_NAMES = {
  radiant: '盛放',
  healthy: '茁壮',
  stressed: '受创',
  withered: '枯萎',
};
export const PLANT_FINAL_FORM_NAMES = {
  radiant: '华彩盛放',
  healthy: '茁壮成长',
  stressed: '带伤坚持',
  withered: '枯萎了',
};
export const LANDING = {
  minX: -2.8,
  maxX: 2.8,
  minZ: -1.75,
  maxZ: 5.9,
  plantExclude: 1.0,
  chickenExclude: 1.15,
  kingChickenExclude: 1.5,
  bugSpacing: 1.05,
  samples: 40,
  kingRing: [1.8, 2.6],
};

export const RANKS = {
  S: {
    label: 'S',
    title: '鸡神降临！',
    sub: '五株珍植全活，高分封神！',
    color: '#ffd35c',
  },
  A: {
    label: 'A',
    title: '守护达人！',
    sub: '珍植安然无恙，虫群连夜搬家。',
    color: '#8ee36b',
  },
  B: {
    label: 'B',
    title: '守得不错！',
    sub: '大半农场保住了，再快一点就是鸡神。',
    color: '#72c8ff',
  },
  C: {
    label: 'C',
    title: '下次再来！',
    sub: '虫子今天有点嚣张，下局让它们尝尝旋风。',
    color: '#ffb28a',
  },
};

export const LAST_SECONDS = 10;
export const TICK_THRESHOLDS = [10, 5, 3, 2, 1];
