#!/usr/bin/env node
/**
 * 《盖世小鸡 · 珍植保卫战》v2.0 真实浏览器端到端验收脚本
 *
 * 运行：
 *   node tests/e2e.mjs
 *   BASE_URL=http://127.0.0.1:5180 node tests/e2e.mjs
 *
 * 说明：
 * - 使用项目内已安装的 playwright-core + 本机 Chrome（headless）。
 * - 默认只访问 5180 端口；若未监听会尝试用
 *   `npx vite --host 127.0.0.1 --port 5180 --strictPort` 后台启动。
 *   绝不访问/关闭 5173、4174、4180 等其它端口。
 * - 所有等待均基于 waitForFunction 轮询 __GAISHI_DEBUG__.getState() / DOM，带宽裕超时。
 * - 截图输出到 tests/screenshots/，结构化摘要输出到 tests/last-run.json。
 *
 * 覆盖：
 *   A. 390×844 全量：v1 回归 + v2 生长阶段/轻提示/四形态阈值/空地落点分布/
 *      下落不可啄/爬向植物啃咬/结算成长汇总(混合/完美/枯萎)/真实鼠标 + 真实触摸(CDP)追杀死角落虫
 *   B. 360×800：v1 全流程 + v2 初始/阶段/形态/结算布局与血条 96px 不重叠
 *   C. 360×640：菜单/游戏/结算布局、血条 96px 不重叠、按钮可达、四角真实触摸可达
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { PLANT_DEFS, LANDING as FIELD_LANDING } from '../src/game/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SHOT_DIR = path.join(__dirname, 'screenshots');
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:5180';
const CHROME_PATH = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const READY_TIMEOUT_MS = 180_000;
const FORBIDDEN_PORTS = new Set(['5173', '4174', '4180']);

const PLANT_POS = PLANT_DEFS.map(p => [p.x, p.z]);
const PLANT_NAMES = PLANT_DEFS.map(p => p.name);
const LANDING = FIELD_LANDING;
const LANDING_MIN = { aphid: 1.35, beetle: 1.35, locust: 1.6, moth: 1.35, king: 1.65 };
const BUG_MAXHP = { aphid: 1, beetle: 2, locust: 1, moth: 1, king: 5 };
const PLANT_EXCLUDE_OTHER = 1.0;
const CHICKEN_EXCLUDE = { normal: 1.15, king: 1.5 };
const FINAL_FORM_NAME = {
  radiant: '华彩盛放',
  healthy: '茁壮成长',
  stressed: '带伤坚持',
  withered: '枯萎了',
};

fs.mkdirSync(SHOT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 开发服务器就绪检查（默认 5180，不动其它端口） ----------
async function isServerUp(url) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    return res.ok || res.status === 304;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await isServerUp(BASE_URL)) return { spawned: false };
  const port = new URL(BASE_URL).port || '5180';
  if (FORBIDDEN_PORTS.has(port)) {
    throw new Error(`拒绝自动启动/操作 ${port} 端口（属于其它项目）。请使用 5180 或显式设置 BASE_URL。`);
  }
  console.log(`[server] ${BASE_URL} 未监听，后台启动 vite (port ${port})...`);
  const out = fs.openSync(path.join(__dirname, `vite-${port}.log`), 'a');
  const child = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['vite', '--host', '127.0.0.1', '--port', port, '--strictPort'],
    { cwd: ROOT, detached: process.platform !== 'win32', stdio: ['ignore', out, out], shell: process.platform === 'win32' }
  );
  child.unref();
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (await isServerUp(BASE_URL)) return { spawned: true, child };
    await sleep(500);
  }
  throw new Error(`vite 未能在 60 秒内就绪（${BASE_URL}），见 tests/vite-${port}.log`);
}

// ---------- 断言收集 ----------
function createReport() {
  const checks = [];
  const issues = [];
  const check = (name, pass, detail = '') => {
    checks.push({ name, pass: !!pass, detail });
    console.log(`${pass ? '  PASS' : '  FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
    return !!pass;
  };
  return { checks, issues, check };
}

// ---------- 页面辅助 ----------
function attachConsole(page, bucket) {
  page.on('console', (msg) => {
    const type = msg.type();
    const text = msg.text();
    if (type === 'error') bucket.consoleErrors.push(text);
    else if (type === 'warning') bucket.consoleWarnings.push(text);
    else bucket.consoleLogs.push(`[${type}] ${text}`);
  });
  page.on('pageerror', (err) => bucket.pageErrors.push(String(err && err.stack ? err.stack : err)));
  page.on('requestfailed', (req) => {
    const failure = req.failure();
    if (failure && failure.errorText !== 'net::ERR_ABORTED') {
      bucket.requestFailures.push(`${req.method()} ${req.url()} — ${failure.errorText}`);
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400) bucket.badResponses.push(`${res.status()} ${res.url()}`);
  });
}

async function waitAppReady(page, timeout = READY_TIMEOUT_MS) {
  await page.waitForFunction(
    () => {
      const dbg = window.__GAISHI_DEBUG__;
      const start = document.querySelector('[data-testid="start-screen"]');
      const img = document.getElementById('key-art');
      return !!dbg && typeof dbg.getState === 'function' && start && !start.hidden && img && img.complete && img.naturalWidth > 0;
    },
    null,
    { timeout, polling: 200 }
  );
}

const getState = (page) => page.evaluate(() => window.__GAISHI_DEBUG__.getState());

async function waitState(page, predicateFn, arg = null, timeout = 25_000, label = 'state') {
  try {
    await page.waitForFunction(predicateFn, arg, { timeout, polling: 100 });
    return true;
  } catch (err) {
    throw new Error(`等待 ${label} 超时(${timeout}ms): ${String(err.message).split('\n')[0]}`);
  }
}

// 模拟状态与 DOM 界面状态同时切换（UI 在下一帧 handleEvents 中更新）
async function waitUi(page, mode, timeout = 10_000, label = `UI=${mode}`) {
  try {
    await page.waitForFunction(
      (m) => {
        const s = window.__GAISHI_DEBUG__ && window.__GAISHI_DEBUG__.getState();
        const app = document.getElementById('app');
        return !!s && s.mode === m && app && app.dataset.state === m;
      },
      mode,
      { timeout, polling: 80 }
    );
    return true;
  } catch (err) {
    throw new Error(`等待 ${label} 超时(${timeout}ms): ${String(err.message).split('\n')[0]}`);
  }
}

async function plantBars(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.plant-bar')].map((b) => {
      const r = b.getBoundingClientRect();
      const growth = b.querySelector('.plant-growth');
      const pips = [...b.querySelectorAll('.pip')];
      return {
        testid: b.getAttribute('data-testid'),
        plant: b.getAttribute('data-plant'),
        name: b.querySelector('.plant-name')?.textContent?.trim(),
        stage: b.dataset.stage,
        form: b.dataset.form,
        label: b.dataset.label,
        formText: b.querySelector('.plant-form')?.textContent?.trim(),
        hpText: b.querySelector('.plant-hp-text')?.textContent?.trim(),
        pipsTotal: pips.length,
        pipsOn: pips.filter((p) => p.classList.contains('on')).length,
        filled: growth?.dataset.filled,
        growthAria: growth?.getAttribute('aria-label'),
        growthDead: !!growth?.classList.contains('dead'),
        aria: b.getAttribute('aria-label'),
        barDead: b.classList.contains('dead'),
        low: b.classList.contains('low'),
        rect: { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, top: r.top, left: r.left },
      };
    })
  );
}

async function setPlantHp(page, index, hp) {
  await page.evaluate(({ index, hp }) => window.__GAISHI_DEBUG__.setPlantHp(index, hp), { index, hp });
}

// 等待某株形态/标签/血量文本在 state 与 DOM 同时生效（确保 HUD 已在下一帧刷新）
async function waitPlantForm(page, index, form, label, timeout = 6000) {
  try {
    await page.waitForFunction(
      ({ index, form, label }) => {
        const s = window.__GAISHI_DEBUG__.getState();
        const p = s.plants[index];
        const bar = document.querySelector(`[data-testid="plant-health-${index}"]`);
        const formEl = document.querySelector(`[data-testid="plant-form-${index}"]`);
        const hpEl = bar && bar.querySelector('.plant-hp-text');
        if (!p || !bar || !formEl || !hpEl) return false;
        const expHp = p.alive ? String(Math.ceil(p.hp - 1e-6)) : '0';
        return (
          p.form === form &&
          bar.dataset.form === form &&
          bar.dataset.label === label &&
          formEl.textContent.trim() === label &&
          hpEl.textContent.trim() === expHp
        );
      },
      { index, form, label },
      { timeout, polling: 60 }
    );
    return true;
  } catch (err) {
    throw new Error(`等待植物 ${index} 变为 ${form}/${label} 超时: ${String(err.message).split('\n')[0]}`);
  }
}

// 等待重开真正完成（模拟与 DOM 重置到开局：UI=playing、计时 DOM=60、血条=幼苗/1 格/100）
async function waitRestartReset(page, timeout = 10_000) {
  try {
    await page.waitForFunction(
      () => {
        const s = window.__GAISHI_DEBUG__ && window.__GAISHI_DEBUG__.getState();
        const app = document.getElementById('app');
        if (!s || !app || s.mode !== 'playing' || app.dataset.state !== 'playing') return false;
        const timer = document.querySelector('[data-testid="timer"]')?.textContent?.trim();
        const bars = [...document.querySelectorAll('.plant-bar')];
        if (timer !== '60' || bars.length !== 5) return false;
        return bars.every(
          (b) =>
            b.dataset.label === '幼苗' &&
            b.dataset.stage === '0' &&
            b.dataset.form === 'radiant' &&
            b.querySelectorAll('.pip.on').length === 1 &&
            b.querySelector('.plant-hp-text')?.textContent?.trim() === '100'
        );
      },
      null,
      { timeout, polling: 60 }
    );
    return true;
  } catch (err) {
    throw new Error(`等待重开重置超时(${timeout}ms): ${String(err.message).split('\n')[0]}`);
  }
}

// DOM 几何检查：页面无滚动溢出 + 关键元素在视口内
async function geometryCheck(page, selectors, label) {
  return page.evaluate(
    ({ selectors, label }) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const doc = document.documentElement;
      const problems = [];
      const overflowX = Math.max(doc.scrollWidth, document.body.scrollWidth) - vw;
      const overflowY = Math.max(doc.scrollHeight, document.body.scrollHeight) - vh;
      if (overflowX > 1) problems.push(`横向溢出 ${overflowX}px (scrollWidth=${doc.scrollWidth}, vw=${vw})`);
      if (overflowY > 1) problems.push(`纵向溢出 ${overflowY}px (scrollHeight=${doc.scrollHeight}, vh=${vh})`);
      const rects = [];
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (!el) {
          problems.push(`缺少元素 ${sel}`);
          continue;
        }
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const visible = cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden && r.width > 0 && r.height > 0;
        if (!visible) {
          problems.push(`元素不可见 ${sel}`);
          continue;
        }
        rects.push({ sel, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
        const tol = 1.5;
        if (r.left < -tol || r.right > vw + tol || r.top < -tol || r.bottom > vh + tol) {
          problems.push(
            `${sel} 超出视口: left=${r.left.toFixed(1)} top=${r.top.toFixed(1)} right=${r.right.toFixed(1)} bottom=${r.bottom.toFixed(1)} (vp ${vw}x${vh})`
          );
        }
      }
      const smallTargets = [];
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (!el || el.tagName !== 'BUTTON') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.width < 44 - 0.5 || r.height < 44 - 0.5) {
          smallTargets.push(`${sel} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
        }
      }
      return { vw, vh, label, overflowX, overflowY, problems, rects, smallTargets };
    },
    { selectors, label }
  );
}

async function screenshot(page, name) {
  const file = path.join(SHOT_DIR, name);
  await page.screenshot({ path: file });
  return `tests/screenshots/${name}`;
}

async function dragMouseTo(page, targetX, targetY, fromX, fromY) {
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  await page.mouse.move(targetX, targetY, { steps: 10 });
  await sleep(80);
  await page.mouse.up();
}

async function waitChickenNear(page, x, z, tol = 0.35, timeout = 8000) {
  await waitState(
    page,
    ({ x, z, tol }) => {
      const c = window.__GAISHI_DEBUG__.getState().chicken;
      return Math.hypot(c.x - x, c.z - z) <= tol;
    },
    { x, z, tol },
    timeout,
    `小鸡移动到 (${x},${z})`
  );
}

// 血条布局检查：96px 宽、互不重叠、不被顶栏/功夫按钮遮挡、在视口内
async function barsLayoutCheck(page, width, height) {
  return page.evaluate(
    ({ width, height }) => {
      const bars = [...document.querySelectorAll('.plant-bar')].map((e) => {
        const r = e.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      });
      const fury = document.querySelector('[data-testid="fury-button"]').getBoundingClientRect();
      const topbar = document.querySelector('.topbar')?.getBoundingClientRect();
      let overlap = false;
      let furyOverlap = false;
      for (let i = 0; i < bars.length; i++) {
        for (let j = i + 1; j < bars.length; j++) {
          if (!(bars[i].right <= bars[j].left || bars[j].right <= bars[i].left || bars[i].bottom <= bars[j].top || bars[j].bottom <= bars[i].top)) overlap = true;
        }
        if (!(bars[i].right <= fury.left || fury.right <= bars[i].left || bars[i].bottom <= fury.top || fury.bottom <= bars[i].top)) furyOverlap = true;
      }
      const minLeft = Math.min(...bars.map((b) => b.left));
      const maxRight = Math.max(...bars.map((b) => b.right));
      const minTop = Math.min(...bars.map((b) => b.top));
      const maxBottom = Math.max(...bars.map((b) => b.bottom));
      const widths = bars.map((b) => Math.round(b.width * 10) / 10);
      return {
        bars,
        widths,
        overlap,
        furyOverlap,
        minLeft,
        maxRight,
        minTop,
        maxBottom,
        inViewport: minLeft >= -0.5 && maxRight <= width + 0.5 && minTop >= -0.5 && maxBottom <= height + 0.5,
        belowTopbar: !topbar || minTop >= topbar.bottom - 1,
        overflowX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - width,
        overflowY: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - height,
      };
    },
    { width, height }
  );
}

// ---------- 共享：v1 回归 + v2 生长/形态/结算（390×844 与 360×800） ----------
async function runMainFlow(browser, vpName, width, height, deep, baseUrl) {
  const report = createReport();
  const bucket = { consoleErrors: [], consoleWarnings: [], consoleLogs: [], pageErrors: [], badResponses: [], requestFailures: [] };
  const shots = [];
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page = await context.newPage();
  attachConsole(page, bucket);
  let fatal = null;
  const url = `${baseUrl}/?debug=1`;

  try {
    console.log(`\n===== 视口 ${vpName} (${width}x${height}) ${deep ? '[全量 v2]' : '[v1 全流程 + v2 布局]'} =====`);
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    report.check('页面 HTTP 200 加载', resp && resp.ok(), resp ? `status=${resp.status()}` : 'no response');

    // ---- 1. 等待应用就绪（3 分钟上限） ----
    try {
      await waitAppReady(page, READY_TIMEOUT_MS);
    } catch (err) {
      const failShot = await screenshot(page, `blocked-${vpName}.png`);
      shots.push(failShot);
      const domInfo = await page.evaluate(() => ({
        title: document.title,
        hasDebug: !!window.__GAISHI_DEBUG__,
        startScreen: !!document.querySelector('[data-testid="start-screen"]'),
        appState: document.getElementById('app')?.dataset?.state || null,
        keyArt: (() => {
          const img = document.getElementById('key-art');
          return img ? { complete: img.complete, naturalWidth: img.naturalWidth, src: img.currentSrc } : null;
        })(),
        bodyText: (document.body?.innerText || '').slice(0, 300),
      }));
      throw new Error(`应用未在 ${READY_TIMEOUT_MS / 1000}s 内就绪（关键元素/调试接口/主视觉缺失）。DOM=${JSON.stringify(domInfo)}`);
    }
    report.check('应用就绪：开始界面 + 调试接口 + 主视觉存在', true);

    const fps = await page.evaluate(
      () =>
        new Promise((resolve) => {
          let n = 0;
          const t0 = performance.now();
          const tick = () => {
            n++;
            if (performance.now() - t0 >= 1000) resolve(Math.round((n * 1000) / (performance.now() - t0)));
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        })
    );

    // ---- 2. 开始界面（v1 + v2 文案） ----
    await page.waitForSelector('[data-testid="start-screen"]:not([hidden])', { timeout: 5000 });
    report.check('开始界面 data-testid=start-screen 可见', await page.locator('[data-testid="start-screen"]').isVisible());

    const keyArtInfo = await page.evaluate(() => {
      const img = document.getElementById('key-art');
      if (!img) return null;
      const r = img.getBoundingClientRect();
      return {
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        src: img.currentSrc,
        rect: { w: r.width, h: r.height },
        artFailedClass: document.getElementById('app').classList.contains('art-failed'),
      };
    });
    report.check(
      '主视觉 key-art.png 加载成功（无裂图）',
      !!keyArtInfo && keyArtInfo.complete && keyArtInfo.naturalWidth > 0 && keyArtInfo.naturalHeight > 0 && !keyArtInfo.artFailedClass,
      JSON.stringify(keyArtInfo)
    );

    const menuText = await page.evaluate(() => ({
      title: document.querySelector('.game-title')?.innerText.replace(/\s+/g, '') || '',
      subtitle: document.querySelector('.sub-ribbon')?.innerText.trim() || '',
      howto: [...document.querySelectorAll('.howto-text')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      startLabel: document.querySelector('[data-testid="start-button"]')?.innerText.replace(/\s+/g, ' ').trim() || '',
      startSub: document.querySelector('.start-btn .btn-sub')?.textContent?.trim() || '',
      startFoot: document.querySelector('.start-foot')?.textContent?.trim() || '',
      best: document.getElementById('menu-best')?.textContent || '',
    }));
    report.check(
      '开始界面文案齐全（标题/副标题/3 条玩法/开始按钮/最高分）',
      menuText.title.includes('盖世') && menuText.title.includes('小鸡') && menuText.subtitle.includes('珍植保卫战') && menuText.howto.length === 3 && menuText.startLabel.includes('开始') && menuText.best !== '',
      JSON.stringify(menuText)
    );
    report.check(
      'v2 开始界面文案更新（守护珍植/少受伤，更盛放/养出满园盛放）',
      menuText.howto[1]?.includes('守护珍植') &&
        menuText.howto[1]?.includes('少受伤，更盛放') &&
        menuText.startSub.includes('养出满园盛放') &&
        (menuText.startFoot === '' || menuText.startFoot.includes('少伤盛放')),
      JSON.stringify({ howto2: menuText.howto[1], startSub: menuText.startSub, startFoot: menuText.startFoot })
    );

    const menuSelectors = [
      '[data-testid="start-screen"]',
      '.game-title',
      '.sub-ribbon',
      '.howto',
      '[data-testid="start-button"]',
      '.best-pill',
      '[data-testid="sound-button"]',
    ];
    if (height > 720) menuSelectors.push('.start-foot');
    const menuGeo = await geometryCheck(page, menuSelectors, 'menu');
    report.check(
      `开始界面无横向/纵向溢出且关键元素在视口内 (${width}x${height})`,
      menuGeo.problems.length === 0,
      menuGeo.problems.length ? menuGeo.problems.join('; ') : `overflowX=${menuGeo.overflowX}, overflowY=${menuGeo.overflowY}`
    );
    if (menuGeo.smallTargets.length) report.issues.push(`[${vpName}] 开始界面按钮触控热区 <44px: ${menuGeo.smallTargets.join(', ')}`);
    shots.push(await screenshot(page, `menu-${vpName}.png`));

    // ---- 3. 音效开关 ----
    const soundBtn = page.locator('[data-testid="sound-button"]');
    const pressedBefore = await soundBtn.getAttribute('aria-pressed');
    await soundBtn.click();
    await sleep(120);
    const pressedAfter = await soundBtn.getAttribute('aria-pressed');
    await soundBtn.click();
    await sleep(120);
    const pressedRestored = await soundBtn.getAttribute('aria-pressed');
    report.check(
      '音效按钮可切换 aria-pressed 并恢复',
      pressedBefore !== pressedAfter && pressedRestored === pressedBefore,
      `${pressedBefore} -> ${pressedAfter} -> ${pressedRestored}`
    );

    // ---- 4. 点击开始进入 playing ----
    await page.locator('[data-testid="start-button"]').click();
    await waitUi(page, 'playing', 10_000, '开始后 UI=playing');
    await page.waitForSelector('[data-testid="game-hud"]:not([hidden])', { timeout: 5000 });
    report.check('点击 start-button 进入 playing 状态', true, await page.evaluate(() => document.getElementById('app').dataset.state));
    report.check('游戏中 HUD 可见', await page.locator('[data-testid="game-hud"]').isVisible());

    const hudGeo = await geometryCheck(
      page,
      [
        '[data-testid="game-hud"]',
        '[data-testid="timer"]',
        '[data-testid="score"]',
        '[data-testid="pause-button"]',
        '[data-testid="fury-button"]',
        '[data-testid="plant-health-0"]',
        '[data-testid="plant-health-1"]',
        '[data-testid="plant-health-2"]',
        '[data-testid="sound-button"]',
      ],
      'playing'
    );
    report.check(
      `游戏中 HUD 无溢出且元素在视口内 (${width}x${height})`,
      hudGeo.problems.length === 0,
      hudGeo.problems.length ? hudGeo.problems.join('; ') : `overflowX=${hudGeo.overflowX}, overflowY=${hudGeo.overflowY}`
    );
    if (hudGeo.smallTargets.length) report.issues.push(`[${vpName}] 游戏中按钮触控热区 <44px: ${hudGeo.smallTargets.join(', ')}`);

    // 冻结自然刷怪，保证后续阶段/形态断言确定性
    await page.evaluate(() => {
      window.__GAISHI_DEBUG__.freezeSpawns();
      window.__GAISHI_DEBUG__.clearBugs();
    });
    await sleep(120);

    const initial = await getState(page);
    report.check(
      '开局状态正确（时间≈60、分数0、五株植物满血）',
      initial.timeLeft > 55 && initial.score === 0 && initial.kills === 0 && initial.plants.length === 5 && initial.plants.every((p) => p.alive && p.hp === 100),
      `timeLeft=${initial.timeLeft.toFixed(2)} score=${initial.score} fury=${initial.fury} plants=${initial.plants.map((p) => p.hp).join('/')}`
    );
    report.check(
      'v2 开局植物状态：growth≈0 / stage=0 幼苗 / form=radiant 盛放 / hp=100',
      initial.plants.every((p) => p.growth <= 0.05 && p.stage === 0 && p.stageName === '幼苗' && p.form === 'radiant' && p.formName === '盛放' && p.hp === 100),
      JSON.stringify(initial.plants.map((p) => ({ growth: p.growth, stage: p.stage, stageName: p.stageName, form: p.form, formName: p.formName, hp: p.hp })))
    );

    // ---- 5. v2 初始血条：幼苗 / 1 格亮 / 4 格 / 96px / 不重叠 ----
    let bars = await plantBars(page);
    const initialBarsOk =
      bars.length === 5 &&
      bars.every(
        (b, i) =>
          b.testid === `plant-health-${i}` &&
          b.name === PLANT_NAMES[i] &&
          b.stage === '0' &&
          b.form === 'radiant' &&
          b.label === '幼苗' &&
          b.formText === '幼苗' &&
          b.hpText === '100' &&
          b.pipsTotal === 4 &&
          b.pipsOn === 1 &&
          b.filled === '1' &&
          String(b.growthAria).includes('生长阶段 1/4：幼苗') &&
          String(b.aria).includes(PLANT_NAMES[i]) &&
          String(b.aria).includes('生长阶段：幼苗') &&
          String(b.aria).includes('形态：盛放') &&
          String(b.aria).includes('生命 100/100')
      );
    report.check('v2 开局血条：五株幼苗、4 格仅 1 格亮、data-stage/form/label 与 aria 正确', initialBarsOk, JSON.stringify(bars.map((b) => [b.name, b.label, b.stage, b.form, b.pipsOn, b.filled, b.growthAria])));
    const initBarLayout = await barsLayoutCheck(page, width, height);
    report.check(
      `v2 血条宽度 96px、互不重叠、不被顶栏/功夫按钮遮挡 (${width}x${height})`,
      initBarLayout.widths.every((w) => w >= 94 && w <= 98) && !initBarLayout.overlap && !initBarLayout.furyOverlap && initBarLayout.inViewport && initBarLayout.belowTopbar && initBarLayout.overflowX <= 1 && initBarLayout.overflowY <= 1,
      JSON.stringify({ widths: initBarLayout.widths, overlap: initBarLayout.overlap, furyOverlap: initBarLayout.furyOverlap, minTop: initBarLayout.minTop, maxBottom: initBarLayout.maxBottom, inViewport: initBarLayout.inViewport, belowTopbar: initBarLayout.belowTopbar })
    );

    // ---- 6. v2 生长阶段 8 / 22 / 38s：标签、4 格、阶段轻提示（3 条，不占 toast） ----
    // 注意：headless 下 rAF 间隔不均匀，所有断言以同一帧快照里的 elapsed 为准校验 growth 公式，
    // 并等到 growth 已被该帧更新后再读取，避免在阶段边界处读到上一帧旧值。
    // 7.0s：仍为幼苗
    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(60 - 7.0));
    await waitState(page, () => {
      const s = window.__GAISHI_DEBUG__.getState();
      const exp = Math.min(1, s.elapsed / 40);
      return s.elapsed >= 7.0 && s.elapsed < 7.9 && s.plants[0].stage === 0 && Math.abs(s.plants[0].growth - exp) < 0.003;
    }, null, 8000, 'elapsed≈7.0 stage0');
    const s70 = await getState(page);
    report.check(
      '7.0s：仍为幼苗阶段，growth=elapsed/40（约 0.175）',
      s70.elapsed >= 7.0 && s70.elapsed < 7.9 && s70.plants.every((p) => p.stage === 0 && p.stageName === '幼苗' && Math.abs(p.growth - s70.elapsed / 40) <= 0.003),
      JSON.stringify({ elapsed: Number(s70.elapsed.toFixed(3)), plants: s70.plants.map((p) => [p.growth, p.stage, p.stageName]) })
    );

    // 8.05s：抽芽 + 3 条轻提示
    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(60 - 8.05));
    await waitState(page, () => {
      const s = window.__GAISHI_DEBUG__.getState();
      return s.plants[0].stage === 1 && Math.abs(s.plants[0].growth - Math.min(1, s.elapsed / 40)) < 0.003;
    }, null, 6000, 'stage=1');
    let notesOk = false;
    try {
      await waitState(page, () => document.querySelectorAll('.stage-note').length >= 5, null, 2500, '阶段1轻提示');
      notesOk = true;
    } catch {
      notesOk = false;
    }
    const tNote1 = Date.now();
    const note1 = await page.evaluate(() => ({
      notes: [...document.querySelectorAll('.stage-note')].map((e) => ({ text: e.textContent.trim(), inToast: !!e.closest('#toast'), inFloat: !!e.closest('#float-layer') })),
      toastText: document.getElementById('toast')?.textContent || '',
      toastShown: document.getElementById('toast')?.classList.contains('show'),
    }));
    const bars8 = await plantBars(page);
    const s8 = await getState(page);
    report.check(
      '8s：五株标签「抽芽」、2 格亮、data-stage=1、growth=elapsed/40（约 0.20）',
      bars8.every((b) => b.label === '抽芽' && b.formText === '抽芽' && b.stage === '1' && b.pipsOn === 2 && b.filled === '2' && String(b.growthAria).includes('2/4：抽芽')) &&
        s8.plants.every((p) => p.stage === 1 && p.stageName === '抽芽' && Math.abs(p.growth - Math.min(1, s8.elapsed / 40)) <= 0.003 && s8.elapsed >= 8 && s8.elapsed < 10),
      JSON.stringify({ elapsed: Number(s8.elapsed.toFixed(3)), bars: bars8.map((b) => [b.label, b.stage, b.pipsOn, b.filled, b.growthAria]), plants: s8.plants.map((p) => [p.growth, p.stage, p.stageName]) })
    );
    report.check(
      '8s：五株各弹出 1 条阶段轻提示（星辉兰/虹彩果/月露藤 · 抽芽），位于 float-layer',
      notesOk && note1.notes.length === 5 && note1.notes.every((n) => n.text.includes('抽芽') && n.inFloat && !n.inToast) && note1.notes.some((n) => n.text.startsWith('星辉兰')) && note1.notes.some((n) => n.text.startsWith('虹彩果')) && note1.notes.some((n) => n.text.startsWith('月露藤')),
      JSON.stringify(note1.notes)
    );
    report.check(
      '8s：阶段轻提示不占用顶部 toast 通道',
      !note1.toastShown && !note1.toastText.includes('抽芽'),
      `toastText="${note1.toastText}" shown=${note1.toastShown}`
    );
    shots.push(await screenshot(page, `stage1-note-${vpName}.png`));
    await waitState(page, () => document.querySelectorAll('.stage-note').length === 0, null, 3500, '阶段1轻提示自动消失');
    const note1Dur = Date.now() - tNote1;
    report.check('8s：阶段轻提示约 0.9s 后自动消失', note1Dur >= 500 && note1Dur <= 2600, `duration≈${note1Dur}ms`);

    // 21.2s：仍为抽芽
    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(60 - 21.2));
    await waitState(page, () => {
      const s = window.__GAISHI_DEBUG__.getState();
      return s.elapsed >= 21.2 && s.elapsed < 21.9 && s.plants[0].stage === 1 && Math.abs(s.plants[0].growth - s.elapsed / 40) < 0.003;
    }, null, 8000, 'elapsed≈21.2 stage1');
    const s212 = await getState(page);
    report.check(
      '21.2s：仍为抽芽阶段，growth=elapsed/40（约 0.53）',
      s212.elapsed >= 21.2 && s212.elapsed < 21.9 && s212.plants.every((p) => p.stage === 1 && p.stageName === '抽芽' && Math.abs(p.growth - s212.elapsed / 40) <= 0.003),
      JSON.stringify({ elapsed: Number(s212.elapsed.toFixed(3)), plants: s212.plants.map((p) => [p.growth, p.stage]) })
    );

    // 22.05s：含苞 + 3 条轻提示
    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(60 - 22.05));
    await waitState(page, () => {
      const s = window.__GAISHI_DEBUG__.getState();
      return s.plants[0].stage === 2 && Math.abs(s.plants[0].growth - Math.min(1, s.elapsed / 40)) < 0.003;
    }, null, 6000, 'stage=2');
    await waitState(page, () => document.querySelectorAll('.stage-note').length >= 5, null, 2500, '阶段2轻提示');
    const note2 = await page.evaluate(() => ({
      notes: [...document.querySelectorAll('.stage-note')].map((e) => e.textContent.trim()),
      toastShown: document.getElementById('toast')?.classList.contains('show'),
      toastText: document.getElementById('toast')?.textContent || '',
    }));
    const bars22 = await plantBars(page);
    const s22 = await getState(page);
    report.check(
      '22s：五株标签「含苞」、3 格亮、data-stage=2、growth=elapsed/40（约 0.55）',
      bars22.every((b) => b.label === '含苞' && b.stage === '2' && b.pipsOn === 3 && b.filled === '3' && String(b.growthAria).includes('3/4：含苞')) &&
        s22.plants.every((p) => p.stage === 2 && p.stageName === '含苞' && Math.abs(p.growth - Math.min(1, s22.elapsed / 40)) <= 0.003 && s22.elapsed >= 22 && s22.elapsed < 25),
      JSON.stringify({ elapsed: Number(s22.elapsed.toFixed(3)), bars: bars22.map((b) => [b.label, b.stage, b.pipsOn]), plants: s22.plants.map((p) => [p.growth, p.stage]) })
    );
    report.check(
      '22s：出现 3 条「含苞」轻提示且不占 toast',
      note2.notes.length === 5 && note2.notes.every((t) => t.includes('含苞')) && !note2.toastShown && !note2.toastText.includes('含苞'),
      JSON.stringify(note2)
    );
    await waitState(page, () => document.querySelectorAll('.stage-note').length === 0, null, 3500, '阶段2轻提示消失');

    // 37.2s：仍为含苞
    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(60 - 37.2));
    await waitState(page, () => {
      const s = window.__GAISHI_DEBUG__.getState();
      return s.elapsed >= 37.2 && s.elapsed < 37.9 && s.plants[0].stage === 2 && Math.abs(s.plants[0].growth - s.elapsed / 40) < 0.003;
    }, null, 8000, 'elapsed≈37.2 stage2');
    const s372 = await getState(page);
    report.check(
      '37.2s：仍为含苞阶段，growth=elapsed/40（约 0.93）',
      s372.elapsed >= 37.2 && s372.elapsed < 37.9 && s372.plants.every((p) => p.stage === 2 && p.stageName === '含苞' && Math.abs(p.growth - s372.elapsed / 40) <= 0.003),
      JSON.stringify({ elapsed: Number(s372.elapsed.toFixed(3)), plants: s372.plants.map((p) => [p.growth, p.stage]) })
    );

    // 38.05s：成熟 + 满血 -> 盛放 + 3 条「成熟」轻提示
    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(60 - 38.05));
    await waitState(page, () => {
      const s = window.__GAISHI_DEBUG__.getState();
      return s.plants[0].stage === 3 && Math.abs(s.plants[0].growth - Math.min(1, s.elapsed / 40)) < 0.003 && s.plants[0].growth > 0.94;
    }, null, 6000, 'stage=3');
    await waitState(page, () => document.querySelectorAll('.stage-note').length >= 5, null, 2500, '阶段3轻提示');
    const note3 = await page.evaluate(() => ({
      notes: [...document.querySelectorAll('.stage-note')].map((e) => e.textContent.trim()),
      toastShown: document.getElementById('toast')?.classList.contains('show'),
      toastText: document.getElementById('toast')?.textContent || '',
    }));
    const bars38 = await plantBars(page);
    const s38 = await getState(page);
    report.check(
      '38s：满血成熟显示「盛放」、4 格全亮、data-form=radiant、stageName=成熟、growth=elapsed/40（约 0.95）',
      bars38.every((b) => b.label === '盛放' && b.formText === '盛放' && b.form === 'radiant' && b.stage === '3' && b.pipsOn === 4 && b.filled === '4' && String(b.growthAria).includes('4/4：成熟')) &&
        s38.plants.every((p) => p.stage === 3 && p.stageName === '成熟' && p.form === 'radiant' && p.formName === '盛放' && Math.abs(p.growth - Math.min(1, s38.elapsed / 40)) <= 0.003 && s38.elapsed >= 38),
      JSON.stringify({ elapsed: Number(s38.elapsed.toFixed(3)), bars: bars38.map((b) => [b.label, b.form, b.stage, b.pipsOn]), plants: s38.plants.map((p) => [p.growth, p.stage, p.stageName, p.form]) })
    );
    report.check(
      '38s：出现 3 条「成熟」轻提示且不占 toast',
      note3.notes.length === 5 && note3.notes.every((t) => t.includes('成熟')) && !note3.toastShown && !note3.toastText.includes('成熟'),
      JSON.stringify(note3)
    );
    await waitState(page, () => document.querySelectorAll('.stage-note').length === 0, null, 3500, '阶段3轻提示消失');
    shots.push(await screenshot(page, `radiant-${vpName}.png`));

    // ---- 7. v2 四形态阈值（原始 hp 判定：>80 / >50 / >0 / <=0） ----
    await setPlantHp(page, 0, 80.2);
    await waitPlantForm(page, 0, 'radiant', '盛放');
    let bT = await plantBars(page);
    let stT = await getState(page);
    report.check(
      '形态阈值：hp=80.2（>80）→ radiant/盛放（显示血量 81，不提前降级），其余两株保持 radiant/盛放（不串株）',
      stT.plants[0].form === 'radiant' && stT.plants[0].formName === '盛放' && stT.plants[0].hp === 80.2 && bT[0].hpText === '81' && bT[0].pipsOn === 4 && stT.plants[1].form === 'radiant' && stT.plants[2].form === 'radiant' && bT[1].label === '盛放' && bT[2].label === '盛放',
      JSON.stringify({ p0: stT.plants[0], labels: bT.map((b) => [b.label, b.hpText, b.pipsOn]) })
    );
    await setPlantHp(page, 0, 81);
    await waitPlantForm(page, 0, 'radiant', '盛放');
    report.check('形态阈值：hp=81 → radiant/盛放', (await getState(page)).plants[0].form === 'radiant');

    await setPlantHp(page, 0, 80);
    await waitPlantForm(page, 0, 'healthy', '茁壮');
    stT = await getState(page);
    report.check(
      '形态阈值：hp=80（≤80）→ healthy/茁壮（显示 80）',
      stT.plants[0].form === 'healthy' && stT.plants[0].hp === 80 && (await plantBars(page))[0].hpText === '80',
      JSON.stringify(stT.plants[0])
    );
    await setPlantHp(page, 0, 81);
    await waitPlantForm(page, 0, 'radiant', '盛放');
    await setPlantHp(page, 1, 80);
    await waitPlantForm(page, 1, 'healthy', '茁壮');
    stT = await getState(page);
    report.check(
      '形态阈值：hp=80 → healthy/茁壮（显示 80）',
      stT.plants[1].form === 'healthy' && stT.plants[1].hp === 80 && (await plantBars(page))[1].hpText === '80',
      JSON.stringify(stT.plants[1])
    );

    await setPlantHp(page, 2, 50.1);
    await waitPlantForm(page, 2, 'healthy', '茁壮');
    stT = await getState(page);
    report.check(
      '形态阈值：hp=50.1 → healthy/茁壮（显示 51，不提前降级）',
      stT.plants[2].form === 'healthy' && stT.plants[2].hp === 50.1 && (await plantBars(page))[2].hpText === '51',
      JSON.stringify(stT.plants[2])
    );

    await setPlantHp(page, 2, 50);
    await waitPlantForm(page, 2, 'stressed', '受创');
    bT = await plantBars(page);
    stT = await getState(page);
    report.check(
      '形态阈值：hp=50 → stressed/受创（显示 50，4 格保留）',
      stT.plants[2].form === 'stressed' && stT.plants[2].formName === '受创' && stT.plants[2].hp === 50 && bT[2].hpText === '50' && bT[2].pipsOn === 4 && bT[2].stage === '3',
      JSON.stringify({ p2: stT.plants[2], bar: [bT[2].label, bT[2].hpText, bT[2].pipsOn] })
    );

    await setPlantHp(page, 0, 50);
    await waitPlantForm(page, 0, 'stressed', '受创');
    await setPlantHp(page, 1, 0.1);
    await waitPlantForm(page, 1, 'stressed', '受创');
    stT = await getState(page);
    bT = await plantBars(page);
    report.check(
      '形态阈值：hp=50 与 hp=0.1 均为 stressed/受创（显示 1）',
      stT.plants[0].form === 'stressed' && stT.plants[1].form === 'stressed' && stT.plants[1].hp === 0.1 && bT[1].hpText === '1',
      JSON.stringify({ p0: stT.plants[0].form, p1: stT.plants[1].form, hp1: stT.plants[1].hp, hpText: bT[1].hpText })
    );

    await setPlantHp(page, 2, 0);
    await waitPlantForm(page, 2, 'withered', '枯萎');
    stT = await getState(page);
    bT = await plantBars(page);
    report.check(
      '形态阈值：hp=0 → withered/枯萎（alive=false、血条显示「枯萎」、aria 已枯萎、4 格保留但置灰）',
      stT.plants[2].form === 'withered' && stT.plants[2].formName === '枯萎' && stT.plants[2].alive === false && stT.plants[2].finalFormName === '枯萎了' && bT[2].hpText === '0' && bT[2].barDead && bT[2].pipsOn === 4 && bT[2].growthDead && String(bT[2].aria).includes('已枯萎') && String(bT[2].aria).includes('形态：枯萎'),
      JSON.stringify({ state: stT.plants[2], bar: { label: bT[2].label, hpText: bT[2].hpText, dead: bT[2].barDead, pips: bT[2].pipsOn, growthDead: bT[2].growthDead, aria: bT[2].aria } })
    );

    // 形态截图：盛放 / 茁壮 / 枯萎
    await setPlantHp(page, 0, 90);
    await setPlantHp(page, 1, 60);
    await waitPlantForm(page, 0, 'radiant', '盛放');
    await waitPlantForm(page, 1, 'healthy', '茁壮');
    await sleep(150);
    bT = await plantBars(page);
    report.check(
      '形态组合：hp 90/60/0 → 标签 盛放/茁壮/枯萎、data-form radiant/healthy/withered',
      bT.map((b) => b.label).join('/') === '盛放/茁壮/枯萎/盛放/盛放' && bT.map((b) => b.form).join('/') === 'radiant/healthy/withered/radiant/radiant' && bT.every((b) => b.pipsTotal === 4 && b.pipsOn === 4),
      JSON.stringify(bT.map((b) => [b.label, b.form, b.pipsOn]))
    );
    shots.push(await screenshot(page, `forms-${vpName}.png`));

    // ---- 8. 重开（debug）并验证生长/血条/DOM 重置 ----
    await page.evaluate(() => window.__GAISHI_DEBUG__.restart());
    await waitRestartReset(page, 10_000);
    const restarted0 = await getState(page);
    const barsReset = await plantBars(page);
    report.check(
      '重开后植物生长/形态/血条全部重置（幼苗/1 格/radiant/100 血，result 隐藏）',
      restarted0.plants.every((p) => p.hp === 100 && p.alive && p.growth <= 0.05 && p.stage === 0 && p.stageName === '幼苗' && p.form === 'radiant') &&
        barsReset.every((b) => b.label === '幼苗' && b.stage === '0' && b.form === 'radiant' && b.pipsOn === 1 && b.hpText === '100') &&
        (await page.locator('[data-testid="result-screen"]').isHidden()),
      JSON.stringify({ plants: restarted0.plants.map((p) => [p.growth, p.stage, p.form]), bars: barsReset.map((b) => [b.label, b.pipsOn]) })
    );

    // 冻结刷怪并清场，准备 v1 回归
    await page.evaluate(() => {
      window.__GAISHI_DEBUG__.freezeSpawns();
      window.__GAISHI_DEBUG__.clearBugs();
    });
    await sleep(120);

    // ---- 9. 真实鼠标拖动移动小鸡 ----
    const canvasBox = await page.locator('#scene').boundingBox();
    const beforeDrag = await getState(page);
    const fromX = canvasBox.x + canvasBox.width * 0.5;
    const fromY = canvasBox.y + canvasBox.height * 0.52;
    const toX = canvasBox.x + canvasBox.width * 0.72;
    const toY = canvasBox.y + canvasBox.height * 0.62;
    const hitAtDrag = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return el ? { tag: el.tagName, id: el.id, testid: el.getAttribute('data-testid') } : null;
    }, [toX, toY]);
    await dragMouseTo(page, toX, toY, fromX, fromY);
    let dragMoved = false;
    try {
      await waitState(page, (prev) => {
        const s = window.__GAISHI_DEBUG__.getState();
        return Math.hypot(s.chicken.x - prev.x, s.chicken.z - prev.z) > 0.25;
      }, { x: beforeDrag.chicken.x, z: beforeDrag.chicken.z }, 10_000, '鼠标拖动后小鸡位移');
      dragMoved = true;
    } catch {
      dragMoved = false;
    }
    const afterDrag = await getState(page);
    const dragDist = Math.hypot(afterDrag.chicken.x - beforeDrag.chicken.x, afterDrag.chicken.z - beforeDrag.chicken.z);
    report.check(
      '真实鼠标拖动使小鸡位置改变',
      dragMoved && dragDist > 0.25,
      `(${beforeDrag.chicken.x.toFixed(2)},${beforeDrag.chicken.z.toFixed(2)}) -> (${afterDrag.chicken.x.toFixed(2)},${afterDrag.chicken.z.toFixed(2)}) dist=${dragDist.toFixed(2)} targetHit=${JSON.stringify(hitAtDrag)}`
    );

    // ---- 10. 键盘方向键移动 ----
    const beforeKey = await getState(page);
    await page.keyboard.down('ArrowRight');
    let keyMoved = false;
    try {
      await waitState(page, (prev) => window.__GAISHI_DEBUG__.getState().chicken.x - prev.x > 0.18, { x: beforeKey.chicken.x }, 10_000, '键盘方向键移动');
      keyMoved = true;
    } catch {
      keyMoved = false;
    }
    await page.keyboard.up('ArrowRight');
    const afterKey = await getState(page);
    const keyDist = afterKey.chicken.x - beforeKey.chicken.x;
    report.check('键盘方向键使小鸡位置改变', keyMoved && keyDist > 0.18, `x ${beforeKey.chicken.x.toFixed(2)} -> ${afterKey.chicken.x.toFixed(2)} (dx=${keyDist.toFixed(2)})`);

    // ---- 11. v2 空地落虫 + 自动啄食（真实鼠标拖到落虫位置） ----
    const beforePeck = await getState(page);
    await page.evaluate(() => window.__GAISHI_DEBUG__.spawnBug('aphid'));
    const spawned = await getState(page);
    const newBug = spawned.bugs[spawned.bugs.length - 1];
    report.check(
      'spawnBug("aphid") 生成于开放空地并带 v2 字段（landX/landZ/start/attack/maxHp/facing）',
      !!newBug &&
        newBug.type === 'aphid' &&
        newBug.state === 'fall' &&
        newBug.maxHp === 1 &&
        newBug.landX >= LANDING.minX - 0.01 && newBug.landX <= LANDING.maxX + 0.01 &&
        newBug.landZ >= LANDING.minZ - 0.01 && newBug.landZ <= LANDING.maxZ + 0.01 &&
        Number.isFinite(newBug.startX) && Number.isFinite(newBug.startZ) && Number.isFinite(newBug.attackX) && Number.isFinite(newBug.attackZ) && Number.isFinite(newBug.facing),
      newBug ? JSON.stringify({ id: newBug.id, state: newBug.state, land: [newBug.landX, newBug.landZ], start: [newBug.startX, newBug.startZ], attack: [newBug.attackX, newBug.attackZ], maxHp: newBug.maxHp }) : 'no bug'
    );
    // 等它落地爬到攻击位 bite（静止）后鼠标拖过去啄杀
    await waitState(page, (id) => {
      const s = window.__GAISHI_DEBUG__.getState();
      const b = s.bugs.find((x) => x.id === id);
      return !b || b.state === 'bite';
    }, newBug.id, 25_000, '青蚜虫落地并到达攻击位 bite');
    const bugPoint = await page.evaluate((id) => {
      const s = window.__GAISHI_DEBUG__.getState();
      const b = s.bugs.find((x) => x.id === id) || s.bugs[0];
      if (!b) return null;
      const p = window.__GAISHI_DEBUG__.project(b.x, b.z);
      const el = document.elementFromPoint(p.x, p.y);
      return { id: b.id, type: b.type, state: b.state, x: p.x, y: p.y, visible: p.visible, hit: el ? { tag: el.tagName, id: el.id, testid: el.getAttribute('data-testid') } : null };
    }, newBug.id);
    report.check(
      'debug.project(bug.x, bug.z) 返回有效屏幕坐标且在画布内',
      !!bugPoint && bugPoint.visible && bugPoint.x > 0 && bugPoint.x < width && bugPoint.y > 0 && bugPoint.y < height && bugPoint.hit && bugPoint.hit.tag === 'CANVAS',
      JSON.stringify(bugPoint)
    );
    const cur = await getState(page);
    const curProj = await page.evaluate(({ x, z }) => window.__GAISHI_DEBUG__.project(x, z), { x: cur.chicken.x, z: cur.chicken.z });
    await dragMouseTo(page, bugPoint.x, bugPoint.y, curProj.x, curProj.y);
    let peckOk = false;
    try {
      await waitState(page, (base) => {
        const s = window.__GAISHI_DEBUG__.getState();
        return s.kills >= base.kills + 1 && s.score > base.score;
      }, { kills: beforePeck.kills, score: beforePeck.score }, 30_000, '自动啄食产生击杀与分数');
      peckOk = true;
    } catch {
      peckOk = false;
    }
    const afterPeck = await getState(page);
    report.check(
      '拖到虫子上后自动啄食产生击杀/分数',
      peckOk && afterPeck.kills > beforePeck.kills && afterPeck.score > beforePeck.score,
      `kills ${beforePeck.kills} -> ${afterPeck.kills}, score ${beforePeck.score} -> ${afterPeck.score}, combo=${afterPeck.combo}, fury=${afterPeck.fury.toFixed(0)}`
    );
    shots.push(await screenshot(page, `gameplay-${vpName}.png`));

    // ---- 12. 功夫值满 -> 旋风清场 ----
    await page.evaluate(() => {
      const d = window.__GAISHI_DEBUG__;
      d.spawnBug('aphid');
      d.spawnBug('beetle');
      d.spawnBug('locust');
    });
    await waitState(page, () => window.__GAISHI_DEBUG__.getState().bugs.length >= 3, null, 5000, '场上至少 3 只虫');
    const beforeFury = await getState(page);
    await page.evaluate(() => window.__GAISHI_DEBUG__.forceFury());
    await waitState(page, () => {
      const s = window.__GAISHI_DEBUG__.getState();
      const btn = document.querySelector('[data-testid="fury-button"]');
      return s.fury >= 100 && btn && btn.classList.contains('ready') && btn.getAttribute('aria-disabled') === 'false';
    }, null, 8000, '功夫值满且按钮 ready');
    const furyBtnState = await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="fury-button"]');
      const meter = document.querySelector('[data-testid="fury-meter"]');
      return {
        ready: btn.classList.contains('ready'),
        ariaDisabled: btn.getAttribute('aria-disabled'),
        ariaLabel: btn.getAttribute('aria-label'),
        meterNow: meter.getAttribute('aria-valuenow'),
        countText: document.getElementById('fury-count')?.textContent,
      };
    });
    report.check(
      'forceFury 后功夫按钮进入 ready 状态（满 100）',
      furyBtnState.ready && furyBtnState.ariaDisabled === 'false' && Number(furyBtnState.meterNow) === 100,
      JSON.stringify(furyBtnState)
    );
    shots.push(await screenshot(page, `fury-${vpName}.png`));

    const bugsBeforeFury = beforeFury.bugs.length;
    const scoreBeforeFury = beforeFury.score;
    await page.locator('[data-testid="fury-button"]').click();
    let furyOk = false;
    try {
      await waitState(page, (base) => {
        const s = window.__GAISHI_DEBUG__.getState();
        return s.furyActive > 0 && s.bugs.length === 0 && s.score > base.score && s.fury === 0;
      }, { score: scoreBeforeFury }, 10_000, '旋风清场');
      furyOk = true;
    } catch {
      furyOk = false;
    }
    const afterFury = await getState(page);
    report.check(
      '点击功夫按钮释放旋风：场上虫子清空且分数增加、功夫值清零',
      furyOk && afterFury.bugs.length === 0 && afterFury.score > scoreBeforeFury && afterFury.fury === 0,
      `bugs ${bugsBeforeFury} -> ${afterFury.bugs.length}, score ${scoreBeforeFury} -> ${afterFury.score}, fury=${afterFury.fury}, furyActive=${afterFury.furyActive.toFixed(2)}`
    );
    shots.push(await screenshot(page, `fury-active-${vpName}.png`));

    // ---- 13. 暂停冻结计时/生长，继续恢复 ----
    await page.locator('[data-testid="pause-button"]').click();
    await waitUi(page, 'paused', 8000, '暂停后 UI=paused');
    await page.waitForSelector('[data-testid="pause-overlay"]:not([hidden])', { timeout: 5000 });
    const paused1 = await getState(page);
    report.check('暂停后进入 paused 且暂停层可见', await page.locator('[data-testid="pause-overlay"]').isVisible());
    const pausedButtons = await page.evaluate(() => {
      const vis = (el) => {
        if (!el) return false;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden && r.width > 0 && r.height > 0;
      };
      return {
        restartVisible: [...document.querySelectorAll('[data-testid="restart-button"]')].filter(vis).length,
        homeVisible: [...document.querySelectorAll('[data-testid="home-button"]')].filter(vis).length,
        resumeVisible: vis(document.querySelector('[data-testid="resume-button"]')),
        overlayInPause: !!document.querySelector('[data-testid="pause-overlay"] [data-testid="restart-button"]'),
      };
    });
    report.check(
      '暂停层按钮定位唯一（restart-button/home-button 仅暂停层可见）',
      pausedButtons.restartVisible === 1 && pausedButtons.homeVisible === 1 && pausedButtons.resumeVisible && pausedButtons.overlayInPause,
      JSON.stringify(pausedButtons)
    );
    const pauseGeo = await geometryCheck(page, ['[data-testid="pause-overlay"]', '#resume-button', '[data-testid="restart-button"]', '[data-testid="home-button"]'], 'paused');
    report.check('暂停层无溢出且按钮在视口内', pauseGeo.problems.length === 0, pauseGeo.problems.join('; ') || 'ok');

    await sleep(1200);
    const paused2 = await getState(page);
    report.check(
      '暂停时计时与植物生长冻结（1.2s 内 timeLeft/growth/stage 不变）',
      paused2.mode === 'paused' &&
        Math.abs(paused2.timeLeft - paused1.timeLeft) < 1e-6 &&
        paused2.kills === paused1.kills &&
        Math.abs(paused2.plants[0].growth - paused1.plants[0].growth) < 1e-9 &&
        paused2.plants[0].stage === paused1.plants[0].stage,
      `timeLeft ${paused1.timeLeft.toFixed(3)} -> ${paused2.timeLeft.toFixed(3)}, growth ${paused1.plants[0].growth} -> ${paused2.plants[0].growth}`
    );

    await page.locator('[data-testid="resume-button"]').click();
    await waitUi(page, 'playing', 8000, '继续后 UI=playing');
    let resumedTick = false;
    try {
      await waitState(page, (t) => window.__GAISHI_DEBUG__.getState().timeLeft < t - 0.02, paused2.timeLeft, 10_000, '恢复后计时继续');
      resumedTick = true;
    } catch {
      resumedTick = false;
    }
    const resumed = await getState(page);
    report.check(
      '点击继续后恢复 playing 且计时继续减少',
      resumedTick && resumed.mode === 'playing' && resumed.timeLeft < paused2.timeLeft,
      `timeLeft ${paused2.timeLeft.toFixed(2)} -> ${resumed.timeLeft.toFixed(2)}`
    );

    // ---- 14. 结算（混合形态：radiant/healthy/stressed）+ v2 成长汇总 ----
    await setPlantHp(page, 0, 90);
    await setPlantHp(page, 1, 60);
    await setPlantHp(page, 2, 30);
    // 此时 elapsed≈10s（阶段 1 抽芽）：未受创主标签显示阶段名「抽芽」，受创显示「受创」
    await waitState(page, () => {
      const s = window.__GAISHI_DEBUG__.getState();
      const bars = [...document.querySelectorAll('.plant-bar')];
      return (
        s.plants[0].form === 'radiant' &&
        s.plants[1].form === 'healthy' &&
        s.plants[2].form === 'stressed' &&
        bars[0].dataset.form === 'radiant' &&
        bars[1].dataset.form === 'healthy' &&
        bars[2].dataset.form === 'stressed' &&
        bars[2].dataset.label === '受创' &&
        bars[0].dataset.label === '抽芽' &&
        bars[1].dataset.label === '抽芽'
      );
    }, null, 6000, '混合形态准备');
    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.05));
    await waitUi(page, 'result', 15_000, '倒计时归零后 UI=result');
    const resultState = await getState(page);
    await page.waitForSelector('[data-testid="result-screen"]:not([hidden])', { timeout: 5000 });
    await sleep(200);
    const resultDom = await page.evaluate(() => {
      const vis = (el) => {
        if (!el) return false;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden && r.width > 0 && r.height > 0;
      };
      const q = (s) => document.querySelector(s);
      const text = (s) => q(s)?.textContent?.trim() ?? null;
      const lr = window.__GAISHI_DEBUG__.getState().lastResult;
      const card = q('.result-card');
      return {
        state: document.getElementById('app').dataset.state,
        score: text('[data-testid="result-score"]'),
        rank: text('[data-testid="result-rank"]'),
        title: text('#result-title'),
        restartText: text('[data-testid="result-screen"] [data-testid="restart-button"]'),
        homeText: text('[data-testid="result-screen"] [data-testid="home-button"]'),
        visibleRestart: [...document.querySelectorAll('[data-testid="restart-button"]')].filter(vis).length,
        visibleHome: [...document.querySelectorAll('[data-testid="home-button"]')].filter(vis).length,
        overlayRestart: !!q('[data-testid="result-screen"] [data-testid="restart-button"]'),
        resultScreenVisible: vis(q('[data-testid="result-screen"]')),
        forms: [0, 1, 2].map((i) => text(`[data-testid="result-plant-form-${i}"]`)),
        counts: ['radiant', 'healthy', 'stressed', 'withered'].map((k) => text(`[data-testid="growth-${k}"]`)),
        growthSummaryVisible: vis(q('[data-testid="growth-summary"]')),
        growthSummaryText: text('[data-testid="growth-summary"]'),
        perfectHidden: q('[data-testid="perfect-guard"]')?.hidden,
        perfectVisible: vis(q('[data-testid="perfect-guard"]')),
        perfectText: text('[data-testid="perfect-guard"]'),
        growthHint: text('[data-testid="growth-hint"]'),
        rankHint: text('[data-testid="rank-hint"]'),
        cardText: card?.innerText || '',
        deadCards: [0, 1, 2].map((i) => q(`#result-plant-${i}`)?.classList.contains('dead')),
        best: localStorage.getItem('gaishi-best-score'),
        lastResult: lr,
      };
    });
    report.check(
      '倒计时归零后进入结算并显示分数/评级/再守一局按钮',
      resultDom.state === 'result' &&
        resultDom.resultScreenVisible &&
        resultDom.score === String(resultState.lastResult.score) &&
        ['S', 'A', 'B', 'C'].includes(resultDom.rank) &&
        resultDom.restartText === '再守一局' &&
        resultDom.overlayRestart,
      JSON.stringify({ score: resultDom.score, rank: resultDom.rank, title: resultDom.title, restartText: resultDom.restartText, homeText: resultDom.homeText })
    );
    report.check(
      '结算时 restart-button/home-button 仅结算层可见',
      resultDom.visibleRestart === 1 && resultDom.visibleHome === 1 && resultDom.overlayRestart,
      `visibleRestart=${resultDom.visibleRestart}, visibleHome=${resultDom.visibleHome}`
    );
    const resultGeo = await geometryCheck(
      page,
      ['[data-testid="result-screen"]', '[data-testid="result-score"]', '[data-testid="result-rank"]', '[data-testid="growth-summary"]', '[data-testid="growth-hint"]', '[data-testid="restart-button"]', '[data-testid="home-button"]'],
      'result'
    );
    report.check('结算层无溢出且关键元素在视口内', resultGeo.problems.length === 0, resultGeo.problems.join('; ') || 'ok');
    report.check(
      '结算分数与局内分数一致',
      Number(resultDom.score) === resultState.score && resultState.timeLeft === 0,
      `result-score=${resultDom.score}, state.score=${resultState.score}, timeLeft=${resultState.timeLeft}`
    );
    const lr = resultDom.lastResult;
    const mixedSummaryOk =
      lr &&
      lr.growthSummary &&
      lr.growthSummary.radiant === 3 &&
      lr.growthSummary.healthy === 1 &&
      lr.growthSummary.stressed === 1 &&
      lr.growthSummary.withered === 0 &&
      lr.growthSummary.perfect === false &&
      lr.plants.map((p) => p.form).join('/') === 'radiant/healthy/stressed/radiant/radiant' &&
      lr.plants.every((p) => p.growth === 1 && p.stage === 3 && p.finalFormName === FINAL_FORM_NAME[p.form]);
    report.check(
      'v2 结算数据：lastResult.plants 形态/growth=1/stage=3 与 growthSummary {3,1,1,0,perfect:false}',
      mixedSummaryOk,
      JSON.stringify(lr ? { summary: lr.growthSummary, plants: lr.plants.map((p) => [p.form, p.formName, p.finalFormName, p.growth, p.stage]) } : null)
    );
    report.check(
      'v2 混合形态结算：每株最终形态名 华彩盛放/茁壮成长/带伤坚持',
      resultDom.forms.join('/') === '华彩盛放/茁壮成长/带伤坚持' && resultDom.deadCards.every((d) => !d),
      JSON.stringify(resultDom.forms)
    );
    report.check(
      'v2 成长成果：标题/四项计数 3,1,1,0 之和=5，与 lastResult 一致',
      resultDom.growthSummaryVisible &&
        resultDom.growthSummaryText.includes('成长成果') &&
        resultDom.counts.join(',') === '3,1,1,0' &&
        resultDom.counts.reduce((a, b) => a + Number(b), 0) === 5,
      JSON.stringify({ text: resultDom.growthSummaryText, counts: resultDom.counts })
    );
    report.check(
      'v2 非完美：完美守护隐藏，成长提示引导五株都盛放，冲 S 提示正常',
      resultDom.perfectHidden === true &&
        resultDom.perfectVisible === false &&
        resultDom.growthHint.includes('五株都盛放') &&
        resultDom.growthHint.includes('完美守护') &&
        resultDom.rankHint.includes('还差') &&
        resultDom.rankHint.includes('冲上 S') &&
        resultDom.rank === 'A' &&
        !/undefined|NaN/.test(resultDom.cardText),
      JSON.stringify({ perfectHidden: resultDom.perfectHidden, perfectVisible: resultDom.perfectVisible, growthHint: resultDom.growthHint, rankHint: resultDom.rankHint, rank: resultDom.rank })
    );
    shots.push(await screenshot(page, `result-${vpName}.png`));

    // ---- 15. 结算层「再守一局」重开：状态完全重置 ----
    await page.locator('[data-testid="result-screen"] [data-testid="restart-button"]').click();
    await waitRestartReset(page, 10_000);
    const restarted = await getState(page);
    const restartDom = await page.evaluate(() => ({
      state: document.getElementById('app').dataset.state,
      timer: document.querySelector('[data-testid="timer"]')?.textContent?.trim(),
      score: document.querySelector('[data-testid="score"]')?.textContent?.trim(),
      resultHidden: document.querySelector('[data-testid="result-screen"]')?.hidden,
    }));
    const restartBars = await plantBars(page);
    report.check(
      '重开后状态重置（时间/分数/连击/击杀/功夫/植物生长与形态）',
      restarted.timeLeft > 55 &&
        restarted.score === 0 &&
        restarted.kills === 0 &&
        restarted.combo === 0 &&
        restarted.maxCombo === 0 &&
        restarted.fury === 0 &&
        restarted.plants.every((p) => p.alive && p.hp === 100 && p.growth <= 0.05 && p.stage === 0 && p.form === 'radiant') &&
        restartDom.resultHidden === true &&
        restartDom.score === '0' &&
        restartBars.every((b) => b.label === '幼苗' && b.pipsOn === 1 && b.hpText === '100'),
      JSON.stringify({ timeLeft: Number(restarted.timeLeft.toFixed(2)), score: restarted.score, kills: restarted.kills, fury: restarted.fury, plants: restarted.plants.map((p) => [p.hp, p.growth, p.stage, p.form]), timerDom: restartDom.timer, scoreDom: restartDom.score, bars: restartBars.map((b) => [b.label, b.pipsOn]) })
    );

    // ================= 以下仅 390×844 深度 v2 =================
    if (deep) {
      // ---- 16. 空地落点分布：5 批 × 20 = 100 只（覆盖 5 类虫，含 king） ----
      await page.evaluate(() => {
        const d = window.__GAISHI_DEBUG__;
        d.freezeSpawns();
        d.clearBugs();
        d.setTarget(-2.6, 3.3);
      });
      await waitChickenNear(page, -2.6, 3.3, 0.35, 8000);
      const sampleTypes = ['aphid', 'beetle', 'locust', 'moth', 'king'];
      const batchTypes = [...sampleTypes, ...sampleTypes, ...sampleTypes, ...sampleTypes]; // 每批 20 只
      const samples = [];
      for (let batch = 0; batch < 5; batch++) {
        const res = await page.evaluate((types) => {
          const d = window.__GAISHI_DEBUG__;
          d.clearBugs();
          for (const t of types) d.spawnBug(t);
          const s = d.getState();
          return {
            chicken: { x: s.chicken.x, z: s.chicken.z },
            bugs: s.bugs.map((b) => ({ ...b })),
          };
        }, batchTypes);
        for (const b of res.bugs) samples.push({ ...b, chicken: res.chicken });
      }
      const inBounds = samples.every((b) => b.landX >= LANDING.minX - 0.01 && b.landX <= LANDING.maxX + 0.01 && b.landZ >= LANDING.minZ - 0.01 && b.landZ <= LANDING.maxZ + 0.01 && Number.isFinite(b.landX) && Number.isFinite(b.landZ));
      const driftOk = samples.every((b) => Math.hypot(b.startX - b.landX, b.startZ - b.landZ) <= 0.4 + 0.01);
      const fieldsOk = samples.every((b) => b.maxHp === BUG_MAXHP[b.type] && b.hp === b.maxHp && b.state === 'fall' && b.targetPlant >= 0 && b.targetPlant < PLANT_DEFS.length && Number.isFinite(b.attackX) && Number.isFinite(b.attackZ) && Number.isFinite(b.facing));
      const plantDistProblems = [];
      const chickenDistProblems = [];
      for (const b of samples) {
        for (let i = 0; i < PLANT_DEFS.length; i++) {
          const d = Math.hypot(b.landX - PLANT_POS[i][0], b.landZ - PLANT_POS[i][1]);
          const minD = i === b.targetPlant ? LANDING_MIN[b.type] : PLANT_EXCLUDE_OTHER;
          if (d < minD - 0.02) plantDistProblems.push(`${b.type} land(${b.landX.toFixed(2)},${b.landZ.toFixed(2)}) 距植物${i}=${d.toFixed(2)}<${minD}`);
        }
        const cEx = b.type === 'king' ? CHICKEN_EXCLUDE.king : CHICKEN_EXCLUDE.normal;
        const cd = Math.hypot(b.landX - b.chicken.x, b.landZ - b.chicken.z);
        if (cd < cEx - 0.02) chickenDistProblems.push(`${b.type} land(${b.landX.toFixed(2)},${b.landZ.toFixed(2)}) 距小鸡=${cd.toFixed(2)}<${cEx}`);
      }
      const quad = { lb: 0, rb: 0, lf: 0, rf: 0 };
      const targetCounts = PLANT_DEFS.map(() => 0);
      for (const b of samples) {
        if (b.landX < 0 && b.landZ < 1) quad.lb++;
        else if (b.landX >= 0 && b.landZ < 1) quad.rb++;
        else if (b.landX < 0) quad.lf++;
        else quad.rf++;
        targetCounts[b.targetPlant]++;
      }
      report.check(
        `v2 空地落点（${samples.length} 次采样）：全部在 x[-2.8,2.8] z[-1.75,5.9] 内且带完整字段`,
        samples.length === 100 && inBounds && fieldsOk,
        `count=${samples.length}, inBounds=${inBounds}, fieldsOk=${fieldsOk}`
      );
      report.check(
        'v2 空地落点：下落水平漂移 ≤0.4（start→land）',
        driftOk,
        `maxDrift=${Math.max(...samples.map((b) => Math.hypot(b.startX - b.landX, b.startZ - b.landZ))).toFixed(3)}`
      );
      report.check(
        'v2 空地落点：避开植物排除区（目标株 ≥ landingMin，其余株 ≥1.0）',
        plantDistProblems.length === 0,
        plantDistProblems.length ? plantDistProblems.slice(0, 5).join('; ') : `${samples.length}/${samples.length} 合规`
      );
      report.check(
        'v2 空地落点：避开小鸡排除区（普通 ≥1.15，虫王 ≥1.5）',
        chickenDistProblems.length === 0,
        chickenDistProblems.length ? chickenDistProblems.slice(0, 5).join('; ') : `${samples.length}/${samples.length} 合规（小鸡 ${samples[0]?.chicken.x.toFixed(2)},${samples[0]?.chicken.z.toFixed(2)}）`
      );
      report.check(
        'v2 空地落点：四象限覆盖均衡（每象限 ≥6）且五株目标均被锁定',
        Object.values(quad).every((n) => n >= 6) && targetCounts.every((n) => n >= 5),
        JSON.stringify({ quad, targetCounts })
      );
      const projInfo = await page.evaluate((list) => {
        const d = window.__GAISHI_DEBUG__;
        const fury = document.querySelector('[data-testid="fury-button"]').getBoundingClientRect();
        const topbar = document.querySelector('.topbar').getBoundingClientRect();
        let bad = 0;
        const examples = [];
        for (const b of list) {
          const p = d.project(b.landX, b.landZ);
          const inside = p.visible && p.x >= 0 && p.x <= innerWidth && p.y >= 0 && p.y <= innerHeight;
          const inFury = p.x >= fury.left - 2 && p.x <= fury.right + 2 && p.y >= fury.top - 2 && p.y <= fury.bottom + 2;
          const underTop = p.y < topbar.bottom + 2;
          if (!inside || inFury || underTop) {
            bad++;
            if (examples.length < 4) examples.push({ type: b.type, land: [Number(b.landX.toFixed(2)), Number(b.landZ.toFixed(2))], p: [Math.round(p.x), Math.round(p.y)], inside, inFury, underTop });
          }
        }
        return { bad, examples };
      }, samples);
      report.check(
        'v2 空地落点投影：全部在屏幕内、不被顶栏/功夫按钮遮挡',
        projInfo.bad === 0,
        projInfo.bad ? JSON.stringify(projInfo.examples) : `${samples.length}/${samples.length} 投影合规`
      );

      // 落点预警环截图（刚生成、下落中）
      await page.evaluate(() => {
        const d = window.__GAISHI_DEBUG__;
        d.clearBugs();
        ['aphid', 'beetle', 'locust', 'moth', 'king', 'aphid', 'beetle', 'locust'].forEach((t) => d.spawnBug(t));
      });
      await sleep(140);
      shots.push(await screenshot(page, `landing-${vpName}.png`));
      await page.evaluate(() => window.__GAISHI_DEBUG__.clearBugs());

      // ---- 17. 下落不可被啄 + 落地后啄杀 ----
      await page.evaluate(() => {
        const d = window.__GAISHI_DEBUG__;
        d.clearBugs();
        d.setTarget(0, 3.4);
      });
      await waitChickenNear(page, 0, 3.4, 0.35, 8000);
      const preFall = await getState(page);
      const fallInfo = await page.evaluate(() => {
        const d = window.__GAISHI_DEBUG__;
        d.spawnBug('beetle');
        const s = d.getState();
        const b = s.bugs[s.bugs.length - 1];
        d.setTarget(b.landX, b.landZ);
        return { id: b.id, landX: b.landX, landZ: b.landZ, maxHp: b.maxHp };
      });
      // Observe each rendered frame: external polling can miss a brief landing.
      const { fallHpOk, sawCloseDuringFall, observedLandingState } = await page.evaluate(
        info => new Promise(resolve => {
          const start = performance.now();
          const result = { fallHpOk: true, sawCloseDuringFall: false, observedLandingState: null };
          const observe = () => {
            const state = window.__GAISHI_DEBUG__.getState();
            const bug = state.bugs.find(b => b.id === info.id);
            if (!bug || performance.now() - start > 7000) return resolve(result);
            if (bug.state !== 'fall') {
              result.observedLandingState = bug.state;
              return resolve(result);
            }
            if (bug.hp !== bug.maxHp) result.fallHpOk = false;
            if (Math.hypot(state.chicken.x - info.landX, state.chicken.z - info.landZ) < 0.6) result.sawCloseDuringFall = true;
            requestAnimationFrame(observe);
          };
          observe();
        }), fallInfo
      );
      let fallKilled = false;
      try {
        await waitState(page, (base) => {
          const s = window.__GAISHI_DEBUG__.getState();
          return s.kills >= base.kills + 1 && s.score > base.score;
        }, { kills: preFall.kills, score: preFall.score }, 20_000, '落地后小鸡啄杀甲虫');
        fallKilled = true;
      } catch {
        fallKilled = false;
      }
      report.check(
        'v2 下落阶段（state=fall）不可被啄：小鸡赶到落点下方仍不掉血，落地后（seek/bite）可被啄杀',
        fallHpOk && sawCloseDuringFall && (observedLandingState === 'seek' || observedLandingState === 'bite') && fallKilled,
        JSON.stringify({ fallHpOk, sawCloseDuringFall, observedLandingState, fallKilled })
      );

      // ---- 18. 落地后沿直线爬向目标植物攻击位并啃咬掉血 ----
      await page.evaluate(() => {
        const d = window.__GAISHI_DEBUG__;
        d.clearBugs();
        d.setTarget(2.8, 3.6);
      });
      await waitChickenNear(page, 2.8, 3.6, 0.35, 8000);
      const preCrawl = await getState(page);
      const locustInfo = await page.evaluate(() => {
        const d = window.__GAISHI_DEBUG__;
        d.spawnBug('locust');
        const s = d.getState();
        const b = s.bugs[s.bugs.length - 1];
        return { id: b.id, landX: b.landX, landZ: b.landZ, attackX: b.attackX, attackZ: b.attackZ, targetPlant: b.targetPlant, state: b.state, maxHp: b.maxHp };
      });
      const landToAttack = Math.hypot(locustInfo.attackX - locustInfo.landX, locustInfo.attackZ - locustInfo.landZ);
      await waitState(page, (id) => {
        const b = window.__GAISHI_DEBUG__.getState().bugs.find((x) => x.id === id);
        return b && b.state === 'seek';
      }, locustInfo.id, 10_000, '飞蝗落地进入 seek');
      const seekSnap = await page.evaluate((id) => {
        const b = window.__GAISHI_DEBUG__.getState().bugs.find((x) => x.id === id);
        return b ? { x: b.x, z: b.z, d: Math.hypot(b.x - b.attackX, b.z - b.attackZ), state: b.state } : null;
      }, locustInfo.id);
      shots.push(await screenshot(page, `crawling-${vpName}.png`));
      let crawledCloser = false;
      try {
        await waitState(page, ({ id, d0 }) => {
          const b = window.__GAISHI_DEBUG__.getState().bugs.find((x) => x.id === id);
          return !b || Math.hypot(b.x - b.attackX, b.z - b.attackZ) < d0 - 0.25;
        }, { id: locustInfo.id, d0: seekSnap.d }, 12_000, '虫子爬近攻击位');
        crawledCloser = true;
      } catch {
        crawledCloser = false;
      }
      await waitState(page, (id) => {
        const s = window.__GAISHI_DEBUG__.getState();
        const b = s.bugs.find((x) => x.id === id);
        return !b || b.state === 'bite';
      }, locustInfo.id, 20_000, '飞蝗到达攻击位进入 bite');
      const biteSnap = await page.evaluate(({ id, plantPos }) => {
        const s = window.__GAISHI_DEBUG__.getState();
        const b = s.bugs.find((x) => x.id === id);
        if (!b) return null;
        return {
          x: b.x,
          z: b.z,
          state: b.state,
          dAttack: Math.hypot(b.x - b.attackX, b.z - b.attackZ),
          dPlant: Math.hypot(b.x - plantPos[b.targetPlant][0], b.z - plantPos[b.targetPlant][1]),
          targetPlant: b.targetPlant,
        };
      }, { id: locustInfo.id, plantPos: PLANT_POS });
      let plantBitten = false;
      try {
        await waitState(page, (base) => {
          const s = window.__GAISHI_DEBUG__.getState();
          return s.plants.some((p, i) => p.hp < base[i]);
        }, preCrawl.plants.map((p) => p.hp), 12_000, '飞蝗啃咬植物掉血');
        plantBitten = true;
      } catch {
        plantBitten = false;
      }
      const afterBite = await getState(page);
      const targetIdx = locustInfo.targetPlant;
      report.check(
        'v2 落地后沿直线爬向目标植物攻击位（fall→seek→bite），到达后啃咬对应植物掉血',
        landToAttack > 0.25 &&
          locustInfo.state === 'fall' &&
          crawledCloser &&
          biteSnap &&
          biteSnap.state === 'bite' &&
          biteSnap.dAttack <= 0.35 &&
          biteSnap.dPlant >= 0.45 &&
          biteSnap.dPlant <= 1.25 &&
          plantBitten &&
          afterBite.plants[targetIdx].hp < preCrawl.plants[targetIdx].hp &&
          afterBite.plants.every((p, i) => i === targetIdx || p.hp === preCrawl.plants[i].hp),
        JSON.stringify({ landToAttack: Number(landToAttack.toFixed(2)), seekSnap, biteSnap, before: preCrawl.plants.map((p) => p.hp), after: afterBite.plants.map((p) => p.hp) })
      );
      await page.evaluate(() => window.__GAISHI_DEBUG__.clearBugs());

      // ---- 19. 完美守护结算（五株全 radiant）+ 跳过阶段不重复提示 ----
      await page.evaluate(() => {
        const d = window.__GAISHI_DEBUG__;
        d.restart();
      });
      await waitRestartReset(page, 10_000);
      await page.evaluate(() => {
        const d = window.__GAISHI_DEBUG__;
        d.freezeSpawns();
        d.clearBugs();
        d.setTime(60 - 38.1);
      });
      await waitState(page, () => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3, null, 6000, '跳阶段到 38.1s');
      await waitState(page, () => document.querySelectorAll('.stage-note').length >= 5, null, 2500, '跳阶段轻提示');
      const jumpNotes = await page.evaluate(() => [...document.querySelectorAll('.stage-note')].map((e) => e.textContent.trim()));
      report.check(
        'v2 直接跳到 38s：只触发 3 条「成熟」轻提示，不重复补发抽芽/含苞（不刷屏）',
        jumpNotes.length === 5 && jumpNotes.every((t) => t.includes('成熟')) && jumpNotes.every((t) => !t.includes('抽芽') && !t.includes('含苞')),
        JSON.stringify(jumpNotes)
      );
      await waitState(page, () => document.querySelectorAll('.stage-note').length === 0, null, 3500, '跳阶段轻提示消失');
      await setPlantHp(page, 0, 95);
      await setPlantHp(page, 1, 90);
      await setPlantHp(page, 2, 85);
      await waitPlantForm(page, 0, 'radiant', '盛放');
      await waitPlantForm(page, 1, 'radiant', '盛放');
      await waitPlantForm(page, 2, 'radiant', '盛放');
      await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.05));
      await waitUi(page, 'result', 15_000, '完美局 UI=result');
      await page.waitForSelector('[data-testid="result-screen"]:not([hidden])', { timeout: 5000 });
      await sleep(200);
      const perfect = await page.evaluate(() => {
        const q = (s) => document.querySelector(s);
        const vis = (el) => {
          if (!el) return false;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden && r.width > 0 && r.height > 0;
        };
        const lr = window.__GAISHI_DEBUG__.getState().lastResult;
        return {
          summary: lr.growthSummary,
          rank: lr.rank,
          forms: [0, 1, 2].map((i) => q(`[data-testid="result-plant-form-${i}"]`)?.textContent?.trim()),
          counts: ['radiant', 'healthy', 'stressed', 'withered'].map((k) => q(`[data-testid="growth-${k}"]`)?.textContent?.trim()),
          perfectHidden: q('[data-testid="perfect-guard"]')?.hidden,
          perfectVisible: vis(q('[data-testid="perfect-guard"]')),
          perfectText: q('[data-testid="perfect-guard"]')?.textContent?.trim(),
          growthHint: q('[data-testid="growth-hint"]')?.textContent?.trim(),
          rankHint: q('[data-testid="rank-hint"]')?.textContent?.trim(),
          cardText: q('.result-card')?.innerText || '',
        };
      });
      report.check(
        'v2 完美守护结算：五株全 radiant → growthSummary.perfect=true、显示「完美守护」、计数 5/0/0/0',
        perfect.summary.perfect === true &&
          perfect.summary.radiant === 5 &&
          perfect.summary.healthy === 0 &&
          perfect.summary.stressed === 0 &&
          perfect.summary.withered === 0 &&
          perfect.forms.every((f) => f === '华彩盛放') &&
          perfect.counts.join(',') === '5,0,0,0' &&
          perfect.perfectHidden === false &&
          perfect.perfectVisible === true &&
          perfect.perfectText === '完美守护',
        JSON.stringify({ summary: perfect.summary, forms: perfect.forms, counts: perfect.counts, perfectHidden: perfect.perfectHidden, perfectVisible: perfect.perfectVisible, perfectText: perfect.perfectText })
      );
      report.check(
        'v2 完美 + 非 S：评级仍为 A（不受成长影响），双提示文案正确',
        perfect.rank === 'A' &&
          perfect.rankHint.includes('还差 1400 分就能冲上 S') &&
          perfect.growthHint.includes('五株已全部盛放') &&
          perfect.growthHint.includes('1400') &&
          perfect.growthHint.includes('双喜临门') &&
          !/undefined|NaN/.test(perfect.cardText),
        JSON.stringify({ rank: perfect.rank, rankHint: perfect.rankHint, growthHint: perfect.growthHint })
      );
      const perfectGeo = await geometryCheck(
        page,
        ['[data-testid="result-screen"]', '[data-testid="growth-summary"]', '[data-testid="perfect-guard"]', '[data-testid="growth-hint"]', '[data-testid="restart-button"]', '[data-testid="home-button"]'],
        'result-perfect'
      );
      report.check('v2 完美守护结算层无溢出、按钮在视口内', perfectGeo.problems.length === 0, perfectGeo.problems.join('; ') || 'ok');
      shots.push(await screenshot(page, `result-perfect-${vpName}.png`));

      // 重开：完美徽标不再可见
      await page.locator('[data-testid="result-screen"] [data-testid="restart-button"]').click();
      await waitRestartReset(page, 10_000);
      const afterPerfectRestart = await page.evaluate(() => ({
        resultHidden: document.querySelector('[data-testid="result-screen"]')?.hidden,
        perfectVisible: (() => {
          const el = document.querySelector('[data-testid="perfect-guard"]');
          if (!el) return false;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden && r.width > 0 && r.height > 0;
        })(),
        bars: [...document.querySelectorAll('.plant-bar')].map((b) => ({ label: b.dataset.label, pips: b.querySelectorAll('.pip.on').length })),
      }));
      report.check(
        'v2 完美局重开后：结算层隐藏、完美徽标不再可见、血条回到幼苗/1 格',
        afterPerfectRestart.resultHidden === true && afterPerfectRestart.perfectVisible === false && afterPerfectRestart.bars.every((b) => b.label === '幼苗' && b.pips === 1),
        JSON.stringify(afterPerfectRestart)
      );

      // ---- 20. 枯萎结算（radiant / stressed / withered）+ 返回首页 ----
      await page.evaluate(() => {
        const d = window.__GAISHI_DEBUG__;
        d.freezeSpawns();
        d.clearBugs();
        d.setTime(60 - 38.1);
      });
      await waitState(page, () => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3, null, 6000, '枯萎局 stage3');
      await setPlantHp(page, 0, 90);
      await setPlantHp(page, 1, 40);
      await setPlantHp(page, 2, 0);
      await waitPlantForm(page, 0, 'radiant', '盛放');
      await waitPlantForm(page, 1, 'stressed', '受创');
      await waitPlantForm(page, 2, 'withered', '枯萎');
      await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.05));
      await waitUi(page, 'result', 15_000, '枯萎局 UI=result');
      await page.waitForSelector('[data-testid="result-screen"]:not([hidden])', { timeout: 5000 });
      await sleep(200);
      const withered = await page.evaluate(() => {
        const q = (s) => document.querySelector(s);
        const lr = window.__GAISHI_DEBUG__.getState().lastResult;
        return {
          summary: lr.growthSummary,
          rank: lr.rank,
          forms: [0, 1, 2].map((i) => q(`[data-testid="result-plant-form-${i}"]`)?.textContent?.trim()),
          counts: ['radiant', 'healthy', 'stressed', 'withered'].map((k) => q(`[data-testid="growth-${k}"]`)?.textContent?.trim()),
          perfectHidden: q('[data-testid="perfect-guard"]')?.hidden,
          perfectVisible: (() => {
            const el = q('[data-testid="perfect-guard"]');
            if (!el) return false;
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden && r.width > 0 && r.height > 0;
          })(),
          growthHint: q('[data-testid="growth-hint"]')?.textContent?.trim(),
          rankHint: q('[data-testid="rank-hint"]')?.textContent?.trim(),
          deadCards: [0, 1, 2].map((i) => q(`#result-plant-${i}`)?.classList.contains('dead')),
          cardText: q('.result-card')?.innerText || '',
          lastResultPlants: lr.plants.map((p) => [p.form, p.formName, p.finalFormName]),
        };
      });
      report.check(
        'v2 枯萎结算：形态名 华彩盛放/带伤坚持/枯萎了，计数 3/0/1/1 之和=5，完美隐藏',
        withered.forms.join('/') === '华彩盛放/带伤坚持/枯萎了' &&
          withered.counts.join(',') === '3,0,1,1' &&
          withered.counts.reduce((a, b) => a + Number(b), 0) === 5 &&
          withered.summary.perfect === false &&
          withered.summary.withered === 1 &&
          withered.perfectHidden === true &&
          withered.perfectVisible === false &&
          withered.deadCards.join(',') === 'false,false,true' &&
          withered.lastResultPlants[2][0] === 'withered' &&
          withered.lastResultPlants[2][2] === '枯萎了',
        JSON.stringify({ forms: withered.forms, counts: withered.counts, summary: withered.summary, deadCards: withered.deadCards })
      );
      report.check(
        'v2 枯萎结算（4 株存活、0 分）评级为 B，成长提示与冲 S 提示正确、无 NaN/undefined',
        withered.rank === 'B' &&
          withered.rankHint.includes('五株全活 + 1400 分') &&
          withered.growthHint.includes('少受伤才能长得盛放') &&
          !/undefined|NaN/.test(withered.cardText),
        JSON.stringify({ rank: withered.rank, rankHint: withered.rankHint, growthHint: withered.growthHint })
      );
      const witheredGeo = await geometryCheck(
        page,
        ['[data-testid="result-screen"]', '[data-testid="growth-summary"]', '[data-testid="growth-hint"]', '[data-testid="restart-button"]', '[data-testid="home-button"]'],
        'result-withered'
      );
      report.check('v2 枯萎结算层无溢出、按钮在视口内', witheredGeo.problems.length === 0, witheredGeo.problems.join('; ') || 'ok');
      shots.push(await screenshot(page, `result-withered-${vpName}.png`));

      // 返回首页
      await page.locator('[data-testid="result-screen"] [data-testid="home-button"]').click();
      await waitUi(page, 'menu', 8000, '结算返回首页 UI=menu');
      const homeInfo = await page.evaluate(() => ({
        startVisible: !document.querySelector('[data-testid="start-screen"]')?.hidden,
        resultHidden: document.querySelector('[data-testid="result-screen"]')?.hidden,
        menuBest: document.getElementById('menu-best')?.textContent?.trim(),
        bestStored: localStorage.getItem('gaishi-best-score'),
      }));
      report.check(
        'v2 结算「返回首页」回到菜单并保留最高分',
        homeInfo.startVisible && homeInfo.resultHidden && Number(homeInfo.menuBest) >= 0 && String(homeInfo.menuBest) === String(homeInfo.bestStored || '0'),
        JSON.stringify(homeInfo)
      );

      // ---- 21. 真实触摸（CDP touchStart/Move/End，z-0.46 补偿）追杀死角落地虫 ----
      const mctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'zh-CN' });
      const mpage = await mctx.newPage();
      attachConsole(mpage, bucket);
      try {
        await mpage.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await waitAppReady(mpage, 60_000);
        await mpage.locator('[data-testid="start-button"]').click();
        await waitUi(mpage, 'playing', 10_000, '触摸局 UI=playing');
        await mpage.evaluate(() => {
          const d = window.__GAISHI_DEBUG__;
          d.freezeSpawns();
          d.clearBugs();
          d.spawnBug('aphid');
          d.spawnBug('beetle');
          d.spawnBug('aphid');
        });
        await waitState(mpage, () => window.__GAISHI_DEBUG__.getState().bugs.some((b) => b.state === 'bite'), null, 30_000, '触摸局虫子落地啃咬');
        const touchBug = await mpage.evaluate(() => {
          const d = window.__GAISHI_DEBUG__;
          const s = d.getState();
          const bugs = s.bugs.filter((b) => b.state === 'bite');
          const fury = document.querySelector('[data-testid="fury-button"]').getBoundingClientRect();
          for (const b of bugs) {
            // 触摸指针在屏幕上指向 (x, z+0.46)，applyPointer 会减去 0.46 得到目标 z
            const p = d.project(b.x, b.z + 0.46);
            const el = document.elementFromPoint(p.x, p.y);
            const inFury = p.x >= fury.left && p.x <= fury.right && p.y >= fury.top && p.y <= fury.bottom;
            if (p.visible && p.x > 4 && p.x < innerWidth - 4 && p.y > 4 && p.y < innerHeight - 4 && !inFury && el && el.id === 'scene') {
              return { bug: { id: b.id, x: b.x, z: b.z, state: b.state }, target: { x: p.x, y: p.y }, chicken: { x: s.chicken.x, z: s.chicken.z } };
            }
          }
          const b = bugs[0] || s.bugs[0];
          const p = d.project(b.x, b.z + 0.46);
          return { bug: { id: b.id, x: b.x, z: b.z, state: b.state }, target: { x: p.x, y: p.y }, chicken: { x: s.chicken.x, z: s.chicken.z } };
        });
        const startPoint = await mpage.evaluate(({ x, z }) => {
          const p = window.__GAISHI_DEBUG__.project(x, z + 0.46);
          return { x: p.x, y: p.y };
        }, touchBug.chicken);
        const cdp = await mctx.newCDPSession(mpage);
        const beforeTouch = await getState(mpage);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startPoint.x, y: startPoint.y, id: 1 }] });
        const steps = 8;
        for (let i = 1; i <= steps; i++) {
          const x = startPoint.x + ((touchBug.target.x - startPoint.x) * i) / steps;
          const y = startPoint.y + ((touchBug.target.y - startPoint.y) * i) / steps;
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
          await sleep(25);
        }
        // CDP may coalesce the final move until a rendered frame on a busy GPU.
        // Keep the same 0.2-unit precision requirement and wait for its delivery.
        await waitState(mpage, (bug) => {
          const c = window.__GAISHI_DEBUG__.getState().chicken;
          return Math.hypot(c.tx - bug.x, c.tz - bug.z) <= 0.2;
        }, touchBug.bug, 5000, '最后一个触摸移动已送达').catch(() => {});
        const afterTouchMove = await getState(mpage);
        const compErr = Math.hypot(afterTouchMove.chicken.tx - touchBug.bug.x, afterTouchMove.chicken.tz - touchBug.bug.z);
        let touchKilled = false;
        try {
          await waitState(mpage, (base) => {
            const s = window.__GAISHI_DEBUG__.getState();
            return s.kills >= base.kills + 1 && s.score > base.score;
          }, { kills: beforeTouch.kills, score: beforeTouch.score }, 20_000, '触摸拖动啄杀');
          touchKilled = true;
        } catch {
          touchKilled = false;
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        const afterTouch = await getState(mpage);
        const chickenToBug = Math.hypot(afterTouch.chicken.x - touchBug.bug.x, afterTouch.chicken.z - touchBug.bug.z);
        report.check(
          'v2 真实触摸（CDP touchStart/Move/End + z-0.46 补偿）拖到落地虫位置：目标坐标命中、小鸡追上并啄杀',
          compErr <= 0.2 && touchKilled && afterTouch.kills > beforeTouch.kills && afterTouch.score > beforeTouch.score && chickenToBug <= 1.2,
          JSON.stringify({ bug: touchBug.bug, target: touchBug.target, compErr: Number(compErr.toFixed(3)), touchKilled, kills: `${beforeTouch.kills}->${afterTouch.kills}`, score: `${beforeTouch.score}->${afterTouch.score}`, chickenToBug: Number(chickenToBug.toFixed(2)) })
        );
        shots.push(await screenshot(mpage, `touch-kill-${vpName}.png`));
      } finally {
        await mctx.close().catch(() => {});
      }
    }

    // ---- 22. console / 网络 ----
    report.check('无 pageerror', bucket.pageErrors.length === 0, bucket.pageErrors.slice(0, 3).join(' | '));
    report.check('无 console error', bucket.consoleErrors.length === 0, bucket.consoleErrors.slice(0, 5).join(' | '));
    report.check('无 4xx/5xx 响应', bucket.badResponses.length === 0, bucket.badResponses.slice(0, 5).join(' | '));
    report.check('无失败网络请求', bucket.requestFailures.length === 0, bucket.requestFailures.slice(0, 5).join(' | '));

    console.log(`[perf] ${vpName} 约 ${fps} fps (headless 软渲染参考值)`);
    return {
      viewport: vpName,
      width,
      height,
      fps,
      fatal: null,
      checks: report.checks,
      issues: report.issues,
      screenshots: shots,
      console: {
        errors: bucket.consoleErrors,
        warnings: bucket.consoleWarnings,
        pageErrors: bucket.pageErrors,
        badResponses: bucket.badResponses,
        requestFailures: bucket.requestFailures,
        logCount: bucket.consoleLogs.length,
      },
    };
  } catch (err) {
    fatal = String(err && err.stack ? err.stack : err);
    console.error(`[FATAL] ${vpName}: ${fatal}`);
    try {
      shots.push(await screenshot(page, `failure-${vpName}.png`));
    } catch {
      /* noop */
    }
    report.check('该视口全流程无致命错误', false, fatal.split('\n')[0]);
    return {
      viewport: vpName,
      width,
      height,
      fatal,
      checks: report.checks,
      issues: report.issues,
      screenshots: shots,
      console: {
        errors: bucket.consoleErrors,
        warnings: bucket.consoleWarnings,
        pageErrors: bucket.pageErrors,
        badResponses: bucket.badResponses,
        requestFailures: bucket.requestFailures,
        logCount: bucket.consoleLogs.length,
      },
    };
  } finally {
    await context.close().catch(() => {});
  }
}

