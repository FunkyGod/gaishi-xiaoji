import {
  BEST_KEY,
  BUG_DEFS,
  COMBO_WINDOW,
  ELITE_SCHEDULE,
  FIELD,
  FURY_COST,
  FURY_DURATION,
  GAME_DURATION,
  GROWTH_DURATION,
  GROWTH_STAGE_NAMES,
  GROWTH_STAGE_TIMES,
  GUARDIAN_HP_FLOOR,
  LAST_SECONDS,
  LANDING,
  MAX_BUGS,
  PLANT_DEFS,
  PLANT_FINAL_FORM_NAMES,
  PLANT_FORM_NAMES,
  PLANT_MAX_HP,
  RANK_RULES,
  SPAWN_STAGES,
  TICK_THRESHOLDS,
} from './config.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

function formForHp(hp, alive) {
  if (!alive || hp <= 0) return 'withered';
  if (hp > 80) return 'radiant';
  if (hp > 50) return 'healthy';
  return 'stressed';
}

function stageForElapsed(elapsed) {
  if (elapsed >= GROWTH_STAGE_TIMES[2]) return 3;
  if (elapsed >= GROWTH_STAGE_TIMES[1]) return 2;
  if (elapsed >= GROWTH_STAGE_TIMES[0]) return 1;
  return 0;
}

function loadBest() {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const n = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(BEST_KEY, String(value));
  } catch {
    /* storage unavailable */
  }
}

function stageFor(elapsed) {
  for (const s of SPAWN_STAGES) {
    if (elapsed >= s.from && elapsed < s.to) return s;
  }
  return SPAWN_STAGES[SPAWN_STAGES.length - 1];
}

export class GameSimulation {
  constructor() {
    this.best = loadBest();
    this.events = [];
    this.animClock = 0;
    this.nextBugId = 1;
    this.pendingShield = 0;
    this.reset('menu');
  }

