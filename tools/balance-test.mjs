import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GameSimulation } from '../src/game/simulation.js';
import { PLANT_DEFS, GUARDIAN_HP_FLOOR, MAX_BUGS } from '../src/game/config.js';

// Same 32 seeds for every profile; no changes to the shipped tuning values.
function randomFor(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let n = Math.imul(seed ^ seed >>> 15, 1 | seed);
    n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

const originalRandom = Math.random;
const results = [];
try {
  for (const profile of [{ name: 'idle', delay: Infinity }, { name: 'slow', delay: 2.4 }, { name: 'regular', delay: 1 }]) {
    const runs = [];
    for (let seed = 1; seed <= 32; seed++) {
      Math.random = randomFor(seed);
      const sim = new GameSimulation();
      sim.start();
      let reaction = 0, frames = 0, guardians = 0;
      const targets = new Set();
      let lowerLandings = 0, spawns = 0;
      while (sim.mode === 'playing' && frames++ < 3605) {
        reaction -= 1 / 60;
        if (profile.delay !== Infinity && reaction <= 0) {
          const ground = sim.bugs.filter(b => b.state !== 'fall' && !b.dead);
          ground.sort((a, b) => Math.hypot(a.x - sim.chicken.x, a.z - sim.chicken.z) - Math.hypot(b.x - sim.chicken.x, b.z - sim.chicken.z));
          if (ground[0]) sim.setTarget(ground[0].x, ground[0].z);
          reaction = profile.delay;
          if (sim.fury >= 100 && sim.bugs.length >= 6) sim.activateFury();
        }
        sim.update(1 / 60);
        assert.ok(sim.bugs.length <= MAX_BUGS);
        assert.ok(sim.alivePlants().length >= 1, `all plants lost: ${profile.name}/${seed}`);
        for (const ev of sim.takeEvents()) {
          if (ev.type === 'spawn') {
            targets.add(ev.bug.targetPlant);
            lowerLandings += Number(ev.bug.landZ > 3);
            spawns++;
          }
          if (ev.type === 'guardian') guardians++;
        }
      }
      assert.equal(sim.mode, 'result');
      assert.equal(sim.timeLeft, 0);
      assert.ok(frames >= 3600 && frames <= 3602, `duration ${frames}`);
      assert.equal(targets.size, PLANT_DEFS.length, `target coverage ${profile.name}/${seed}`);
      assert.ok(lowerLandings >= 5, `missing foreground invasion ${profile.name}/${seed}`);
      assert.ok(sim.plants.filter(p => p.alive).every(p => p.growth === 1 && p.stage === 3));
      if (profile.name === 'idle') {
        assert.equal(sim.lastResult.rank, 'C');
        assert.equal(guardians, 1);
        assert.ok(sim.plants.some(p => p.guardian && p.hp >= GUARDIAN_HP_FLOOR && p.form === 'healthy'));
      }
      runs.push({ seed, alive: sim.lastResult.plantsAlive, score: sim.score, guardians, lowerLandings, spawns });
    }
    const avgAlive = runs.reduce((n, r) => n + r.alive, 0) / runs.length;
    if (profile.name === 'slow') assert.ok(avgAlive >= 3, `slow player average ${avgAlive}`);
    if (profile.name === 'regular') assert.ok(avgAlive >= 4, `regular player average ${avgAlive}`);
    const result = {
      profile: profile.name, games: runs.length,
      minAlive: Math.min(...runs.map(r => r.alive)), maxAlive: Math.max(...runs.map(r => r.alive)),
      avgAlive: +avgAlive.toFixed(2), guardianGames: runs.filter(r => r.guardians).length,
      foregroundSpawnRate: +(runs.reduce((n, r) => n + r.lowerLandings, 0) / runs.reduce((n, r) => n + r.spawns, 0)).toFixed(3),
      runs,
    };
    results.push(result);
    console.log(JSON.stringify({ ...result, runs: undefined }));
  }
  // Six insects leaving a withered target must distribute across the four survivors.
  Math.random = randomFor(123);
  const sim = new GameSimulation(); sim.start();
  for (let i = 0; i < 6; i++) { const b = sim.spawnBug('aphid'); b.targetPlant = 0; b.state = 'bite'; }
  sim.damagePlant(0, 1000);
  const counts = sim.plants.slice(1).map(p => sim.bugs.filter(b => b.targetPlant === p.index).length);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, JSON.stringify(counts));
  assert.ok(sim.bugs.every(b => b.state === 'seek'));
  fs.mkdirSync('tests/results', { recursive: true });
  fs.writeFileSync('tests/results/balance.json', JSON.stringify({ seedCount: 32, results, retargetCounts: counts }, null, 2));
  console.log('BALANCE RESULT: 96 full-length games and retarget distribution passed');
} finally {
  Math.random = originalRandom;
}
