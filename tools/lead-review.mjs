// Lead visual/functional review harness. Usage: node tools/lead-review.mjs [url]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] || process.env.BASE_URL || 'http://127.0.0.1:5174';
const OUT = path.resolve('tools/out');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

async function makePage(width, height) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`[${width}x${height}] ${msg.text()}`);
  });
  page.on('pageerror', (err) => pageErrors.push(`[${width}x${height}] ${err.message}`));
  page.on('requestfailed', (req) => failedRequests.push(`[${width}x${height}] ${req.url()} ${req.failure()?.errorText}`));
  page.on('response', (res) => {
    if (res.status() >= 400) failedRequests.push(`[${width}x${height}] ${res.status()} ${res.url()}`);
  });
  return { ctx, page };
}

const { ctx, page } = await makePage(390, 844);
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(OUT, '01-menu-390.png') });

const menuMetrics = await page.evaluate(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  };
  return {
    state: document.getElementById('app')?.dataset.state,
    start: pick('[data-testid=start-screen]'),
    startBtn: pick('[data-testid=start-button]'),
    title: pick('.game-title'),
    howto: pick('.howto'),
    keyArt: (() => { const i = document.getElementById('key-art'); return { w: i.naturalWidth, h: i.naturalHeight, complete: i.complete }; })(),
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
    overflowY: document.documentElement.scrollHeight > window.innerHeight,
  };
});
console.log('MENU', JSON.stringify(menuMetrics));

await page.getByTestId('start-button').click();
await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing');
await page.waitForTimeout(1600);
await page.screenshot({ path: path.join(OUT, '02-play-start-390.png') });

// spawn a bug near chicken, wait for auto peck
await page.evaluate(() => {
  window.__GAISHI_DEBUG__.spawnBug('aphid');
});
await page.waitForTimeout(600);
const st0 = await page.evaluate(() => window.__GAISHI_DEBUG__.getState());
console.log('STATE0', JSON.stringify({ mode: st0.mode, time: st0.timeLeft, bugs: st0.bugs, chicken: st0.chicken, score: st0.score }));

// drag via mouse to field center-lower and hold
const box = await page.locator('#scene').boundingBox();
await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.68);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.58, { steps: 10 });
await page.waitForTimeout(450);
await page.mouse.up();
const st1 = await page.evaluate(() => window.__GAISHI_DEBUG__.getState());
console.log('STATE1', JSON.stringify({ mode: st1.mode, time: st1.timeLeft, bugs: st1.bugs, chicken: st1.chicken, score: st1.score, kills: st1.kills, fury: st1.fury }));
await page.screenshot({ path: path.join(OUT, '03-play-mid-390.png') });

// force fury and click
await page.evaluate(() => window.__GAISHI_DEBUG__.forceFury());
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(OUT, '04-fury-ready-390.png') });
await page.getByTestId('fury-button').click();
await page.waitForTimeout(180);
await page.screenshot({ path: path.join(OUT, '05-fury-active-390.png') });
await page.waitForTimeout(800);
const st2 = await page.evaluate(() => window.__GAISHI_DEBUG__.getState());
console.log('STATE2', JSON.stringify({ mode: st2.mode, time: st2.timeLeft, bugs: st2.bugs.length, score: st2.score, kills: st2.kills, fury: st2.fury, combo: st2.combo }));

// pause
await page.getByTestId('pause-button').click();
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(OUT, '06-pause-390.png') });
const st3 = await page.evaluate(() => window.__GAISHI_DEBUG__.getState());
await page.waitForTimeout(500);
const st4 = await page.evaluate(() => window.__GAISHI_DEBUG__.getState());
console.log('PAUSE_FREEZE', st3.timeLeft, st4.timeLeft, await page.locator('#app').getAttribute('data-state'));
await page.getByTestId('resume-button').click();
await page.waitForTimeout(200);

// finish
await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.12));
await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'result', { timeout: 5000 });
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(OUT, '07-result-390.png') });
const resultMetrics = await page.evaluate(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  };
  return {
    state: document.getElementById('app')?.dataset.state,
    score: document.querySelector('[data-testid=result-score]')?.textContent,
    rank: document.querySelector('[data-testid=result-rank]')?.textContent,
    card: pick('.result-card'),
    restart: pick('[data-testid=restart-button]'),
    overflow: document.querySelector('.result-card').scrollHeight > document.querySelector('.result-card').clientHeight,
  };
});
console.log('RESULT', JSON.stringify(resultMetrics));

// restart
await page.getByTestId('restart-button').click();
await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing');
await page.waitForTimeout(400);
const st5 = await page.evaluate(() => window.__GAISHI_DEBUG__.getState());
console.log('RESTART', JSON.stringify({ mode: st5.mode, time: st5.timeLeft, score: st5.score, kills: st5.kills, bugs: st5.bugs.length, plants: st5.plants }));

// 360x800 check
const { ctx: ctx2, page: page2 } = await makePage(360, 800);
await page2.goto(BASE, { waitUntil: 'networkidle' });
await page2.waitForTimeout(900);
await page2.screenshot({ path: path.join(OUT, '08-menu-360.png') });
const menu360 = await page2.evaluate(() => {
  const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), bottom: Math.round(b.bottom), right: Math.round(b.right) }; };
  return { startBtn: r('[data-testid=start-button]'), howto: r('.howto'), title: r('.game-title'), overflowX: document.documentElement.scrollWidth > window.innerWidth, overflowY: document.documentElement.scrollHeight > window.innerHeight };
});
console.log('MENU360', JSON.stringify(menu360));
await page2.getByTestId('start-button').click();
await page2.waitForTimeout(700);
await page2.screenshot({ path: path.join(OUT, '09-play-360.png') });
const play360 = await page2.evaluate(() => {
  const ids = ['timer-pill', 'fury-button'];
  const out = {};
  for (const id of ids) { const el = document.getElementById(id); const b = el.getBoundingClientRect(); out[id] = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; }
  out.overflowX = document.documentElement.scrollWidth > window.innerWidth;
  out.overflowY = document.documentElement.scrollHeight > window.innerHeight;
  out.bars = [...document.querySelectorAll('.plant-bar')].map(el => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) }; });
  return out;
});
console.log('PLAY360', JSON.stringify(play360));

console.log('ERRORS', JSON.stringify({ consoleErrors, pageErrors, failedRequests }, null, 2));
await browser.close();