// ---------- 360×640 短屏专项：布局 + 血条 96px + 按钮可达 + 四角触摸可达 ----------
async function runShortLayout(browser, baseUrl) {
  const vpName = '360x640';
  const width = 360;
  const height = 640;
  const report = createReport();
  const bucket = { consoleErrors: [], consoleWarnings: [], consoleLogs: [], pageErrors: [], badResponses: [], requestFailures: [] };
  const shots = [];
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'zh-CN' });
  const page = await context.newPage();
  attachConsole(page, bucket);
  let fatal = null;
  try {
    console.log(`\n===== 视口 ${vpName} (${width}x${height}) [短屏布局 + 触摸可达] =====`);
    const resp = await page.goto(`${baseUrl}/?debug=1`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    report.check('360×640 页面 HTTP 200 加载', resp && resp.ok(), resp ? `status=${resp.status()}` : 'no response');
    await waitAppReady(page, READY_TIMEOUT_MS);
    report.check('360×640 应用就绪（开始界面 + 调试接口 + 主视觉）', true);

    const menuText = await page.evaluate(() => ({
      howto: [...document.querySelectorAll('.howto-text')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      startSub: document.querySelector('.start-btn .btn-sub')?.textContent?.trim() || '',
      howtoDisplay: getComputedStyle(document.querySelector('.howto')).display,
    }));
    report.check(
      '360×640 开始界面 v2 文案完整',
      menuText.howto.length === 3 && menuText.howto[1].includes('守护珍植') && menuText.howto[1].includes('少受伤，更盛放') && menuText.startSub.includes('养出满园盛放'),
      JSON.stringify(menuText)
    );
    const menuGeo = await geometryCheck(
      page,
      ['[data-testid="start-screen"]', '.game-title', '.sub-ribbon', '.howto', '[data-testid="start-button"]', '.best-pill', '[data-testid="sound-button"]'],
      'menu-360x640'
    );
    report.check(
      '360×640 开始界面无溢出、开始按钮完整在视口内',
      menuGeo.problems.length === 0,
      menuGeo.problems.length ? menuGeo.problems.join('; ') : `overflowX=${menuGeo.overflowX}, overflowY=${menuGeo.overflowY}`
    );
    shots.push(await screenshot(page, `menu-${vpName}.png`));

    await page.locator('[data-testid="start-button"]').click();
    await waitUi(page, 'playing', 10_000, '360×640 UI=playing');
    await page.evaluate(() => {
      const d = window.__GAISHI_DEBUG__;
      d.freezeSpawns();
      d.clearBugs();
      d.setTime(60 - 38.1);
    });
    await waitState(page, () => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3, null, 6000, '360×640 stage3');
    await setPlantHp(page, 0, 90);
    await setPlantHp(page, 1, 60);
    await setPlantHp(page, 2, 0);
    await waitPlantForm(page, 0, 'radiant', '盛放');
    await waitPlantForm(page, 1, 'healthy', '茁壮');
    await waitPlantForm(page, 2, 'withered', '枯萎');
    await sleep(200);

    const bars = await plantBars(page);
    const layout = await barsLayoutCheck(page, width, height);
    report.check(
      '360×640 血条：五株 96px、互不重叠、不被顶栏/功夫按钮遮挡、无溢出',
      layout.widths.every((w) => w >= 94 && w <= 98) && !layout.overlap && !layout.furyOverlap && layout.inViewport && layout.belowTopbar && layout.overflowX <= 1 && layout.overflowY <= 1,
      JSON.stringify({ widths: layout.widths, overlap: layout.overlap, furyOverlap: layout.furyOverlap, minTop: layout.minTop, maxBottom: layout.maxBottom, inViewport: layout.inViewport, belowTopbar: layout.belowTopbar })
    );
    report.check(
      '360×640 血条标签与 4 格：盛放/茁壮/枯萎、各 4 格亮',
      bars.map((b) => b.label).join('/') === '盛放/茁壮/枯萎/盛放/盛放' && bars.every((b) => b.pipsTotal === 4 && b.pipsOn === 4 && b.growthAria.includes('4/4：成熟')),
      JSON.stringify(bars.map((b) => [b.label, b.form, b.pipsOn, b.hpText]))
    );
    shots.push(await screenshot(page, `gameplay-${vpName}.png`));

    // 四角真实触摸可达（含 z-0.46 补偿），验证 360×640 最远落点也可触达
    const cdp = await context.newCDPSession(page);
    const corners = [
      [2.6, 5.9],
      [-2.6, 5.9],
      [2.6, -1.75],
      [-2.6, -1.75],
    ];
    const cornerResults = [];
    for (const [cx, cz] of corners) {
      const p = await page.evaluate(({ cx, cz }) => {
        const pt = window.__GAISHI_DEBUG__.project(cx, cz + 0.46);
        const el = document.elementFromPoint(pt.x, pt.y);
        return { x: pt.x, y: pt.y, visible: pt.visible, hit: el ? { tag: el.tagName, id: el.id, testid: el.getAttribute('data-testid') } : null };
      }, { cx, cz });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
      await sleep(40);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      let reached = false;
      try {
        await waitState(page, ({ cx, cz }) => {
          const c = window.__GAISHI_DEBUG__.getState().chicken;
          return Math.hypot(c.tx - cx, c.tz - cz) <= 0.15;
        }, { cx, cz }, 4000, `触摸角点 (${cx},${cz})`);
        reached = true;
      } catch {
        reached = false;
      }
      const c = (await getState(page)).chicken;
      cornerResults.push({ corner: [cx, cz], screen: [Math.round(p.x), Math.round(p.y)], visible: p.visible, hit: p.hit?.id || p.hit?.tag, reached, tx: Number(c.tx.toFixed(2)), tz: Number(c.tz.toFixed(2)) });
    }
    report.check(
      '360×640 四角最远落点（x=±2.6、z=5.9/-1.75 + 0.46 补偿）触摸均可精确到达（屏幕内且命中画布）',
      cornerResults.every((r) => r.visible && r.hit === 'scene' && r.reached),
      JSON.stringify(cornerResults)
    );

    await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.05));
    await waitUi(page, 'result', 15_000, '360×640 UI=result');
    await page.waitForSelector('[data-testid="result-screen"]:not([hidden])', { timeout: 5000 });
    await sleep(200);
    const res = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const vis = (el) => {
        if (!el) return false;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden && r.width > 0 && r.height > 0;
      };
      const rb = q('[data-testid="restart-button"]').getBoundingClientRect();
      const hb = q('[data-testid="home-button"]').getBoundingClientRect();
      const card = q('.result-card').getBoundingClientRect();
      return {
        rank: q('[data-testid="result-rank"]')?.textContent?.trim(),
        forms: [0, 1, 2].map((i) => q(`[data-testid="result-plant-form-${i}"]`)?.textContent?.trim()),
        counts: ['radiant', 'healthy', 'stressed', 'withered'].map((k) => q(`[data-testid="growth-${k}"]`)?.textContent?.trim()),
        perfectVisible: vis(q('[data-testid="perfect-guard"]')),
        growthSummaryVisible: vis(q('[data-testid="growth-summary"]')),
        restart: { left: rb.left, right: rb.right, top: rb.top, bottom: rb.bottom },
        home: { left: hb.left, right: hb.right, top: hb.top, bottom: hb.bottom },
        card: { left: card.left, right: card.right, top: card.top, bottom: card.bottom },
        overlayScrollable: q('[data-testid="result-screen"]').scrollHeight > q('[data-testid="result-screen"]').clientHeight + 2,
        overflowX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth,
        overflowY: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - innerHeight,
        cardText: q('.result-card')?.innerText || '',
      };
    });
    report.check(
      '360×640 结算：成长成果/形态名/计数正确（华彩盛放/茁壮成长/枯萎了，3/1/0/1）',
      res.growthSummaryVisible && res.forms.join('/') === '华彩盛放/茁壮成长/枯萎了' && res.counts.join(',') === '3,1,0,1' && !res.perfectVisible,
      JSON.stringify({ forms: res.forms, counts: res.counts, perfectVisible: res.perfectVisible })
    );
    report.check(
      '360×640 结算：按钮完整可见可点（再守一局/返回首页在视口内），无横向/纵向溢出、无需滚动',
      res.restart.left >= 0 && res.restart.right <= width && res.restart.top >= 0 && res.restart.bottom <= height && res.home.left >= 0 && res.home.right <= width && res.home.bottom <= height && res.overflowX <= 1 && res.overflowY <= 1 && !res.overlayScrollable && !/undefined|NaN/.test(res.cardText),
      JSON.stringify({ restart: res.restart, home: res.home, card: res.card, overlayScrollable: res.overlayScrollable, overflowX: res.overflowX, overflowY: res.overflowY })
    );
    shots.push(await screenshot(page, `result-${vpName}.png`));

    await page.locator('[data-testid="result-screen"] [data-testid="restart-button"]').click();
    await waitRestartReset(page, 10_000);
    const restarted = await getState(page);
    const restartBars = await plantBars(page);
    report.check(
      '360×640 重开按钮可用且状态/血条重置（幼苗/1 格/100 血）',
      restarted.timeLeft > 55 && restarted.score === 0 && restarted.plants.every((p) => p.hp === 100 && p.stage === 0 && p.form === 'radiant') && restartBars.every((b) => b.label === '幼苗' && b.pipsOn === 1 && b.hpText === '100'),
      JSON.stringify({ timeLeft: Number(restarted.timeLeft.toFixed(2)), score: restarted.score, bars: restartBars.map((b) => [b.label, b.pipsOn]) })
    );

    report.check('360×640 无 pageerror', bucket.pageErrors.length === 0, bucket.pageErrors.slice(0, 3).join(' | '));
    report.check('360×640 无 console error', bucket.consoleErrors.length === 0, bucket.consoleErrors.slice(0, 5).join(' | '));
    report.check('360×640 无 4xx/5xx 响应', bucket.badResponses.length === 0, bucket.badResponses.slice(0, 5).join(' | '));
    report.check('360×640 无失败网络请求', bucket.requestFailures.length === 0, bucket.requestFailures.slice(0, 5).join(' | '));

    return {
      viewport: vpName,
      width,
      height,
      fps: null,
      fatal: null,
      checks: report.checks,
      issues: report.issues,
      screenshots: shots,
      console: {
        errors: bucket.consoleErrors,
        warnings: bucket.consoleWarnings,
        pageErrors: bucket.pageErrors,
        badResponses: bucket.badResponses,
        requestFailures: bucket.requestFailures,
        logCount: bucket.consoleLogs.length,
      },
    };
  } catch (err) {
    fatal = String(err && err.stack ? err.stack : err);
    console.error(`[FATAL] ${vpName}: ${fatal}`);
    try {
      shots.push(await screenshot(page, `failure-${vpName}.png`));
    } catch {
      /* noop */
    }
    report.check('360×640 全流程无致命错误', false, fatal.split('\n')[0]);
    return {
      viewport: vpName,
      width,
      height,
      fps: null,
      fatal,
      checks: report.checks,
      issues: report.issues,
      screenshots: shots,
      console: {
        errors: bucket.consoleErrors,
        warnings: bucket.consoleWarnings,
        pageErrors: bucket.pageErrors,
        badResponses: bucket.badResponses,
        requestFailures: bucket.requestFailures,
        logCount: bucket.consoleLogs.length,
      },
    };
  } finally {
    await context.close().catch(() => {});
  }
}

