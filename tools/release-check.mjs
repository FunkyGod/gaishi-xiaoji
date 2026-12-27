import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const base = process.argv[2] || 'http://127.0.0.1:4180';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const checks = [], errors = [];
function pass(name, detail) { checks.push({ name, detail }); console.log(`PASS ${name} ${JSON.stringify(detail ?? '')}`); }
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
try {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByTestId('start-button').tap();
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');

  const memory = [];
  for (let round = 0; round < 10; round++) {
    await page.evaluate(() => {
      const d = window.__GAISHI_DEBUG__;
      d.restart(); d.freezeSpawns();
      for (let i = 0; i < 35; i++) d.spawnBug(['aphid', 'beetle', 'locust', 'moth', 'king'][i % 5]);
    });
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => window.__GAISHI_DEBUG__.getState().bugs.length), 28);
    await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.forceFury(); d.activateFury(); });
    await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().bugs.length === 0);
    await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.restart(); d.freezeSpawns(); });
    await page.waitForTimeout(200);
    memory.push(await page.evaluate(() => window.__GAISHI_DEBUG__.renderInfo()));
  }
  const warm = memory[1], last = memory.at(-1);
  assert.ok(last.geometries <= warm.geometries + 2 && last.textures <= warm.textures + 2, JSON.stringify(memory));
  pass('10 rounds: spawn cap, fury, restart and GPU resource counts', { warm, last });

  // Simulate the browser visibility event through the application's real listener.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'paused');
  const frozenTime = await page.evaluate(() => window.__GAISHI_DEBUG__.getState().timeLeft);
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.__GAISHI_DEBUG__.getState().timeLeft), frozenTime);
  await page.getByTestId('resume-button').tap();
  await page.waitForFunction(t => window.__GAISHI_DEBUG__.getState().timeLeft < t, frozenTime);
  pass('background event pauses the timer; resume continues it');

  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(250);
  assert.equal(await page.locator('#rotate-hint').isVisible(), true);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.waitForTimeout(250);
  assert.equal(await page.locator('#rotate-hint').isVisible(), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  pass('landscape guidance and return to portrait');

  // Serve the exact dist files under a nested mount, and reject escaped asset URLs.
  const nested = await context.newPage();
  const escaped = [];
  nested.on('pageerror', e => errors.push(e.message));
  nested.on('request', r => { const u = new URL(r.url()); if (u.origin === new URL(base).origin && !u.pathname.startsWith('/release-test/')) escaped.push(u.pathname); });
  await nested.route('**/release-test/**', async route => {
    let rel = new URL(route.request().url()).pathname.slice('/release-test/'.length);
    if (!rel || rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve('dist', rel);
    assert.ok(file.startsWith(path.resolve('dist') + path.sep));
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.txt': 'text/plain' }[path.extname(file)] || 'application/octet-stream';
    await route.fulfill({ status: fs.existsSync(file) ? 200 : 404, contentType: type, body: fs.existsSync(file) ? fs.readFileSync(file) : 'missing' });
  });
  await nested.goto(`${base}/release-test/`, { waitUntil: 'networkidle' });
  await nested.getByTestId('start-button').tap();
  await nested.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'playing');
  assert.deepEqual(escaped, []);
  assert.ok(await nested.evaluate(() => document.getElementById('key-art').naturalWidth > 0));
  const notice = fs.readFileSync('dist/THIRD_PARTY_NOTICES.txt', 'utf8');
  assert.ok(notice.includes('The MIT License') && notice.includes('three.js authors'));
  pass('nested deployment loads scripts, styles, art and third-party notice');
  await nested.close();

  const restricted = await browser.newContext({ viewport: { width: 360, height: 800 } });
  await restricted.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage blocked', 'SecurityError'); } });
    window.AudioContext = undefined; window.webkitAudioContext = undefined;
  });
  const fallback = await restricted.newPage();
  fallback.on('pageerror', e => errors.push(e.message));
  await fallback.goto(base, { waitUntil: 'networkidle' });
  await fallback.getByTestId('sound-button').click();
  await fallback.getByTestId('start-button').click();
  await fallback.waitForFunction(() => window.__GAISHI_DEBUG__.getState().mode === 'playing');
  pass('blocked storage and unavailable audio do not block gameplay');
  await restricted.close();

  assert.deepEqual(errors, []);
  fs.mkdirSync('tests/results', { recursive: true });
  fs.writeFileSync('tests/results/release-check.json', JSON.stringify({ base, checks, errors, memory }, null, 2));
  console.log(`RELEASE RESULT: ${checks.length} checks passed; no console or page errors`);
} finally {
  await context.close();
  await browser.close();
}