  // 可选奖励：为下一局准备一次护盾（可由平台奖励入口调用）。默认 0，不影响主玩法。
  grantShieldForNextRun(count = 1) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    this.pendingShield = Math.min(2, this.pendingShield + n);
    return this.pendingShield;
  }

  reset(mode = 'menu') {
    this.mode = mode;
    this.shieldCharges = 0;
    this.timeLeft = GAME_DURATION;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.kills = 0;
    this.fury = 0;
    this.furyActive = 0;
    this.bugs = [];
    this.nextBugId = 1;
    this.plants = PLANT_DEFS.map((d, index) => ({
      ...d,
      index,
      hp: PLANT_MAX_HP,
      alive: true,
      hitFlash: 0,
      lastHitAt: -99,
      witherT: 0,
      growth: 0,
      stage: 0,
      stageName: GROWTH_STAGE_NAMES[0],
      form: 'radiant',
      formName: PLANT_FORM_NAMES.radiant,
      finalFormName: PLANT_FINAL_FORM_NAMES.radiant,
      guardian: false,
    }));
    this.chicken = {
      x: 0,
      z: 6.0,
      tx: 0,
      tz: 6.0,
      facing: 0,
      moving: false,
      speed: 0,
      peckCooldown: 0,
      peckTimer: 0,
      peckDuration: 0.2,
      idleTime: 0,
    };
    this.pendingPeck = null;
    this.keyAxis = { x: 0, z: 0 };
    this.spawnTimer = 0.6;
    this.lastMothSpawn = -99;
    this.lastSpawnTarget = -1;
    this.eliteStates = ELITE_SCHEDULE.map((at) => ({ at, warned: false, spawned: false }));
    this.ticksFired = new Set();
    this.lastTenAnnounced = false;
    this.growthStage = 0;
    this.lastResult = null;
    this.events = [];
    this.animClock = 0;
    this.clock = 0;
  }

  emit(evt) {
    this.events.push(evt);
  }

  takeEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  start() {
    this.reset('playing');
    if (this.pendingShield > 0) {
      this.shieldCharges = this.pendingShield;
      this.pendingShield = 0;
    }
    this.emit({ type: 'start', shieldCharges: this.shieldCharges });
  }

  restart() {
    this.reset('playing');
    this.emit({ type: 'start', shieldCharges: this.shieldCharges });
  }

  pause() {
    if (this.mode !== 'playing') return false;
    this.mode = 'paused';
    this.emit({ type: 'pause' });
    return true;
  }

  resume() {
    if (this.mode !== 'paused') return false;
    this.mode = 'playing';
    this.emit({ type: 'resume' });
    return true;
  }

  goHome() {
    this.reset('menu');
    this.emit({ type: 'home' });
  }

  setTarget(x, z) {
    if (this.mode !== 'playing') return;
    this.chicken.tx = clamp(x, FIELD.minX, FIELD.maxX);
    this.chicken.tz = clamp(z, FIELD.minZ, FIELD.maxZ);
  }

  setKeyAxis(x, z) {
    this.keyAxis.x = x;
    this.keyAxis.z = z;
  }

  setTime(seconds) {
    this.timeLeft = clamp(Number(seconds) || 0, 0, GAME_DURATION);
  }

  setFury(value) {
    if (this.mode !== 'playing') return;
    const before = this.fury;
    this.fury = clamp(Number(value) || 0, 0, FURY_COST);
    if (before < FURY_COST && this.fury >= FURY_COST) this.emit({ type: 'furyReady' });
  }

  getMultiplier(combo = this.combo) {
    return Math.min(3, 1 + Math.floor(combo / 5) * 0.5);
  }

  alivePlants() {
    return this.plants.filter((p) => p.alive);
  }

  openPlantIndices() {
    return this.plants.filter((p) => p.alive).map((p) => p.index);
  }

  chooseTargetPlant() {
    const alive = this.alivePlants();
    if (!alive.length) return null;
    const counts = new Map(alive.map((p) => [p.index, 0]));
    for (const b of this.bugs) {
      if (b.targetPlant >= 0 && counts.has(b.targetPlant)) {
        counts.set(b.targetPlant, counts.get(b.targetPlant) + 1);
      }
    }
    let min = Infinity;
    for (const c of counts.values()) min = Math.min(min, c);
    let pool = alive.filter((p) => counts.get(p.index) === min);
    // 避免连续两只虫锁定同一株，让虫群更均匀地攻击不同植物
    if (pool.length > 1 && this.lastSpawnTarget >= 0) {
      const diff = pool.filter((p) => p.index !== this.lastSpawnTarget);
      if (diff.length) pool = diff;
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // v3.0：从整片开放空地（包含屏幕下半部）选择落点，落地后再爬向目标植物
  pickLanding(plant, def) {
    const c = this.chicken;
    const cEx = def.elite ? LANDING.kingChickenExclude : LANDING.chickenExclude;
    const falling = this.bugs.filter((b) => b.state === 'fall');
    const spacing = def.elite ? 1.35 : LANDING.bugSpacing;
    const isOk = (x, z, checkSpacing = true) => {
      if (x < LANDING.minX || x > LANDING.maxX || z < LANDING.minZ || z > LANDING.maxZ) return false;
      for (const p of this.plants) {
        const minD = p.index === plant.index ? def.landingMin : LANDING.plantExclude;
        if (dist2d(x, z, p.x, p.z) < minD) return false;
      }
      if (dist2d(x, z, c.x, c.z) < cEx) return false;
      if (checkSpacing) {
        for (const b of falling) {
          if (dist2d(x, z, b.landX, b.landZ) < spacing) return false;
        }
      }
      return true;
    };

    if (def.elite) {
      for (let i = 0; i < LANDING.samples; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = LANDING.kingRing[0] + Math.random() * (LANDING.kingRing[1] - LANDING.kingRing[0]);
        const x = clamp(plant.x + Math.cos(a) * d, LANDING.minX, LANDING.maxX);
        const z = clamp(plant.z + Math.sin(a) * d, LANDING.minZ, LANDING.maxZ);
        if (isOk(x, z, true)) return { x, z };
      }
    }
    for (let i = 0; i < LANDING.samples; i++) {
      const x = LANDING.minX + Math.random() * (LANDING.maxX - LANDING.minX);
      // 交替优先上、下半区；拥挤时回退到整片空地，保持距离约束。
      const preferLower = this.nextBugId % 2 === 0;
      const zMin = i < 20 && preferLower ? 3 : LANDING.minZ;
      const zMax = i < 20 && !preferLower ? 3 : LANDING.maxZ;
      const z = zMin + Math.random() * (zMax - zMin);
      if (isOk(x, z, i < 16)) return { x, z };
    }
    for (let i = 0; i < LANDING.samples; i++) {
      const x = LANDING.minX + Math.random() * (LANDING.maxX - LANDING.minX);
      const z = LANDING.minZ + Math.random() * (LANDING.maxZ - LANDING.minZ);
      if (isOk(x, z, false)) return { x, z };
    }
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.max(def.landingMin + 0.12, LANDING.kingRing[0]) + Math.random() * 0.65;
      const x = clamp(plant.x + Math.cos(a) * d, LANDING.minX, LANDING.maxX);
      const z = clamp(plant.z + Math.sin(a) * d, LANDING.minZ, LANDING.maxZ);
      if (isOk(x, z, false)) return { x, z };
    }
    const anchors = [
      { x: 2.75, z: 3.1 },
      { x: -2.75, z: 3.1 },
      { x: 0, z: 3.15 },
      { x: -2.75, z: -1.45 },
      { x: 2.75, z: -1.45 },
    ];
    const pref = [0, 1, 2, 3, 4][plant.index] ?? 0;
    const order = [anchors[pref], ...anchors.filter((_, i) => i !== pref)];
    let bestFallback = order[0];
    let bestDist = -1;
    for (const a of order) {
      for (let k = 0; k < 4; k++) {
        const x = clamp(a.x + (Math.random() - 0.5) * 0.24, LANDING.minX, LANDING.maxX);
        const z = clamp(a.z + (Math.random() - 0.5) * 0.24, LANDING.minZ, LANDING.maxZ);
        let plantOk = true;
        for (const p of this.plants) {
          const minD = p.index === plant.index ? def.landingMin : LANDING.plantExclude;
          if (dist2d(x, z, p.x, p.z) < minD) {
            plantOk = false;
            break;
          }
        }
        if (!plantOk) continue;
        const cd = dist2d(x, z, c.x, c.z);
        if (cd >= cEx) return { x, z };
        if (cd > bestDist) {
          bestDist = cd;
          bestFallback = { x, z };
        }
      }
    }
    return bestFallback;
  }

  attackPointFor(plant, fromX, fromZ, def) {
    let dx = plant.x - fromX;
    let dz = plant.z - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const attackDist = 0.78 + (def.scale - 1) * 0.36;
    return {
      x: clamp(plant.x - dx * attackDist, FIELD.minX - 0.12, FIELD.maxX + 0.12),
      z: clamp(plant.z - dz * attackDist, FIELD.minZ + 0.05, FIELD.maxZ - 0.15),
    };
  }

  spawnBug(type = 'aphid') {
    if (this.mode !== 'playing' && this.mode !== 'menu') return null;
    if (type === 'elite') type = 'king';
    const def = BUG_DEFS[type];
    if (!def) return null;
    if (this.bugs.length >= MAX_BUGS) return null;
    const plant = this.chooseTargetPlant();
    let land;
    if (plant) {
      land = this.pickLanding(plant, def);
    } else {
      land = {
        x: clamp((Math.random() - 0.5) * 5.2, LANDING.minX, LANDING.maxX),
        z: clamp(0.2 + Math.random() * 4.6, LANDING.minZ, LANDING.maxZ),
      };
    }
    // 近垂直下落：水平漂移 ≤ 0.35
    const startX = clamp(land.x + (Math.random() - 0.5) * 0.5, land.x - 0.35, land.x + 0.35);
    const startZ = clamp(land.z + (Math.random() - 0.5) * 0.28, land.z - 0.14, land.z + 0.14);
    const startY = 6.8 + Math.random() * 0.35;
    const bug = {
      id: this.nextBugId++,
      type,
      def,
      hp: def.hp,
      maxHp: def.hp,
      state: 'fall',
      x: startX,
      y: startY,
      z: startZ,
      startX,
      startY,
      startZ,
      landX: land.x,
      landZ: land.z,
      targetPlant: plant ? plant.index : -1,
      fallElapsed: 0,
      fallDuration: def.fall,
      attackX: land.x,
      attackZ: land.z,
      biteTimer: 0.12,
      hitFlash: 0,
      wobble: Math.random() * Math.PI * 2,
      facing: 0,
      dead: false,
      spawnAt: this.clock,
    };
    if (plant) {
      const ap = this.attackPointFor(plant, land.x, land.z, def);
      bug.attackX = ap.x;
      bug.attackZ = ap.z;
      bug.facing = Math.atan2(plant.x - land.x, plant.z - land.z);
    }
    if (type === 'moth') this.lastMothSpawn = this.elapsed();
    if (plant) this.lastSpawnTarget = plant.index;
    this.bugs.push(bug);
    this.emit({
      type: 'spawn',
      bug: this.summary(bug),
    });
    if (def.elite) this.emit({ type: 'eliteSpawn', bug: this.summary(bug) });
    return bug;
  }

  debugSpawn(type = 'aphid') {
    if (type === 'elite') type = 'king';
    if (!BUG_DEFS[type]) {
      if (typeof console !== 'undefined') console.warn(`[GAISHI] 未知虫种：${type}`);
      return null;
    }
    const prevMode = this.mode;
    if (this.mode !== 'playing') this.mode = 'playing';
    const bug = this.spawnBug(type);
    if (prevMode !== 'playing') this.mode = prevMode;
    return bug;
  }

  weightedType(weights) {
    const entries = Object.entries(weights).filter(([, w]) => w > 0);
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    for (const [type, w] of entries) {
      r -= w;
      if (r <= 0) return type;
    }
    return entries[entries.length - 1]?.[0] || 'aphid';
  }

  elapsed() {
    return GAME_DURATION - this.timeLeft;
  }

  summary(bug) {
    return {
      id: bug.id,
      type: bug.type,
      hp: bug.hp,
      maxHp: bug.maxHp,
      state: bug.state,
      x: bug.x,
      y: bug.y,
      z: bug.z,
      landX: bug.landX,
      landZ: bug.landZ,
      targetPlant: bug.targetPlant,
      def: bug.def,
    };
  }

  updateSpawns(dt) {
    const elapsed = this.elapsed();
    const stage = stageFor(elapsed);

    // 精英虫王：提前 1 秒预警，到点若场上已满则等待空位
    for (const es of this.eliteStates) {
      if (!es.warned && elapsed >= es.at - 1) {
        es.warned = true;
        this.emit({ type: 'eliteWarn', at: es.at });
      }
      if (!es.spawned && elapsed >= es.at && this.bugs.length < MAX_BUGS) {
        es.spawned = true;
        this.spawnBug('king');
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const progress = clamp((elapsed - stage.from) / (stage.to - stage.from), 0, 1);
      const baseInterval = lerp(stage.interval[0], stage.interval[1], progress);
      const jitter = 0.9 + Math.random() * 0.2;
      this.spawnTimer = baseInterval * jitter;

      if (this.bugs.length >= MAX_BUGS) return;

      let type;
      const firstMothDue = this.lastMothSpawn < 0 && elapsed >= 17.5;
      const mothGapDue = this.lastMothSpawn >= 0 && elapsed - this.lastMothSpawn >= 12;
      if (elapsed >= 10 && (firstMothDue || mothGapDue)) {
        type = 'moth';
      } else {
        type = this.weightedType(stage.weights);
      }
      this.spawnBug(type);
    }
  }

  retargetAfterWither(deadIndex) {
    const alive = this.alivePlants();
    for (const bug of this.bugs) {
      if (bug.targetPlant !== deadIndex) continue;
      if (!alive.length) {
        bug.targetPlant = -1;
        if (bug.state === 'bite') bug.state = 'seek';
        continue;
      }
      // 转移的虫子也分散到受袭较少的植物，避免一株枯萎后连锁围攻。
      const nearest = this.chooseTargetPlant();
      bug.targetPlant = nearest.index;
      if (bug.state !== 'fall') {
        const ap = this.attackPointFor(nearest, bug.x, bug.z, bug.def);
        bug.attackX = ap.x;
        bug.attackZ = ap.z;
        bug.state = 'seek';
        bug.biteTimer = 0.12;
      }
    }
  }

  damagePlant(index, amount, bug) {
    const plant = this.plants[index];
    if (!plant || !plant.alive) return;
    if (this.shieldCharges > 0 && amount > 0) {
      // 自愿广告奖励护盾：抵挡一次虫咬并消耗一层
      this.shieldCharges -= 1;
      this.emit({
        type: 'shieldBlock',
        index,
        remaining: this.shieldCharges,
        x: plant.x,
        z: plant.z,
      });
      return;
    }
    plant.hp -= amount;
    plant.hitFlash = 0.22;
    plant.lastHitAt = this.animClock;

    let guarded = false;
    const aliveBefore = this.alivePlants();
    if (aliveBefore.length === 1 && aliveBefore[0] === plant) {
      // 根脉守护：最后一株珍植不会枯萎，生命最低保留 55（保持「茁壮」），确保它能长到终场
      if (plant.hp <= GUARDIAN_HP_FLOOR) {
        plant.hp = GUARDIAN_HP_FLOOR;
        guarded = true;
        if (!plant.guardian) {
          plant.guardian = true;
          this.emit({ type: 'guardian', index, name: plant.name, x: plant.x, z: plant.z });
        }
      }
    } else if (plant.hp <= 0) {
      plant.hp = 0;
      plant.alive = false;
    }
    this.refreshPlantForm(plant);

    this.emit({
      type: 'plantHit',
      index,
      hp: plant.hp,
      alive: plant.alive,
      guarded,
      bugId: bug?.id ?? -1,
      bugType: bug?.type ?? 'aphid',
      x: plant.x,
      z: plant.z,
    });
    if (!plant.alive) {
      plant.witherT = 0.001;
      this.emit({ type: 'plantWither', index, x: plant.x, z: plant.z });
      this.retargetAfterWither(index);
    }
  }

  refreshPlantForm(plant) {
    const form = formForHp(plant.hp, plant.alive);
    plant.form = form;
    plant.formName = PLANT_FORM_NAMES[form];
    plant.finalFormName = PLANT_FINAL_FORM_NAMES[form];
    return form;
  }

  applyPlantGrowth(growth, stage, emitEvents) {
    const stageUp = stage > this.growthStage;
    let aliveStageUp = 0;
    for (const p of this.plants) {
      p.growth = growth;
      p.stage = stage;
      p.stageName = GROWTH_STAGE_NAMES[stage];
      this.refreshPlantForm(p);
      if (emitEvents && stageUp && p.alive) {
        aliveStageUp++;
        this.emit({
          type: 'plantStage',
          index: p.index,
          stage,
          stageName: GROWTH_STAGE_NAMES[stage],
          name: p.name,
          x: p.x,
          z: p.z,
          form: p.form,
          formName: p.formName,
        });
      }
    }
    if (emitEvents && stageUp && aliveStageUp > 0) {
      this.emit({
        type: 'growStage',
        stage,
        stageName: GROWTH_STAGE_NAMES[stage],
        count: aliveStageUp,
      });
    }
    this.growthStage = stage;
  }

  updateGrowth(emitEvents = true) {
    const elapsed = this.elapsed();
    const growth = clamp(elapsed / GROWTH_DURATION, 0, 1);
    const stage = stageForElapsed(elapsed);
    this.applyPlantGrowth(growth, stage, emitEvents);
  }

  debugSetPlantHp(index, hp) {
    const plant = this.plants[index];
    if (!plant) return null;
    const wasAlive = plant.alive;
    plant.hp = clamp(Number(hp) || 0, 0, PLANT_MAX_HP);
    plant.alive = plant.hp > 0;
    if (!plant.alive) {
      plant.witherT = 1;
      if (wasAlive) this.retargetAfterWither(index);
    } else {
      plant.witherT = 0;
    }
    plant.guardian = false;
    this.refreshPlantForm(plant);
    return this.plantState(plant);
  }

  plantState(p) {
    return {
      id: p.id,
      name: p.name,
      hp: Math.round(p.hp * 10) / 10,
      alive: p.alive,
      growth: Math.round(p.growth * 10000) / 10000,
      stage: p.stage,
      stageName: p.stageName,
      form: p.form,
      formName: p.formName,
      finalFormName: p.finalFormName,
      guardian: !!p.guardian,
    };
  }

  updateBugs(dt) {
    for (let i = this.bugs.length - 1; i >= 0; i--) {
      const bug = this.bugs[i];
      if (!bug || bug.dead) {
        this.bugs.splice(i, 1);
        continue;
      }
      if (bug.hitFlash > 0) bug.hitFlash = Math.max(0, bug.hitFlash - dt);

      if (bug.state === 'fall') {
        bug.fallElapsed += dt;
        const t = clamp(bug.fallElapsed / bug.fallDuration, 0, 1);
        const e = t * t;
        bug.y = (bug.startY || 6.8) * (1 - e);
        bug.x = bug.landX + (bug.startX - bug.landX) * (1 - t);
        bug.z = bug.landZ + (bug.startZ - bug.landZ) * (1 - t);
        const tgt = bug.targetPlant >= 0 ? this.plants[bug.targetPlant] : null;
        if (tgt && tgt.alive) {
          bug.facing = Math.atan2(tgt.x - bug.x, tgt.z - bug.z);
        }
        if (t >= 1) {
          bug.state = 'seek';
          bug.y = 0;
          bug.x = bug.landX;
          bug.z = bug.landZ;
          if (bug.targetPlant >= 0 && this.plants[bug.targetPlant]?.alive) {
            const plant = this.plants[bug.targetPlant];
            const ap = this.attackPointFor(plant, bug.x, bug.z, bug.def);
            bug.attackX = ap.x;
            bug.attackZ = ap.z;
            bug.facing = Math.atan2(plant.x - bug.x, plant.z - bug.z);
          }
          this.emit({ type: 'bugLand', id: bug.id, type: bug.type, x: bug.x, z: bug.z });
        }
        continue;
      }

      bug.y = 0;
      // 目标植物已枯萎时重新锁定
      if (bug.targetPlant >= 0 && !this.plants[bug.targetPlant]?.alive) {
        const alive = this.alivePlants();
        if (alive.length) {
          const nearest = this.chooseTargetPlant();
          bug.targetPlant = nearest.index;
          const ap = this.attackPointFor(nearest, bug.x, bug.z, bug.def);
          bug.attackX = ap.x;
          bug.attackZ = ap.z;
          bug.state = 'seek';
        } else {
          bug.targetPlant = -1;
          bug.state = 'seek';
        }
      }

      if (bug.state === 'seek') {
        if (bug.targetPlant < 0) {
          // 三株全枯：绕场盘旋，不再伤害植物
          bug.wobble += dt * 0.7;
          const cx = Math.cos(bug.wobble) * 2.35;
          const cz = 0.22 + Math.sin(bug.wobble) * 0.72;
          const dx = cx - bug.x;
          const dz = cz - bug.z;
          const d = Math.hypot(dx, dz) || 1;
          const step = Math.min(0.8 * dt, d);
          bug.x += (dx / d) * step;
          bug.z += (dz / d) * step;
          bug.facing = Math.atan2(dx, dz);
        } else {
          const dx = bug.attackX - bug.x;
          const dz = bug.attackZ - bug.z;
          const d = Math.hypot(dx, dz);
          const step = bug.def.seekSpeed * dt;
          if (d <= Math.max(step, 0.055)) {
            bug.x = bug.attackX;
            bug.z = bug.attackZ;
            bug.state = 'bite';
            bug.biteTimer = 0.1;
            bug.facing = Math.atan2(
              this.plants[bug.targetPlant].x - bug.x,
              this.plants[bug.targetPlant].z - bug.z
            );
            this.emit({ type: 'bugReach', id: bug.id, type: bug.type, targetPlant: bug.targetPlant });
          } else {
            bug.x += (dx / d) * step;
            bug.z += (dz / d) * step;
            bug.facing = Math.atan2(dx, dz);
          }
        }
      } else if (bug.state === 'bite') {
        if (bug.targetPlant < 0 || !this.plants[bug.targetPlant]?.alive) {
          bug.state = 'seek';
        } else {
          const plant = this.plants[bug.targetPlant];
          bug.facing = Math.atan2(plant.x - bug.x, plant.z - bug.z);
          bug.biteTimer -= dt;
          let guard = 0;
          while (bug.biteTimer <= 0 && guard++ < 4) {
            bug.biteTimer += 0.25;
            if (!plant.alive) break;
            this.damagePlant(plant.index, bug.def.biteDps * 0.25, bug);
          }
        }
      }
    }
  }

  nearestBugInRange() {
    const { x, z } = this.chicken;
    let best = null;
    let bestD = Infinity;
    for (const bug of this.bugs) {
      if (bug.dead || bug.state === 'fall') continue;
      const reach = FIELD.peckRange + Math.max(0, bug.def.scale - 1) * 0.3;
      const d = dist2d(x, z, bug.x, bug.z) - reach;
      const centerD = dist2d(x, z, bug.x, bug.z);
      if (centerD <= reach && centerD < bestD) {
        bestD = centerD;
        best = bug;
      }
    }
    return best;
  }

  updateChicken(dt) {
    const c = this.chicken;
    // 键盘移动直接推动目标点
    const kx = this.keyAxis.x;
    const kz = this.keyAxis.z;
    if (kx || kz) {
      const len = Math.hypot(kx, kz) || 1;
      c.tx = clamp(c.tx + (kx / len) * FIELD.moveSpeed * dt, FIELD.minX, FIELD.maxX);
      c.tz = clamp(c.tz + (kz / len) * FIELD.moveSpeed * dt, FIELD.minZ, FIELD.maxZ);
    }
    const k = 1 - Math.exp(-14 * dt);
    const dx = c.tx - c.x;
    const dz = c.tz - c.z;
    c.x += dx * k;
    c.z += dz * k;
    const remaining = Math.hypot(c.tx - c.x, c.tz - c.z);
    c.moving = remaining > 0.035;
    c.speed = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
    if (c.moving) c.idleTime = 0;
    else if (c.peckTimer <= 0) c.idleTime = (c.idleTime || 0) + dt;

    if (c.moving && c.peckTimer <= 0) {
      const want = Math.atan2(c.tx - c.x, c.tz - c.z);
      let diff = want - c.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      c.facing += diff * Math.min(1, dt * 14);
    } else if (c.idleTime > 0.55 && c.peckTimer <= 0 && this.pendingPeck == null) {
      // 站定一小会儿就转回镜头方向，保持主角正脸与可爱感
      let diff = 0 - c.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      c.facing += diff * Math.min(1, dt * 5.2);
    }
    if (c.peckCooldown > 0) c.peckCooldown -= dt;
    if (c.peckTimer > 0) c.peckTimer = Math.max(0, c.peckTimer - dt);
  }

  updatePecking(dt) {
    const c = this.chicken;
    if (this.pendingPeck) {
      this.pendingPeck.timer -= dt;
      if (this.pendingPeck.timer <= 0) {
        const bug = this.bugs.find((b) => b.id === this.pendingPeck.bugId && !b.dead);
        this.pendingPeck = null;
        if (bug) {
          const d = dist2d(c.x, c.z, bug.x, bug.z);
          if (d <= FIELD.peckRange + Math.max(0, bug.def.scale - 1) * 0.3 + 0.35) {
            const killed = this.damageBug(bug, 1, 'peck');
            if (!killed) {
              const before = this.fury;
              this.fury = Math.min(FURY_COST, this.fury + 2);
              this.emit({
                type: 'bugHurt',
                id: bug.id,
                bugType: bug.type,
                x: bug.x,
                z: bug.z,
                hp: bug.hp,
                maxHp: bug.maxHp,
              });
              if (before < FURY_COST && this.fury >= FURY_COST) this.emit({ type: 'furyReady' });
            }
          }
        }
      }
    }

    if (this.furyActive > 0) return;
    if (this.pendingPeck || c.peckCooldown > 0) return;
    const target = this.nearestBugInRange();
    if (!target) return;
    c.peckCooldown = FIELD.peckCooldown;
    c.peckTimer = c.peckDuration;
    c.facing = Math.atan2(target.x - c.x, target.z - c.z);
    this.pendingPeck = { bugId: target.id, timer: FIELD.peckWindup };
    this.emit({ type: 'peck', x: c.x, z: c.z, facing: c.facing, bugId: target.id, bugType: target.type });
  }

  damageBug(bug, amount, cause = 'peck') {
    if (!bug || bug.dead) return false;
    bug.hp -= amount;
    bug.hitFlash = 0.13;
    if (bug.hp <= 0) {
      this.killBug(bug, cause);
      return true;
    }
    return false;
  }

  killBug(bug, cause = 'peck') {
    if (!bug || bug.dead) return;
    bug.dead = true;
    bug.hp = 0;
    const idx = this.bugs.indexOf(bug);
    if (idx >= 0) this.bugs.splice(idx, 1);

    this.combo += 1;
    this.comboTimer = COMBO_WINDOW;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const mult = this.getMultiplier(this.combo);
    const gained = Math.floor(bug.def.score * mult);
    this.score += gained;
    this.kills += 1;

    let furyGain = 0;
    let furyBonus = 0;
    let becameFull = false;
    if (cause !== 'fury') {
      const before = this.fury;
      furyBonus = bug.def.furyBonus || 0;
      furyGain = bug.def.fury + furyBonus;
      this.fury = Math.min(FURY_COST, this.fury + furyGain);
      becameFull = before < FURY_COST && this.fury >= FURY_COST;
    }

    this.emit({
      type: 'kill',
      cause,
      bugId: bug.id,
      bugType: bug.type,
      x: bug.x,
      y: bug.y,
      z: bug.z,
      scoreBase: bug.def.score,
      gained,
      combo: this.combo,
      maxCombo: this.maxCombo,
      mult,
      furyGain,
      furyBonus,
      timeGain: 0,
      furyFull: this.fury >= FURY_COST,
    });
    if (becameFull) this.emit({ type: 'furyReady' });
  }

  activateFury() {
    if (this.mode !== 'playing' || this.fury < FURY_COST || this.furyActive > 0) return false;
    this.fury = 0;
    this.furyActive = FURY_DURATION;
    this.pendingPeck = null;
    this.chicken.peckCooldown = 0.3;
    this.emit({
      type: 'fury',
      x: this.chicken.x,
      z: this.chicken.z,
    });
    const list = [...this.bugs].sort((a, b) => a.def.score - b.def.score);
    for (const bug of list) {
      if (bug.dead) continue;
      bug.hp = 0;
      this.killBug(bug, 'fury');
    }
    return true;
  }

  updateCombo(dt) {
    if (this.combo <= 0) {
      this.comboTimer = 0;
      return;
    }
    this.comboTimer -= dt;
    if (this.comboTimer <= 0) {
      const broken = this.combo;
      this.combo = 0;
      this.comboTimer = 0;
      this.emit({ type: 'comboBreak', combo: broken });
    }
  }

  updateTicks() {
    if (!this.lastTenAnnounced && this.timeLeft <= LAST_SECONDS) {
      this.lastTenAnnounced = true;
      this.emit({ type: 'lastTen' });
    }
    for (const th of TICK_THRESHOLDS) {
      if (this.timeLeft <= th && !this.ticksFired.has(th)) {
        this.ticksFired.add(th);
        this.emit({ type: 'tick', value: th });
      }
    }
  }

  update(dtRaw) {
    const dt = Math.min(Math.max(dtRaw || 0, 0), 0.12);
    if (this.mode !== 'playing') return;
    this.clock += dt;
    this.animClock += dt;

    // 植物受击闪动衰减
    for (const p of this.plants) {
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
      if (!p.alive && p.witherT > 0) p.witherT = Math.min(1, p.witherT + dt * 2.2);
    }

    if (this.timeLeft <= 0) {
      this.finish();
      return;
    }

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.updateGrowth(true);
    this.updateTicks();
    if (this.timeLeft <= 0) {
      this.finish();
      return;
    }

    this.updateChicken(dt);
    if (this.furyActive > 0) {
      this.furyActive = Math.max(0, this.furyActive - dt);
    }

    this.updateSpawns(dt);
    this.updateBugs(dt);
    this.updatePecking(dt);
    this.updateCombo(dt);
  }

  finish() {
    if (this.mode !== 'playing') return;
    this.timeLeft = 0;
    this.pendingPeck = null;
    this.furyActive = 0;
    const total = this.plants.length;
    const alive = this.plants.filter((p) => p.alive).length;
    const score = this.score;
    let rank = 'C';
    if (alive === total && score >= RANK_RULES.S_SCORE) rank = 'S';
    else if (alive === total || (alive >= RANK_RULES.A_ALIVE_MIN && score >= RANK_RULES.A_ALIVE_SCORE) || score >= RANK_RULES.A_SCORE) rank = 'A';
    else if (alive >= RANK_RULES.A_ALIVE_MIN || (alive >= RANK_RULES.B_ALIVE_MIN && score >= RANK_RULES.B_ALIVE_SCORE) || score >= RANK_RULES.B_SCORE) rank = 'B';
    else rank = 'C';

    // 结算时锁定最终生长状态（此时已到 60 秒，growth=1、stage=3）
    this.applyPlantGrowth(1, 3, false);
    const summary = { radiant: 0, healthy: 0, stressed: 0, withered: 0, perfect: false };
    for (const p of this.plants) summary[p.form] = (summary[p.form] || 0) + 1;
    summary.perfect = summary.radiant === total;

    const prevBest = this.best;
    const isNewBest = score > prevBest;
    if (isNewBest) {
      this.best = score;
      saveBest(this.best);
    }
    this.lastResult = {
      score,
      rank,
      plantsAlive: alive,
      plants: this.plants.map((p) => ({
        id: p.id,
        name: p.name,
        alive: p.alive,
        hp: Math.max(0, p.hp),
        growth: 1,
        stage: 3,
        form: p.form,
        formName: p.formName,
        finalFormName: p.finalFormName,
        guardian: !!p.guardian,
      })),
      growthSummary: summary,
      maxCombo: this.maxCombo,
      kills: this.kills,
      best: this.best,
      isNewBest,
      prevBest,
      timeLeft: 0,
    };
    this.mode = 'result';
    this.emit({ type: 'result', result: this.lastResult });
  }

  getState() {
    return {
      mode: this.mode,
      timeLeft: this.timeLeft,
      score: this.score,
      combo: this.combo,
      comboTimer: this.comboTimer,
      maxCombo: this.maxCombo,
      fury: this.fury,
      furyActive: this.furyActive,
      shieldCharges: this.shieldCharges,
      pendingShield: this.pendingShield,
      kills: this.kills,
      plants: this.plants.map((p) => this.plantState(p)),
      bugs: this.bugs.map((b) => ({
        id: b.id,
        type: b.type,
        hp: b.hp,
        maxHp: b.maxHp,
        state: b.state,
        x: b.x,
        z: b.z,
        y: b.y,
        landX: b.landX,
        landZ: b.landZ,
        startX: b.startX,
        startZ: b.startZ,
        attackX: b.attackX,
        attackZ: b.attackZ,
        targetPlant: b.targetPlant,
        facing: b.facing,
      })),
      chicken: {
        x: this.chicken.x,
        z: this.chicken.z,
        tx: this.chicken.tx,
        tz: this.chicken.tz,
        pecking: this.chicken.peckTimer > 0,
      },
      best: this.best,
      lastResult: this.lastResult
        ? {
            ...this.lastResult,
            plants: this.lastResult.plants.map((p) => ({ ...p })),
            growthSummary: { ...this.lastResult.growthSummary },
          }
        : null,
      elapsed: this.elapsed(),
    };
  }
}
