import { chromium } from 'playwright-core';
import path from 'node:path';
const BASE = process.argv[2] || 'http://127.0.0.1:5180';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await ctx.addInitScript(() => { window.__GAISHI_NO_AUTO_QUALITY__ = true; });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
const D = (fn) => page.evaluate(fn);
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.screenshot({ path: 'tools/out/70-v2-menu.png' });
await page.getByTestId('start-button').click();
await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
await page.waitForTimeout(450);
await page.screenshot({ path: 'tools/out/71-v2-stage0-sprout.png' });
// stage2 含苞
await D(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); d.setTime(33.0); });
await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 2);
await page.waitForTimeout(450);
await page.screenshot({ path: 'tools/out/72-v2-stage2-bud.png' });
// stage3 mixed forms clean
await D(() => { const d = window.__GAISHI_DEBUG__; d.setTime(20.0); });
await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3);
await page.waitForTimeout(300);
await D(() => { const d = window.__GAISHI_DEBUG__; d.setPlantHp(0, 90); d.setPlantHp(1, 65); d.setPlantHp(2, 35); });
await page.waitForTimeout(450);
await page.screenshot({ path: 'tools/out/73-v2-forms-mixed.png' });
// withered
await D(() => { const d = window.__GAISHI_DEBUG__; d.setPlantHp(0, 90); d.setPlantHp(1, 65); d.setPlantHp(2, 0); });
await page.waitForTimeout(450);
await page.screenshot({ path: 'tools/out/74-v2-forms-withered.png' });
// showcase bugs + radiant plants
await D(() => window.__GAISHI_DEBUG__.restart());
await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
await D(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); d.setTime(21.0); });
await page.waitForTimeout(350);
for (const t of ['aphid','beetle','locust','moth','aphid','beetle','aphid']) await page.evaluate((ty) => window.__GAISHI_DEBUG__.spawnBug(ty), t);
await page.waitForFunction(() => { const s = window.__GAISHI_DEBUG__.getState(); return s.bugs.filter(b => b.state !== 'fall').length >= 6; }, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(200);
await page.screenshot({ path: 'tools/out/75-v2-showcase-bugs.png' });
// landing markers
await D(() => window.__GAISHI_DEBUG__.restart());
await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
await D(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); d.setTime(38.5); });
await page.waitForTimeout(200);
for (const t of ['aphid','beetle','locust','moth','aphid','beetle','aphid','aphid']) await page.evaluate((ty) => window.__GAISHI_DEBUG__.spawnBug(ty), t);
await page.waitForTimeout(160);
await page.screenshot({ path: 'tools/out/76-v2-landing-markers.png' });
// results
await D(() => { const d = window.__GAISHI_DEBUG__; d.clearBugs(); d.setPlantHp(0, 90); d.setPlantHp(1, 62); d.setPlantHp(2, 30); d.setTime(0.04); });
await page.waitForFunction(() => document.getElementById('app').dataset.state === 'result');
await page.waitForTimeout(500);
await page.screenshot({ path: 'tools/out/77-v2-result-mixed.png' });
await page.getByTestId('restart-button').click();
await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
await D(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); d.setTime(17.8); });
await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3);
await page.waitForTimeout(250);
await D(() => { const d = window.__GAISHI_DEBUG__; d.setPlantHp(0, 95); d.setPlantHp(1, 92); d.setPlantHp(2, 88); d.setTime(0.04); });
await page.waitForFunction(() => document.getElementById('app').dataset.state === 'result');
await page.waitForTimeout(500);
await page.screenshot({ path: 'tools/out/78-v2-result-perfect.png' });
console.log('errs', errs);
await browser.close();
