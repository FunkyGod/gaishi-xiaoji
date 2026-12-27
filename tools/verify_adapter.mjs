// 无头手机竖屏适配包验收：node tools/verify_adapter.mjs <dir> [label]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.resolve(process.argv[2]);
const label = process.argv[3] || path.basename(dir);
const port = 4300 + Math.floor(Math.random() * 200);
const base = `http://127.0.0.1:${port}/`;
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ['tools/serve.mjs', dir, String(port)], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { const r = await fetch(base); if (r.ok) break; } catch {} await sleep(100); }
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;
try {
  for (const [w, h] of [[390, 844], [320, 568]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [], external = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__GAISHI_DEBUG__ && window.__GAISHI_DEBUG__.getState().mode === 'menu', null, { timeout: 15000 });
    await sleep(600);
    await page.getByTestId('start-button').tap();
    await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'playing');
    await sleep(700);
    const cdp = await ctx.newCDPSession(page);
    const p = await page.evaluate(() => window.__GAISHI_DEBUG__.project(-1.0, 1.0));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x + 20, y: p.y + 12, id: 1 }] });
    await sleep(300);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const moved = await page.evaluate(() => window.__GAISHI_DEBUG__.getState().chicken);
    if (!(moved.x > -2.6 && moved.x < 2.6)) throw new Error('touch move failed ' + JSON.stringify(moved));
    await page.getByTestId('pause-button').tap();
    await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'paused');
    await page.getByTestId('resume-button').tap();
    await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'playing');
    await page.evaluate(() => { window.__GAISHI_DEBUG__.addFury(100); });
    await sleep(200);
    await page.getByTestId('fury-button').tap();
    await sleep(300);
    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.02));
    await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'result', null, { timeout: 15000 });
    await sleep(400);
    await page.getByTestId('restart-button').tap();
    await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'playing');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight);
    if (overflow) errors.push('page overflow');
    if (external.length) errors.push('external requests: ' + external.join(','));
    console.log(`${label} ${w}x${h}: ${errors.length ? 'FAIL ' + JSON.stringify(errors) : 'PASS'}`);
    if (errors.length) failed = true;
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
