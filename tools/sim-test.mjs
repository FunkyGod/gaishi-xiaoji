import { GameSimulation } from '../src/game/simulation.js';
import { BUG_DEFS, FURY_COST, LANDING, PLANT_DEFS } from '../src/game/config.js';

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name} ${extra}`);
  }
}
function fresh() {
  const sim = new GameSimulation();
  sim.start();
  sim.takeEvents();
  return sim;
}
function advance(sim, seconds, step = 1 / 60) {
  let left = seconds;
  while (left > 1e-9) {
    const dt = Math.min(step, left);
    sim.update(dt);
    left -= dt;
  }
}
function isolate(sim) {
  sim.bugs = [];
  sim.spawnTimer = 1e9;
  sim.chicken.x = 2.7;
  sim.chicken.z = 3.7;
  sim.chicken.tx = 2.7;
  sim.chicken.tz = 3.7;
  sim.chicken.peckTimer = 0;
  sim.chicken.peckCooldown = 0;
  sim.pendingPeck = null;
  sim.eliteStates.forEach((es) => {
    es.warned = true;
    es.spawned = true;
  });
  return sim;
}
function forceKillNearby(sim, type = 'aphid', maxFrames = 600) {
  sim.debugSpawn(type);
  const bug = sim.bugs[sim.bugs.length - 1];
  // 直接放到地面并挪到远离其它虫子的角落，让小鸡靠近自动啄
  bug.state = 'seek';
  bug.y = 0;
  bug.x = 2.6;
  bug.z = 3.2;
  bug.attackX = 2.6;
  bug.attackZ = 3.2;
  sim.chicken.x = 2.6;
  sim.chicken.z = 3.2;
  sim.chicken.tx = 2.6;
  sim.chicken.tz = 3.2;
  let guard = 0;
  while (!bug.dead && guard++ < maxFrames) sim.update(1 / 60);
  return bug;
}

console.log('1) 初始状态与首次刷怪');
{
  const sim = fresh();
  check('初始时间 60', sim.timeLeft === 60);
  check('五株植物 100 血', sim.plants.length === PLANT_DEFS.length && sim.plants.every((p) => p.hp === 100 && p.alive));
  advance(sim, 0.5);
  check('0.5s 还未刷怪', sim.bugs.length === 0);
  advance(sim, 0.2);
  check('0.6s 后刷出首只青蚜虫', sim.bugs.length === 1 && sim.bugs[0].type === 'aphid' && sim.bugs[0].state === 'fall');
  advance(sim, 1.4);
  check('首只虫落地并进入 seek/bite', ['seek', 'bite'].includes(sim.bugs[0]?.state), `state=${sim.bugs[0]?.state} bugs=${sim.bugs.length} t=${sim.timeLeft}`);
}

console.log('2) 自动啄食 / 计分 / 功夫值');
{
  const sim = isolate(fresh());
  const bug = forceKillNearby(sim, 'aphid');
  check('青蚜虫被自动啄死', bug.dead);
  check('得分 10', sim.score === 10, `score=${sim.score}`);
  check('连击 1', sim.combo === 1);
  check('功夫值 10', sim.fury === 10, `fury=${sim.fury}`);
  check('击杀数 1', sim.kills === 1);
  check('死虫已移出数组', !sim.bugs.includes(bug));
}

console.log('3) 赤壳甲虫需要两口');
{
  const sim = isolate(fresh());
  sim.debugSpawn('beetle');
  const bug = sim.bugs[sim.bugs.length - 1];
  bug.state = 'seek';
  bug.y = 0;
  bug.x = 2.6;
  bug.z = 3.2;
  bug.attackX = 2.6;
  bug.attackZ = 3.2;
  sim.chicken.x = 2.6;
  sim.chicken.z = 3.2;
  let hurtSeen = false;
  let guard = 0;
  while (!bug.dead && guard++ < 600) {
    sim.update(1 / 60);
    if (sim.takeEvents().some((e) => e.type === 'bugHurt' && e.id === bug.id)) hurtSeen = true;
  }
  check('甲虫需要两口（第一口只受伤不死）', hurtSeen && bug.dead && sim.kills === 1);
  check('甲虫得分 20', sim.score === 20, `score=${sim.score}`);
  check('甲虫功夫值 12+2（第一口未击杀 +2）', sim.fury === 14, `fury=${sim.fury}`);
}

console.log('4) 连击倍率与 5 连击');
{
  const sim = isolate(fresh());
  for (let i = 0; i < 4; i++) forceKillNearby(sim, 'aphid');
  check('4 连击得分 40', sim.score === 40, `score=${sim.score}`);
  forceKillNearby(sim, 'aphid');
  check('5 连击后按 1.5× 计分：40+15=55', sim.score === 55, `score=${sim.score}`);
  check('连击 5，倍率 1.5', sim.combo === 5 && sim.getMultiplier() === 1.5);
  check('功夫值 50', sim.fury === 50, `fury=${sim.fury}`);
  // 连击窗口 2.5s 后归零
  advance(sim, 2.6);
  check('2.5s 无击杀后连击归零', sim.combo === 0, `combo=${sim.combo}`);
}

console.log('5) 金翅蛾奖励：不加时，额外 +12 功夫值');
{
  const sim = isolate(fresh());
  sim.setTime(50);
  forceKillNearby(sim, 'moth');
  check('金翅蛾击杀得 30 分', sim.score === 30, `score=${sim.score}`);
  check('金翅蛾不增加时间（严格 60 秒）', sim.timeLeft <= 50 && sim.timeLeft > 49, `time=${sim.timeLeft}`);
  check('金翅蛾功夫值 = 基础 15 + 额外 12 = 27', sim.fury === 27, `fury=${sim.fury}`);
}

console.log('5b) 调试接口别名与非法虫种');
{
  const sim = isolate(fresh());
  sim.debugSpawn('elite');
  check('spawnBug("elite") 映射为虫王（5 血）', sim.bugs.length === 1 && sim.bugs[0].type === 'king' && sim.bugs[0].hp === 5, JSON.stringify(sim.bugs.map((b) => [b.type, b.hp])));
  sim.bugs = [];
  sim.debugSpawn('not-a-bug');
  check('未知虫种被安全忽略', sim.bugs.length === 0);
}

console.log('6) 金翅旋风');
{
  const sim = isolate(fresh());
  for (let i = 0; i < 3; i++) {
    sim.debugSpawn('aphid');
    const b = sim.bugs[sim.bugs.length - 1];
    b.state = 'seek';
    b.y = 0;
  }
  sim.setFury(100);
  const ok = sim.activateFury();
  check('满槽可释放旋风', ok === true);
  check('旋风清空场上虫子', sim.bugs.length === 0, `bugs=${sim.bugs.length}`);
  check('旋风后功夫值清零', sim.fury === 0);
  check('旋风击杀计分（3 只蚜虫 30 分 + 连击）', sim.score === 30 && sim.combo === 3, `score=${sim.score} combo=${sim.combo}`);
  check('旋风进入 0.7s 释放态', sim.furyActive > 0.6);
  check('未满槽不可释放', sim.activateFury() === false);
}

console.log('7) 植物受伤、枯萎与转火');
{
  const sim = isolate(fresh());
  sim.debugSpawn('aphid');
  const bug = sim.bugs[0];
  bug.state = 'bite';
  bug.y = 0;
  bug.targetPlant = 0;
  bug.x = PLANT_DEFS[0].x;
  bug.z = PLANT_DEFS[0].z + 0.8;
  bug.biteTimer = 0.01;
  sim.chicken.x = 2.8;
  sim.chicken.z = 3.8;
  advance(sim, 0.3);
  check('虫子啃咬使植物掉血', sim.plants[0].hp < 100, `hp=${sim.plants[0].hp}`);
  sim.damagePlant(0, 100, bug);
  check('植物 0 枯萎', sim.plants[0].alive === false && sim.plants[0].hp === 0);
  check('枯萎后虫子转锁其他存活植物', bug.targetPlant !== 0 && sim.plants[bug.targetPlant]?.alive && bug.state === 'seek', `target=${bug.targetPlant} state=${bug.state}`);
}

console.log('8) 暂停与恢复');
{
  const sim = fresh();
  advance(sim, 1);
  const t = sim.timeLeft;
  sim.pause();
  advance(sim, 1);
  check('暂停时计时冻结', sim.timeLeft === t && sim.mode === 'paused');
  sim.resume();
  advance(sim, 0.5);
  check('恢复后继续计时', sim.timeLeft < t);
}

console.log('9) 结算评级与重开重置');
{
  const sim = fresh();
  sim.score = 1400;
  sim.maxCombo = 18;
  sim.kills = 42;
  sim.setTime(0.05);
  sim.update(0.05);
  check('五株全活且 ≥1400 → S', sim.mode === 'result' && sim.lastResult.rank === 'S', `rank=${sim.lastResult?.rank}`);
  check('结算时间归零', sim.timeLeft === 0);
  sim.restart();
  check('重开后完全重置', sim.mode === 'playing' && sim.score === 0 && sim.combo === 0 && sim.fury === 0 && sim.bugs.length === 0 && sim.plants.every((p) => p.hp === 100 && p.alive));
  sim.score = 1399;
  sim.setTime(0.02);
  sim.update(0.02);
  check('五株全活 1399 分 → A', sim.lastResult.rank === 'A', `rank=${sim.lastResult?.rank}`);
  sim.restart();
  sim.score = 520;
  sim.debugSetPlantHp(4, 0);
  sim.plants[0].alive = false;
  sim.plants[0].hp = 0;
  sim.plants[1].alive = false;
  sim.plants[1].hp = 0;
  sim.setTime(0.02);
  sim.update(0.02);
  check('2 株存活 520 分 → B', sim.lastResult.rank === 'B', `rank=${sim.lastResult?.rank}`);
  sim.restart();
  sim.score = 900;
  sim.debugSetPlantHp(4, 0);
  sim.plants[0].alive = false;
  sim.plants[0].hp = 0;
  sim.setTime(0.02);
  sim.update(0.02);
  check('3 株存活 900 分 → A', sim.lastResult.rank === 'A', `rank=${sim.lastResult?.rank}`);
  sim.restart();
  sim.score = 900;
  sim.plants.forEach((p) => { p.alive = false; p.hp = 0; });
  sim.setTime(0.02);
  sim.update(0.02);
  check('0 株存活 900 分 → B', sim.lastResult.rank === 'B', `rank=${sim.lastResult?.rank}`);
  sim.restart();
  sim.score = 1500;
  sim.plants.forEach((p) => { p.alive = false; p.hp = 0; });
  sim.setTime(0.02);
  sim.update(0.02);
  check('0 株存活 1500 分 → A', sim.lastResult.rank === 'A', `rank=${sim.lastResult?.rank}`);
  sim.restart();
  sim.score = 899;
  sim.plants.forEach((p) => { p.alive = false; p.hp = 0; });
  sim.setTime(0.02);
  sim.update(0.02);
  check('0 株存活 899 分 → C', sim.lastResult.rank === 'C', `rank=${sim.lastResult?.rank}`);
}

console.log('10) 60 秒自动对局：刷怪曲线、精英、上限（自动追虫）');
{
  const sim = fresh();
  const spawns = [];
  const eliteSpawns = [];
  let sawEliteWarn = 0;
  let maxBugs = 0;
  let firstTenPlantMin = 100;
  let guard = 0;
  while (sim.mode === 'playing' && guard++ < 60 * 70) {
    // 简单自动玩家：优先追正在啃植物的虫子，其次追最近的落地虫
    const ground = sim.bugs.filter((b) => b.state !== 'fall');
    if (ground.length) {
      ground.sort((a, b) => {
        const pa = a.state === 'bite' ? 0 : 1;
        const pb = b.state === 'bite' ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return Math.hypot(a.x - sim.chicken.x, a.z - sim.chicken.z) - Math.hypot(b.x - sim.chicken.x, b.z - sim.chicken.z);
      });
      sim.setTarget(ground[0].x, ground[0].z);
    }
    sim.update(1 / 60);
    for (const ev of sim.takeEvents()) {
      if (ev.type === 'spawn') spawns.push({ t: 60 - sim.timeLeft, type: ev.bug.type });
      if (ev.type === 'eliteSpawn') eliteSpawns.push(60 - sim.timeLeft);
      if (ev.type === 'eliteWarn') sawEliteWarn++;
    }
    maxBugs = Math.max(maxBugs, sim.bugs.length);
    if (60 - sim.timeLeft <= 10) firstTenPlantMin = Math.min(firstTenPlantMin, ...sim.plants.map((p) => p.hp));
  }
  check('60 秒后自动进入结算', sim.mode === 'result');
  check('首只虫在 0.6~0.7s 刷新', spawns[0] && spawns[0].t >= 0.55 && spawns[0].t <= 0.75, `first=${spawns[0]?.t}`);
  check('前 10 秒不刷精英，虫王共 4 只', eliteSpawns.length === 4, `elite=${eliteSpawns.length} times=${eliteSpawns.map((x) => x.toFixed(1))}`);
  check('精英预警至少 4 次', sawEliteWarn >= 4, `warn=${sawEliteWarn}`);
  check('精英约在 10/25/40/55 秒出现', eliteSpawns.every((t, i) => Math.abs(t - [10, 25, 40, 55][i]) < 0.4), `times=${eliteSpawns.map((x) => x.toFixed(1))}`);
  check('同屏虫数不超过 28', maxBugs <= 28, `max=${maxBugs}`);
  check('整局刷怪 55~100 只', spawns.length >= 55 && spawns.length <= 100, `total=${spawns.length}`);
  check('前 10 秒植物不会枯萎', firstTenPlantMin > 0, `minHp=${firstTenPlantMin}`);
  const counts = spawns.reduce((m, s) => ((m[s.type] = (m[s.type] || 0) + 1), m), {});
  console.log('    spawn counts:', JSON.stringify(counts), 'maxBugs:', maxBugs, 'elite times:', eliteSpawns.map((x) => x.toFixed(2)));
  check('金翅蛾出现（至少 3 只）', (counts.moth || 0) >= 3, `moth=${counts.moth}`);
  check('前 10 秒只刷青蚜虫', spawns.filter((s) => s.t < 10).every((s) => s.type === 'aphid'));
  console.log('    bot result:', sim.lastResult.rank, sim.lastResult.score, 'alive', sim.lastResult.plantsAlive, 'kills', sim.lastResult.kills, 'maxCombo', sim.lastResult.maxCombo);
  check('整局严格 60 秒结束', sim.timeLeft === 0 && sim.mode === 'result');
  check('自动玩家能获得有效分数与评级', sim.score >= 300 && sim.plants.some((p) => p.alive), `score=${sim.score} alive=${sim.plants.filter((p) => p.alive).length}`);
}

console.log('11) 不操作时仍有根脉守护植物，完整坚持 60 秒');
{
  const sim = fresh();
  let guard = 0;
  while (sim.mode === 'playing' && guard++ < 60 * 90) { sim.update(1 / 60); sim.takeEvents(); }
  console.log('    idle guard:', guard, 'mode:', sim.mode, 'timeLeft:', sim.timeLeft);
  check('不操作时植物会被啃至枯萎', sim.plants.some((p) => !p.alive), JSON.stringify(sim.plants.map((p) => p.hp)));
  check('不操作时只能拿到低分 C 评级', sim.lastResult.rank === 'C' && sim.score <= 300, `kills=${sim.kills} score=${sim.score} rank=${sim.lastResult.rank}`);
  check('最后一株保持茁壮并长到成熟', sim.lastResult.plantsAlive >= 1 && sim.lastResult.plants.some(p => p.alive && p.form === 'healthy' && p.growth === 1 && p.stage === 3 && p.guardian));
  console.log('    idle result:', sim.lastResult.rank, sim.lastResult.score, 'alive', sim.lastResult.plantsAlive, 'kills', sim.lastResult.kills);
}


console.log('12) v2 生长阶段与四形态阈值');
{
  const sim = isolate(fresh());
  const start = sim.getState().plants;
  check('开局：生长0/幼苗/形态radiant(盛放)/血量100', start.every((p) => p.growth === 0 && p.stage === 0 && p.stageName === '幼苗' && p.form === 'radiant' && p.formName === '盛放' && p.hp === 100), JSON.stringify(start[0]));
  const cases = [
    [7.995, 0, 0.1999], [8.005, 1, 0.2001], [21.995, 1, 0.5499], [22.005, 2, 0.5501],
    [37.995, 2, 0.9499], [38.005, 3, 0.9501], [39.99, 3, 1],
  ];
  for (const [elapsed, stage, growth] of cases) {
    sim.setTime(60 - elapsed + 0.001);
    sim.update(0.001); // elapsed 变为目标值附近
    sim.takeEvents();
    const p = sim.getState().plants[0];
    const actualElapsed = sim.elapsed();
    const expectedGrowth = Math.min(1, Math.max(0, actualElapsed / 40));
    check(`elapsed≈${elapsed}s → growth≈${growth}, stage=${stage}`, p.stage === stage && Math.abs(p.growth - expectedGrowth) < 0.002 && Math.abs(p.growth - growth) < 0.004, `elapsed=${actualElapsed.toFixed(3)} stage=${p.stage} growth=${p.growth} name=${p.stageName}`);
  }
  // 形态阈值：81/80/51/50/1/0
  const thresholds = [[81, 'radiant'], [80, 'healthy'], [51, 'healthy'], [50, 'stressed'], [1, 'stressed'], [0, 'withered']];
  for (const [hp, form] of thresholds) {
    sim.debugSetPlantHp(0, hp);
    const p = sim.getState().plants[0];
    check(`HP=${hp} → form=${form}`, p.form === form && p.alive === (hp > 0), `form=${p.form} alive=${p.alive}`);
  }
  // 单株独立
  sim.debugSetPlantHp(0, 100);
  sim.debugSetPlantHp(1, 30);
  sim.debugSetPlantHp(2, 70);
  const ps = sim.getState().plants;
  check('各株形态互不影响', ps[0].form === 'radiant' && ps[1].form === 'stressed' && ps[2].form === 'healthy', ps.map((p) => p.form).join(','));
  // 暂停冻结 / 重开重置
  sim.setTime(40.0); // elapsed 20 -> stage1 growth .5
  sim.update(0.001); sim.takeEvents();
  const beforePause = sim.getState().plants[0];
  sim.pause();
  sim.update(1);
  const duringPause = sim.getState().plants[0];
  check('暂停时 growth/stage 冻结', beforePause.growth === duringPause.growth && beforePause.stage === duringPause.stage);
  sim.restart();
  const resetP = sim.getState().plants[0];
  check('重开后生长状态重置', resetP.growth === 0 && resetP.stage === 0 && resetP.form === 'radiant' && resetP.hp === 100);
}

console.log('13) 阶段提升事件与枯萎跳过');
{
  const sim = isolate(fresh());
  const events = [];
  const advanceAndCollect = (seconds) => {
    const frames = Math.ceil(seconds * 60);
    for (let i = 0; i < frames; i++) {
      sim.update(1 / 60);
      for (const ev of sim.takeEvents()) events.push(ev);
    }
  };
  advanceAndCollect(7.6);
  check('8 秒前无阶段事件', !events.some((e) => e.type === 'plantStage'));
  advanceAndCollect(0.8);
  const stage1 = events.filter((e) => e.type === 'plantStage' && e.stage === 1);
  check('8 秒触发 5 条抽芽轻提示 + 1 次 growStage', stage1.length === PLANT_DEFS.length && stage1.every((e) => e.stageName === '抽芽') && events.filter((e) => e.type === 'growStage' && e.stage === 1).length === 1, `stage1=${stage1.length}`);
  events.length = 0;
  // 弄枯一株，再推进到 22 秒
  sim.debugSetPlantHp(0, 0);
  advanceAndCollect(14.2);
  const stage2 = events.filter((e) => e.type === 'plantStage' && e.stage === 2);
  check('22 秒枯萎植株跳过提示，其余四株提示含苞', stage2.length === PLANT_DEFS.length - 1 && stage2.every((e) => e.index !== 0 && e.stageName === '含苞'), JSON.stringify(stage2.map((e) => [e.index, e.stageName])));
  events.length = 0;
  // 大跨度 setTime 不刷屏
  sim.setTime(60 - 45);
  sim.update(0.01);
  const jumpEvents = sim.takeEvents();
  check('setTime 跨越多阶段只提示一次（每株至多 1 条 + 1 次音效）', jumpEvents.filter((e) => e.type === 'plantStage').length === PLANT_DEFS.length - 1 && jumpEvents.filter((e) => e.type === 'growStage').length <= 1, JSON.stringify(jumpEvents.filter((e) => e.type.startsWith('plant') || e.type === 'growStage')));
}

console.log('14) 任意空地降落与爬向植物');
{
  const sim = isolate(fresh());
  const all = [];
  const typeList = ['aphid', 'beetle', 'locust', 'moth'];
  // 分批在不同小鸡位置采样，覆盖四个象限
  for (const [cx, cz] of [[-0.85, 2.35], [2.4, 2.2], [-2.4, -0.8], [0.5, 0.5]]) {
    sim.chicken.x = cx; sim.chicken.z = cz; sim.chicken.tx = cx; sim.chicken.tz = cz;
    sim.bugs.length = 0;
    for (let i = 0; i < 16; i++) {
      const type = typeList[i % typeList.length];
      const bug = sim.debugSpawn(type);
      if (bug) {
        const s = sim.getState().bugs.find((b) => b.id === bug.id);
        all.push({ ...s, spawnChicken: { x: cx, z: cz }, def: BUG_DEFS[type] });
      }
    }
    // 虫王取样 4 次
    sim.bugs.length = 0;
    for (let i = 0; i < 4; i++) {
      const bug = sim.debugSpawn('elite');
      if (bug) all.push({ ...sim.getState().bugs.find((b) => b.id === bug.id), spawnChicken: { x: cx, z: cz }, def: BUG_DEFS.king });
    }
  }
  check('成功采样 ≥ 64 只', all.length >= 64, `n=${all.length}`);
  const boundsOk = all.every((b) => b.landX >= -2.8001 && b.landX <= 2.8001 && b.landZ >= -1.7501 && b.landZ <= LANDING.maxZ + 0.0001);
  check('所有落点都在开放空地范围 x[-2.8,2.8] z[-1.75,5.9]', boundsOk, JSON.stringify(all.find((b) => !(b.landX >= -2.8001 && b.landX <= 2.8001 && b.landZ >= -1.7501 && b.landZ <= LANDING.maxZ + 0.0001))));
  const distToPlantOk = all.every((b) => {
    const tp = PLANT_DEFS[b.targetPlant];
    if (!tp) return false;
    if (Math.hypot(b.landX - tp.x, b.landZ - tp.z) < b.def.landingMin - 1e-6) return false;
    return PLANT_DEFS.every((p, idx) => idx === b.targetPlant || Math.hypot(b.landX - p.x, b.landZ - p.z) >= LANDING.plantExclude - 1e-6);
  });
  check('落点满足目标植物最小距离（1.35/1.6/1.65）且不落在任何花盆区（其它植物≥1.0）', distToPlantOk, JSON.stringify(all.filter((b) => { const tp = PLANT_DEFS[b.targetPlant]; return !tp || Math.hypot(b.landX - tp.x, b.landZ - tp.z) < b.def.landingMin - 1e-6; }).slice(0, 2)));
  const chickenDistOk = all.every((b) => {
    const ex = b.def.elite ? 1.5 : 1.15;
    return Math.hypot(b.landX - b.spawnChicken.x, b.landZ - b.spawnChicken.z) >= ex - 1e-6;
  });
  check('落点避开生成时小鸡（普通≥1.15，虫王≥1.5）', chickenDistOk, JSON.stringify(all.filter((b) => { const ex = b.def.elite ? 1.5 : 1.15; return Math.hypot(b.landX - b.spawnChicken.x, b.landZ - b.spawnChicken.z) < ex - 1e-6; }).slice(0, 2)));
  const quad = { lb: 0, rb: 0, lf: 0, rf: 0 };
  for (const b of all) {
    if (b.landX < 0 && b.landZ < 1.0) quad.lb++;
    else if (b.landX >= 0 && b.landZ < 1.0) quad.rb++;
    else if (b.landX < 0) quad.lf++;
    else quad.rf++;
  }
  check('四个象限均有 ≥6 个落点', Object.values(quad).every((n) => n >= 6), JSON.stringify(quad));
  const driftOk = all.every((b) => Math.abs(b.startX - b.landX) <= 0.351 && Math.abs(b.startZ - b.landZ) <= 0.141);
  check('下落水平漂移 ≤0.35 / 0.14，近垂直落地', driftOk, JSON.stringify(all.find((b) => Math.abs(b.startX - b.landX) > 0.351 || Math.abs(b.startZ - b.landZ) > 0.141)));
  const kingSamples = all.filter((b) => b.type === 'king');
  check('虫王落点距离目标植物 ≥1.65 且优先环带', kingSamples.every((b) => { const tp = PLANT_DEFS[b.targetPlant]; const d = Math.hypot(b.landX - tp.x, b.landZ - tp.z); return d >= 1.65 - 1e-6 && d <= 3.4; }), JSON.stringify(kingSamples.map((b) => +Math.hypot(b.landX - PLANT_DEFS[b.targetPlant].x, b.landZ - PLANT_DEFS[b.targetPlant].z).toFixed(2))));

  // 爬行 → 啃咬全过程（选一只不朝右侧植物的虫，把小鸡放远）
  const sim2 = isolate(fresh());
  sim2.chicken.x = 3.0; sim2.chicken.z = 3.7; sim2.chicken.tx = 3.0; sim2.chicken.tz = 3.7;
  let chosen = null;
  for (let i = 0; i < 30 && !chosen; i++) {
    const bug = sim2.debugSpawn('aphid');
    if (bug && bug.targetPlant !== 2) chosen = bug;
    else if (bug) sim2.bugs.pop();
  }
  check('找到一只爬向左侧/中间植物的虫子', !!chosen);
  if (chosen) {
    const tp = PLANT_DEFS[chosen.targetPlant];
    check('落点并非紧贴攻击位（有可见爬行段）', Math.hypot(chosen.landX - tp.x, chosen.landZ - tp.z) >= 1.35);
    let t = 0;
    let sawSeek = false;
    let guard = 0;
    const hp0 = sim2.plants[chosen.targetPlant].hp;
    while (guard++ < 60 * 14 && sim2.plants[chosen.targetPlant].hp === hp0 && !chosen.dead) {
      sim2.update(1 / 60);
      t += 1 / 60;
      if (chosen.state === 'seek') sawSeek = true;
    }
    check('落地后经历 seek 爬行并到达植物开始啃咬', sawSeek && chosen.state === 'bite' && sim2.plants[chosen.targetPlant].hp < hp0, `state=${chosen.state} t=${t.toFixed(2)} hp=${sim2.plants[chosen.targetPlant].hp}`);
    const landDist = Math.hypot(chosen.landX - chosen.attackX, chosen.landZ - chosen.attackZ);
    const expAttackDist = 0.78 + (BUG_DEFS.aphid.scale - 1) * 0.36;
    check('攻击位在植物外 0.78+体型修正 范围内', Math.abs(Math.hypot(chosen.attackX - tp.x, chosen.attackZ - tp.z) - expAttackDist) < 0.02 && landDist > 0.5, `attackDist=${Math.hypot(chosen.attackX - tp.x, chosen.attackZ - tp.z).toFixed(2)} expected≈${expAttackDist.toFixed(2)} crawl=${landDist.toFixed(2)}`);
  }
}

console.log('15) 结算成长汇总与完美守护');
{
  const sim = fresh();
  sim.debugSetPlantHp(0, 90);
  sim.debugSetPlantHp(1, 60);
  sim.debugSetPlantHp(2, 30);
  sim.setTime(0.02);
  sim.update(0.02);
  const r = sim.lastResult;
  check('五株混合形态结算：radiant 3/healthy 1/stressed 1，perfect=false', r.growthSummary.radiant === 3 && r.growthSummary.healthy === 1 && r.growthSummary.stressed === 1 && r.growthSummary.withered === 0 && r.growthSummary.perfect === false, JSON.stringify(r.growthSummary));
  check('结算植物含最终形态名', r.plants[0].finalFormName === '华彩盛放' && r.plants[1].finalFormName === '茁壮成长' && r.plants[2].finalFormName === '带伤坚持', r.plants.map((p) => p.finalFormName).join(','));
  check('结算时 growth=1、stage=3 全部锁定', r.plants.every((p) => p.growth === 1 && p.stage === 3));
  sim.restart();
  sim.debugSetPlantHp(0, 100);
  sim.debugSetPlantHp(1, 99);
  sim.debugSetPlantHp(2, 81);
  sim.setTime(0.02);
  sim.update(0.02);
  const r2 = sim.lastResult;
  check('五株均 HP>80 → 全部 radiant、perfect=true', r2.growthSummary.radiant === PLANT_DEFS.length && r2.growthSummary.perfect === true && r2.plants.every((p) => p.form === 'radiant'), JSON.stringify(r2.growthSummary));
  sim.restart();
  sim.debugSetPlantHp(0, 100);
  sim.debugSetPlantHp(1, 100);
  sim.debugSetPlantHp(2, 80);
  sim.setTime(0.02);
  sim.update(0.02);
  const r3 = sim.lastResult;
  check('HP=80 归 healthy → perfect=false', r3.growthSummary.healthy === 1 && r3.growthSummary.perfect === false, JSON.stringify(r3.growthSummary));
}

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
