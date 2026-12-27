import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { PLANT_DEFS } from '../src/game/config.js';

const base = process.argv[2] || 'http://127.0.0.1:4180';
const out = 'tests/screenshots/v23';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [], results = [];
function watch(page) {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
}
async function geometry(page) {
  return page.evaluate(() => {
    const rect = el => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
    const bars = [...document.querySelectorAll('.plant-bar')].map(rect);
    const intersects = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    const fury = rect(document.getElementById('fury-button'));
    return {
      bars, overlap: bars.some((a, i) => bars.slice(i + 1).some(b => intersects(a, b))),
      buttonOverlap: bars.some(b => intersects(b, fury)),
      offscreen: bars.some(b => b.l < 0 || b.r > innerWidth || b.t < 64 || b.b > innerHeight),
      overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
    };
  });
}
try {
  for (const [width, height] of [[390, 844], [360, 800], [360, 640], [320, 568]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const page = await context.newPage(); watch(page);
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByTestId('start-button').tap();
    await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
    await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); });
    const locations = await page.evaluate(defs => defs.map(p => window.__GAISHI_DEBUG__.project(p.x, p.z)), PLANT_DEFS);
    assert.ok(locations.slice(3).every(p => p.y > height * 0.55 && p.y < height * 0.82), JSON.stringify(locations));
    const seedling = await geometry(page);
    assert.equal(seedling.bars.length, 5);
    assert.ok(!seedling.overlap && !seedling.buttonOverlap && !seedling.offscreen && !seedling.overflow, JSON.stringify(seedling));

    const cdp = await context.newCDPSession(page);
    for (const [x, z] of [[-2.5, -1.5], [2.5, -1.5], [-2.5, 5.9], [2.5, 5.9]]) {
      const p = await page.evaluate(([x, z]) => window.__GAISHI_DEBUG__.project(x, z + 0.46), [x, z]);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForFunction(([x, z]) => { const c = window.__GAISHI_DEBUG__.getState().chicken; return Math.hypot(c.x - x, c.z - z) < 0.12; }, [x, z], { timeout: 6000 });
    }
    // All five plants, including the two new species, expose every growth stage.
    for (const [time, stage] of [[51.7, 1], [37.7, 2], [19, 3]]) {
      await page.evaluate(t => window.__GAISHI_DEBUG__.setTime(t), time);
      await page.waitForFunction(stage => [...document.querySelectorAll('.plant-bar')].every(b => Number(b.dataset.stage) === stage), stage);
      await page.waitForTimeout(180);
      const g = await geometry(page);
      assert.ok(!g.overlap && !g.buttonOverlap && !g.offscreen && !g.overflow, JSON.stringify({ stage, g }));
    }
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${out}/${width}x${height}-garden.png` });
    await page.evaluate(() => {
      const d = window.__GAISHI_DEBUG__;
      [90, 70, 35, 0, 60].forEach((hp, i) => d.setPlantHp(i, hp));
    });
    await page.waitForTimeout(200);
    const mixedLayout = await geometry(page);
    assert.ok(!mixedLayout.overlap && !mixedLayout.buttonOverlap && !mixedLayout.offscreen && !mixedLayout.overflow, JSON.stringify(mixedLayout));
    assert.ok(mixedLayout.bars.slice(3).every(b => b.t > Math.min(mixedLayout.bars[0].t, mixedLayout.bars[1].t) + 55), JSON.stringify(mixedLayout));
    await page.screenshot({ path: `${out}/${width}x${height}-mixed.png` });
    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.01));
    await page.waitForFunction(() => document.getElementById('app').dataset.state === 'result');
    await page.waitForTimeout(400);
    const result = await page.evaluate(() => {
      const q = s => document.querySelector(s);
      const rect = q('.result-card').getBoundingClientRect();
      const home = q('[data-testid=home-button]').getBoundingClientRect();
      return {
        alive: q('#result-alive').textContent,
        counts: [...document.querySelectorAll('.growth-count b')].map(e => Number(e.textContent)),
        forms: [...document.querySelectorAll('.result-plant-state')].map(e => e.textContent),
        card: { top: rect.top, bottom: rect.bottom }, homeBottom: home.bottom,
        textFits: [...document.querySelectorAll('.result-plant')].every(e => e.scrollWidth <= e.clientWidth + 1),
        overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
      };
    });
    assert.equal(result.alive, '4/5');
    assert.deepEqual(result.counts, [1, 2, 1, 1]);
    assert.deepEqual(result.forms, ['华彩盛放', '茁壮成长', '带伤坚持', '枯萎了', '茁壮成长']);
    assert.ok(result.card.top >= 0 && result.card.bottom <= height && result.homeBottom <= height && result.textFits && !result.overflow, JSON.stringify(result));
    await page.screenshot({ path: `${out}/${width}x${height}-result.png` });
    results.push({ width, height, locations, seedling, result });
    console.log(`PORTRAIT ${width}x${height}: five plants, four touch targets, growth, result passed`);
    await context.close();
  }

  // A complete natural countdown with no time jumps, no frozen spawns and no input.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage(); watch(page);
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByTestId('start-button').tap();
  const started = Date.now();
  console.log('NATURAL COUNTDOWN: running 60 seconds without player input');
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'result', null, { timeout: 150000 });
  const natural = await page.evaluate(() => ({ state: window.__GAISHI_DEBUG__.getState(), aliveText: document.getElementById('result-alive').textContent, sub: document.getElementById('result-sub').textContent }));
  assert.equal(natural.state.timeLeft, 0);
  assert.ok(natural.state.lastResult.plantsAlive >= 1);
  assert.ok(natural.state.lastResult.plants.some(p => p.guardian && p.alive && p.growth === 1 && p.stage === 3 && p.form === 'healthy'));
  assert.ok(natural.sub.includes('根脉守护'));
  assert.ok(Date.now() - started >= 59000);
  await page.screenshot({ path: `${out}/natural-60s-result.png` });
  assert.deepEqual(errors, []);
  fs.writeFileSync('tests/results/portrait.json', JSON.stringify({ base, results, natural, errors }, null, 2));
  console.log(`PORTRAIT RESULT: 4 viewports and natural 60s countdown passed (${natural.aliveText})`);
  await context.close();
} finally {
  await browser.close();
}