async function main() {
  const startedAt = new Date().toISOString();
  let server;
  try {
    server = await ensureServer();
  } catch (err) {
    console.error(`[FATAL] 开发服务器不可用: ${err.message}`);
    process.exit(2);
  }
  console.log(`[server] 使用 ${BASE_URL}（${server.spawned ? '本脚本启动' : '已监听'}）`);

  if (!fs.existsSync(CHROME_PATH)) {
    console.error(`[FATAL] 找不到 Chrome: ${CHROME_PATH}`);
    process.exit(2);
  }

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--disable-gpu-sandbox',
      '--no-sandbox',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });

  const results = [];
  try {
    results.push(await runMainFlow(browser, '390x844', 390, 844, true, BASE_URL));
    results.push(await runMainFlow(browser, '360x800', 360, 800, false, BASE_URL));
    results.push(await runShortLayout(browser, BASE_URL));
  } finally {
    await browser.close().catch(() => {});
    if (server && server.spawned && server.child && !server.child.killed) {
      try {
        if (process.platform === 'win32') spawn('taskkill', ['/PID', String(server.child.pid), '/T', '/F']);
        else process.kill(-server.child.pid, 'SIGTERM');
      } catch {
        /* noop */
      }
    }
  }

  const allChecks = results.flatMap((r) => r.checks.map((c) => ({ ...c, viewport: r.viewport })));
  const passed = allChecks.filter((c) => c.pass).length;
  const failed = allChecks.filter((c) => !c.pass).length;
  const summary = {
    version: 'v2.3',
    startedAt,
    finishedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    totalChecks: allChecks.length,
    passed,
    failed,
    ok: failed === 0 && results.every((r) => !r.fatal),
    results,
  };
  fs.writeFileSync(path.join(__dirname, 'last-run.json'), JSON.stringify(summary, null, 2), 'utf8');

  console.log(`\n===== 汇总 =====`);
  console.log(`通过 ${passed}/${allChecks.length}，失败 ${failed}`);
  for (const r of results) {
    console.log(`- ${r.viewport}: ${r.checks.filter((c) => c.pass).length}/${r.checks.length} 通过, consoleErrors=${r.console.errors.length}, pageErrors=${r.console.pageErrors.length}, badResponses=${r.console.badResponses.length}, fps≈${r.fps ?? 'n/a'}`);
    if (r.fatal) console.log(`  FATAL: ${r.fatal.split('\n')[0]}`);
    if (r.issues?.length) for (const issue of r.issues) console.log(`  ISSUE: ${issue}`);
  }
  console.log(`截图目录: tests/screenshots/`);
  process.exit(summary.ok ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL] 未捕获异常', err);
  process.exit(2);
});
