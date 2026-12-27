import { chromium } from 'playwright-core';
const BASE = process.argv[2] || 'http://127.0.0.1:5180';
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await ctx.addInitScript(() => { window.__GAISHI_NO_AUTO_QUALITY__ = true; });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
const D = (fn, arg) => page.evaluate(fn, arg);
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByTestId('start-button').click();
await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
await D(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); d.setTime(20); });
await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3);
await page.waitForTimeout(350);
await page.screenshot({ path: 'tools/out/90-polish-idle.png' });
// moving
await page.keyboard.down('ArrowRight'); await page.waitForTimeout(280); await page.screenshot({ path: 'tools/out/91-polish-moving.png' }); await page.keyboard.up('ArrowRight');
// fury ready
await D(() => window.__GAISHI_DEBUG__.forceFury());
await page.waitForFunction(() => document.querySelector('[data-testid=fury-button]').classList.contains('ready'));
await page.waitForTimeout(450);
await page.screenshot({ path: 'tools/out/92-polish-fury-ready.png' });
await D(() => { const d = window.__GAISHI_DEBUG__; d.addFury(-100); d.clearBugs(); });
// showcase bugs + elite
for (const t of ['aphid','beetle','locust','moth','aphid']) await page.evaluate((ty) => window.__GAISHI_DEBUG__.spawnBug(ty), t);
await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().bugs.filter(b => b.state !== 'fall').length >= 3, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(60);
await page.screenshot({ path: 'tools/out/95-polish-seeking.png' });
await page.evaluate((ty) => window.__GAISHI_DEBUG__.spawnBug(ty), 'king');
await page.waitForFunction(() => { const s = window.__GAISHI_DEBUG__.getState(); return s.bugs.some(b => b.type === 'king' && b.state !== 'fall') && s.bugs.filter(b => b.state !== 'fall').length >= 4; }, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(450);
await page.screenshot({ path: 'tools/out/93-polish-bugs.png' });
const kingInfo = await D(() => {
  const d = window.__GAISHI_DEBUG__; const s = d.getState();
  const king = s.bugs.find(b => b.type === 'king');
  const el = document.getElementById('elite-status');
  return { king: king && { x: +king.x.toFixed(2), z: +king.z.toFixed(2), hp: king.hp, state: king.state }, hidden: el.hidden, pips: [...el.querySelectorAll('i')].filter(i => i.classList.contains('on')).length, bounds: (() => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; })(), bugs: s.bugs.map(b => [b.type, b.state, +b.x.toFixed(1), +b.z.toFixed(1)]) };
});
console.log('KING', JSON.stringify(kingInfo));
// peck pose: try capture right as pecking
const firstBug = await D(() => { const s = window.__GAISHI_DEBUG__.getState(); const b = s.bugs.find(b => b.state !== 'fall'); return b ? { x: b.x, z: b.z } : null; });
if (firstBug) {
  const p = await D(({x,z}) => window.__GAISHI_DEBUG__.project(x, z), firstBug);
  const box = await page.locator('#scene').boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.55);
  await page.mouse.down();
  // chase nearest bug briefly and screenshot quickly when pecking
  for (let i = 0; i < 30; i++) {
    const info = await D(() => { const d = window.__GAISHI_DEBUG__; const s = d.getState(); const b = s.bugs.filter(b => b.state !== 'fall')[0]; if (!b) return { pecking: s.chicken.pecking }; const p = d.project(b.x, b.z); return { pecking: s.chicken.pecking, p: { x: p.x, y: p.y } }; });
    if (info.p) await page.mouse.move(info.p.x, info.p.y);
    if (info.pecking) { await page.screenshot({ path: 'tools/out/94-polish-peck.png' }); break; }
    await page.waitForTimeout(25);
  }
  await page.mouse.up();
}
console.log('ERRS', errs);
await browser.close();
