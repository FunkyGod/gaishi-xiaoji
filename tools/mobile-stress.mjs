import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:5180';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const errs = [];
async function mk(w, h, mobile = true) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  return { ctx, page };
}
const { ctx, page } = await mk(320, 568);
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const menu = await page.evaluate(() => {
  const r = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), right: Math.round(b.right), bottom: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
  return { state: document.getElementById('app').dataset.state, title: r('.game-title'), startBtn: r('[data-testid=start-button]'), sound: r('[data-testid=sound-button]'), best: r('.best-pill'), howtoVisible: !!document.querySelector('.howto')?.offsetParent, overflowX: document.documentElement.scrollWidth > innerWidth, overflowY: document.documentElement.scrollHeight > innerHeight };
});
console.log('320x568 MENU', JSON.stringify(menu));
await page.screenshot({ path: 'tools/out/80-320x568-menu.png' });
await page.getByTestId('start-button').click();
await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); d.setTime(18.2); });
await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3);
await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.setPlantHp(0, 90); d.setPlantHp(1, 60); d.setPlantHp(2, 0); });
await page.waitForTimeout(400);
const play = await page.evaluate(() => {
  const bars = [...document.querySelectorAll('.plant-bar')].map(b => { const r = b.getBoundingClientRect(); const head = b.querySelector('.plant-bar-head'); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), headOverflow: head.scrollWidth > head.clientWidth + 1, label: b.dataset.label, hp: b.querySelector('.plant-hp-text').textContent }; });
  const fury = document.querySelector('[data-testid=fury-button]').getBoundingClientRect();
  const topbar = document.querySelector('.topbar').getBoundingClientRect();
  let overlap = false, furyOverlap = false, off = false;
  for (let i = 0; i < bars.length; i++) { if (bars[i].l < 0 || bars[i].r > innerWidth) off = true; if (bars[i].t < topbar.bottom) off = true; for (let j = i + 1; j < bars.length; j++) if (!(bars[i].r <= bars[j].l || bars[j].r <= bars[i].l || bars[i].b <= bars[j].t || bars[j].b <= bars[i].t)) overlap = true; if (!(bars[i].r <= fury.left || fury.right <= bars[i].l || bars[i].b <= fury.top || fury.bottom <= bars[i].t)) furyOverlap = true; }
  return { bars, overlap, furyOverlap, off, overflowX: document.documentElement.scrollWidth > innerWidth, overflowY: document.documentElement.scrollHeight > innerHeight };
});
console.log('320x568 PLAY', JSON.stringify(play));
await page.screenshot({ path: 'tools/out/81-320x568-play.png' });
await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.05));
await page.waitForFunction(() => document.getElementById('app').dataset.state === 'result');
await page.waitForTimeout(450);
const res = await page.evaluate(() => {
  const c = document.querySelector('.result-card').getBoundingClientRect();
  const btn = document.querySelector('[data-testid=restart-button]').getBoundingClientRect();
  const ov = document.querySelector('.result-screen') || document.querySelector('#result-screen');
  return { card: { top: Math.round(c.top), bottom: Math.round(c.bottom), h: Math.round(c.height) }, restart: { top: Math.round(btn.top), bottom: Math.round(btn.bottom) }, scrollable: ov.scrollHeight > ov.clientHeight + 2, btnVisible: btn.top >= 0 && btn.bottom <= innerHeight, overflowX: document.documentElement.scrollWidth > innerWidth, overflowY: document.documentElement.scrollHeight > innerHeight };
});
console.log('320x568 RESULT', JSON.stringify(res));
await page.screenshot({ path: 'tools/out/82-320x568-result.png' });
await ctx.close();

// 4x CPU throttle + adaptive quality check
const { ctx: c2, page: p2 } = await mk(390, 844);
const cdp = await c2.newCDPSession(p2);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await p2.goto(BASE, { waitUntil: 'networkidle' });
await p2.getByTestId('start-button').click();
await p2.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
await p2.waitForTimeout(500);
const before = await p2.evaluate(() => ({ cw: document.getElementById('scene').width, ch: document.getElementById('scene').height, dpr: devicePixelRatio, state: document.getElementById('app').dataset.state, t: window.__GAISHI_DEBUG__.getState().timeLeft }));
await p2.waitForTimeout(7000);
const after = await p2.evaluate(() => ({ cw: document.getElementById('scene').width, ch: document.getElementById('scene').height, dpr: devicePixelRatio, state: document.getElementById('app').dataset.state, t: window.__GAISHI_DEBUG__.getState().timeLeft, mode: window.__GAISHI_DEBUG__.getState().mode }));
console.log('THROTTLE before', before, 'after7s', after);
// drag test under throttle
const box = await p2.locator('#scene').boundingBox();
const target = await p2.evaluate(() => window.__GAISHI_DEBUG__.project(1.4, 2.2));
await p2.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.65);
await p2.mouse.down();
await p2.mouse.move(target.x, target.y, { steps: 6 });
await p2.waitForTimeout(500);
await p2.mouse.up();
const drag = await p2.evaluate(() => { const s = window.__GAISHI_DEBUG__.getState(); return { tx: +s.chicken.tx.toFixed(2), tz: +s.chicken.tz.toFixed(2), x: +s.chicken.x.toFixed(2), z: +s.chicken.z.toFixed(2), mode: s.mode }; });
console.log('THROTTLE drag', JSON.stringify(drag));
await c2.close();
console.log('ERRS', errs);
await browser.close();
