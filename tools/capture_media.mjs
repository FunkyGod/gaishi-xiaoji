// 真实实机截图 + 实机玩法录屏 + 宣传图底图
import { chromium } from 'playwright-core';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.MEDIA_PORT || 4274);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const FFMPEG = process.env.FFMPEG_PATH || (() => {
  try { return execFileSync('python', ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())']).toString().trim(); } catch { return 'ffmpeg'; }
})();
const OUT = path.join(ROOT, 'publish', 'materials');
const SHOTS = path.join(OUT, 'shots');
const PROMO = path.join(OUT, 'promo-base');
const TMP = path.join(ROOT, '.tmp', 'video-frames');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PROMO, { recursive: true });
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['tools/serve.mjs', 'dist', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 60; i += 1) { try { const r = await fetch(BASE); if (r.ok) break; } catch {} await sleep(100); }

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await context.newPage();
page.setDefaultTimeout(12000);
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const shot = async (name) => {
  await sleep(220);
  const f = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: f, fullPage: false });
  console.log('shot', name, fs.statSync(f).size);
};

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__GAISHI_DEBUG__ && window.__GAISHI_DEBUG__.getState().mode === 'menu');
await sleep(600);
await shot('shot-01-menu');

// 真实触摸拖动操作辅助
const cdp = await context.newCDPSession(page);
const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
await page.getByTestId('start-button').tap();
await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'playing');
await sleep(1200);
// 持续把目标移到最近的落地虫
async function steer(ms) {
  const end = Date.now() + ms;
  let down = false;
  while (Date.now() < end) {
    const target = await page.evaluate(() => {
      const d = window.__GAISHI_DEBUG__; const s = d.getState();
      const bugs = (s.bugs || []).filter((b) => !b.dead);
      if (!bugs.length) return null;
      bugs.sort((a, b) => (a.state === 'fall' ? 1 : 0) - (b.state === 'fall' ? 1 : 0));
      const b = bugs[0];
      const p = d.project(b.x, b.z + 0.46);
      return p && p.visible ? { x: p.x, y: p.y, ready: s.fury >= 100 } : null;
    });
    if (target) {
      if (!down) { await touch('touchStart', target.x, target.y); down = true; }
      else await touch('touchMove', target.x, target.y);
    }
    await sleep(110);
  }
  if (down) await touch('touchEnd');
}
await steer(3200);
await shot('shot-02-gameplay');
await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.setTime(22); });
await steer(2500);
await shot('shot-03-plants');
await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; [92, 68, 38, 0, 74].forEach((hp, i) => d.setPlantHp(i, hp)); d.addFury(100); });
await sleep(500);
await shot('shot-04-forms');
await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.addFury(100); });
await sleep(200);
const furyBox = await page.getByTestId('fury-button').boundingBox();
await touch('touchStart', furyBox.x + furyBox.width / 2, furyBox.y + furyBox.height / 2);
await touch('touchEnd');
await sleep(350);
await shot('shot-05-fury');
await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.02));
await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'result');
await sleep(700);
await shot('shot-06-result');

// ---- 实机录屏：连续核心玩法（不进菜单/结算）----
const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page2 = await ctx2.newPage();
page2.on('console', (m) => { if (m.type() === 'error') errors.push('video: ' + m.text()); });
page2.on('pageerror', (e) => errors.push('video pageerror: ' + e.message));
await page2.goto(BASE, { waitUntil: 'networkidle' });
await page2.evaluate(() => localStorage.clear());
await page2.reload({ waitUntil: 'networkidle' });
await page2.waitForFunction(() => window.__GAISHI_DEBUG__ && window.__GAISHI_DEBUG__.getState().mode === 'menu');
await page2.getByTestId('start-button').tap();
await page2.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'playing');
await sleep(700);
const cdp2 = await ctx2.newCDPSession(page2);
const frames = [];
cdp2.on('Page.screencastFrame', (p) => { frames.push({ ts: p.metadata.timestamp, data: p.data }); cdp2.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {}); });
await cdp2.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
const t0 = Date.now();
let down = false;
const touch2 = async (type, x, y) => cdp2.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
while (Date.now() - t0 < 26000) {
  const s = await page2.evaluate(() => {
    const d = window.__GAISHI_DEBUG__; const st = d.getState();
    const bugs = (st.bugs || []).filter((b) => !b.dead);
    bugs.sort((a, b) => (a.state === 'fall' ? 1 : 0) - (b.state === 'fall' ? 1 : 0));
    let p = null;
    if (bugs.length) { const q = d.project(bugs[0].x, bugs[0].z + 0.46); if (q && q.visible) p = { x: q.x, y: q.y }; }
    return { p, fury: st.fury, mode: st.mode, time: st.timeLeft };
  });
  if (s.mode !== 'playing' || s.time < 28) break;
  if (s.fury >= 100) {
    if (down) { await touch2('touchEnd'); down = false; }
    const box = await page2.getByTestId('fury-button').boundingBox();
    await touch2('touchStart', box.x + box.width / 2, box.y + box.height / 2);
    await touch2('touchEnd');
    await sleep(240);
    continue;
  }
  if (s.p) {
    if (!down) { await touch2('touchStart', s.p.x, s.p.y); down = true; }
    else await touch2('touchMove', s.p.x, s.p.y);
  }
  await sleep(100);
}
if (down) await touch2('touchEnd');
await cdp2.send('Page.stopScreencast').catch(() => {});
const videoSpan = (Date.now() - t0) / 1000;
console.log('recorded frames', frames.length, 'span', videoSpan.toFixed(1) + 's');
await ctx2.close();

// 编码录屏 780x1688 30fps H.264
const list = [];
for (let i = 0; i < frames.length; i += 1) {
  const name = `f-${String(i).padStart(5, '0')}.jpg`;
  fs.writeFileSync(path.join(TMP, name), Buffer.from(frames[i].data, 'base64'));
  const nextTs = i + 1 < frames.length ? frames[i + 1].ts : frames[i].ts + 0.04;
  const dur = Math.max(0.02, Math.min(0.6, nextTs - frames[i].ts));
  list.push(`file '${name}'`, `duration ${dur.toFixed(4)}`);
}
list.push(`file 'f-${String(frames.length - 1).padStart(5, '0')}.jpg'`);
fs.writeFileSync(path.join(TMP, 'list.txt'), list.join('\n'));
const OUT_MP4 = path.join(OUT, 'gameplay-demo.mp4');
execFileSync(FFMPEG, ['-y', '-f', 'concat', '-safe', '0', '-i', path.join(TMP, 'list.txt'), '-vf', 'fps=30,scale=780:1688:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-movflags', '+faststart', '-an', OUT_MP4], { stdio: 'inherit' });
console.log('video', OUT_MP4, fs.statSync(OUT_MP4).size, 'B');

// ---- 宣传图底图：横版 1920x1080 / 方图 1440x1440（真实游戏画面，无 UI）----
async function promoBase(w, h, name, setup) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const p = await c.newPage();
  await p.goto(BASE, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => window.__GAISHI_DEBUG__ && window.__GAISHI_DEBUG__.getState().mode === 'menu');
  await p.evaluate(() => {
    const st = document.createElement('style');
    st.textContent = '#app > *:not(#scene){display:none!important} html,body,#app{background:#163e36!important;overflow:hidden!important} #scene{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;display:block!important}';
    document.head.appendChild(st);
  });
  await p.getByTestId('start-button').evaluate((el) => el.click());
  await p.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'playing');
  await p.evaluate(() => window.__GAISHI_DEBUG__.freezeSpawns());
  await sleep(400);
  await p.evaluate(setup);
  await sleep(1800);
  const f = path.join(PROMO, `${name}.png`);
  await p.screenshot({ path: f, fullPage: false });
  console.log('promo', name, w, h, fs.statSync(f).size);
  await c.close();
}
await promoBase(1920, 1080, 'wide', () => {
  const d = window.__GAISHI_DEBUG__;
  d.setTime(26); d.setPlantHp(0, 100); d.setPlantHp(1, 86); d.setPlantHp(2, 100); d.setPlantHp(3, 70); d.setPlantHp(4, 100);
  d.spawnBug('aphid'); d.spawnBug('beetle'); d.spawnBug('locust'); d.spawnBug('moth'); d.spawnBug('king');
  d.setTarget(0.9, 0.4);
});
await promoBase(1440, 1440, 'square', () => {
  const d = window.__GAISHI_DEBUG__;
  d.setTime(26); d.setPlantHp(0, 100); d.setPlantHp(1, 90); d.setPlantHp(2, 100); d.setPlantHp(3, 72); d.setPlantHp(4, 100);
  d.spawnBug('aphid'); d.spawnBug('beetle'); d.spawnBug('moth'); d.spawnBug('king');
  d.setTarget(0.4, 0.8);
});

fs.writeFileSync(path.join(OUT, 'capture-log.json'), JSON.stringify({ at: new Date().toISOString(), errors, frames: frames.length, videoSpan }, null, 2));
console.log('errors', JSON.stringify(errors));
await context.close();
await browser.close();
server.kill();
