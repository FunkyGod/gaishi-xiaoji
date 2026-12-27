// Lead end-to-end interaction verification (real mouse/keyboard + debug helpers)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] || 'http://127.0.0.1:5174';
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

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name} ${extra}`);
  }
}

const errors = [];
const badResponses = [];
async function newPage(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`);
  });
  page.on('requestfailed', (r) => badResponses.push(`FAILED ${r.url()} ${r.failure()?.errorText}`));
  return { ctx, page };
}
const state = (page) => page.evaluate(() => window.__GAISHI_DEBUG__.getState());

const { ctx, page } = await newPage(390, 844);
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(700);

console.log('1) 开始界面与音效开关');
{
  const m = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
    const art = document.getElementById('key-art');
    return {
      state: document.getElementById('app').dataset.state,
      startVisible: !document.querySelector('[data-testid=start-screen]').hidden,
      startBtn: r('[data-testid=start-button]'),
      title: r('.game-title'),
      howto: r('.howto'),
      sound: r('[data-testid=sound-button]'),
      art: { ok: art.complete && art.naturalWidth > 0, w: art.naturalWidth, h: art.naturalHeight },
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      overflowY: document.documentElement.scrollHeight > window.innerHeight,
      titleText: document.querySelector('.game-title').textContent.replace(/\s+/g, ''),
    };
  });
  check('初始 data-state=menu', m.state === 'menu');
  check('开始界面可见', m.startVisible);
  check('主视觉 1080×1920 加载成功', m.art.ok && m.art.w === 1080 && m.art.h === 1920, JSON.stringify(m.art));
  check('标题为 盖世小鸡', m.titleText === '盖世小鸡', m.titleText);
  check('开始按钮完整在视口内', m.startBtn.y >= 0 && m.startBtn.bottom <= 844 && m.startBtn.x >= 0 && m.startBtn.right <= 390, JSON.stringify(m.startBtn));
  check('玩法提示完整在视口内', m.howto.y >= 0 && m.howto.bottom <= 844, JSON.stringify(m.howto));
  check('无页面溢出', !m.overflowX && !m.overflowY);
  check('音效按钮不遮挡标题', m.sound.x > m.title.right + 2 || m.sound.y > m.title.bottom, `${JSON.stringify(m.sound)} vs ${JSON.stringify(m.title)}`);

  const label0 = await page.getByTestId('sound-button').getAttribute('aria-label');
  await page.getByTestId('sound-button').click();
  const label1 = await page.getByTestId('sound-button').getAttribute('aria-label');
  const stMuted = await state(page);
  await page.getByTestId('sound-button').click();
  const label2 = await page.getByTestId('sound-button').getAttribute('aria-label');
  const stUnmuted = await state(page);
  check('音效按钮可切换 开→关→开', label0 === '音效：开' && label1 === '音效：关' && label2 === '音效：开', `${label0}/${label1}/${label2}`);
  check('静音状态写入 debug state', stMuted.muted === true && stUnmuted.muted === false);
}

console.log('2) 开始游戏 + 键盘/鼠标拖动');
{
  await page.getByTestId('start-button').click();
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing', null, { timeout: 5000 });
  await page.waitForTimeout(350);
  check('点击开始进入 playing', (await state(page)).mode === 'playing');
  check('HUD 可见、开始界面隐藏', await page.evaluate(() => !document.getElementById('game-hud').hidden && document.getElementById('start-screen').hidden));
  const s0 = await state(page);
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction((x0) => window.__GAISHI_DEBUG__.getState().chicken.x > x0 + 0.25, s0.chicken.x, { timeout: 5000 }).catch(() => {});
  await page.keyboard.up('ArrowRight');
  const s1 = await state(page);
  check('键盘→使小鸡向右移动', s1.chicken.x > s0.chicken.x + 0.15, `x0=${s0.chicken.x.toFixed(2)} x1=${s1.chicken.x.toFixed(2)}`);
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction((z0) => window.__GAISHI_DEBUG__.getState().chicken.z < z0 - 0.2, s1.chicken.z, { timeout: 5000 }).catch(() => {});
  await page.keyboard.up('ArrowUp');
  const s2 = await state(page);
  check('键盘↑使小鸡向上（z 减小）移动', s2.chicken.z < s1.chicken.z - 0.12, `z1=${s1.chicken.z.toFixed(2)} z2=${s2.chicken.z.toFixed(2)}`);

  // 鼠标拖动到世界坐标 (1.6, 2.2)
  const targetScreen = await page.evaluate(() => window.__GAISHI_DEBUG__.project(1.6, 2.2));
  const box = await page.locator('#scene').boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(targetScreen.x, targetScreen.y, { steps: 8 });
  await page.waitForFunction(() => {
    const c = window.__GAISHI_DEBUG__.getState().chicken;
    return Math.abs(c.tx - 1.6) < 0.2 && Math.abs(c.tz - 2.2) < 0.25;
  }, null, { timeout: 5000 }).catch(() => {});
  const s3 = await state(page);
  await page.mouse.up();
  check('鼠标拖动更新小鸡目标点', Math.abs(s3.chicken.tx - 1.6) < 0.22 && Math.abs(s3.chicken.tz - 2.2) < 0.28, `tx=${s3.chicken.tx.toFixed(2)} tz=${s3.chicken.tz.toFixed(2)}`);
  await page.waitForFunction(() => {
    const c = window.__GAISHI_DEBUG__.getState().chicken;
    return Math.abs(c.x - 1.6) < 0.35 && Math.abs(c.z - 2.2) < 0.35;
  }, null, { timeout: 6000 }).catch(() => {});
  const s4 = await state(page);
  check('小鸡平滑跟随到目标点', Math.hypot(s4.chicken.x - 1.6, s4.chicken.z - 2.2) < 0.45, `x=${s4.chicken.x.toFixed(2)} z=${s4.chicken.z.toFixed(2)}`);
}

console.log('3) 自动啄食（真实指针跟随 + 自动出啄）');
{
  await page.evaluate(() => window.__GAISHI_DEBUG__.spawnBug('aphid'));
  // 等待这只虫落地并开始移动
  await page.waitForFunction(() => {
    const s = window.__GAISHI_DEBUG__.getState();
    return s.bugs.some((b) => b.state !== 'fall');
  }, null, { timeout: 12000 });
  const box = await page.locator('#scene').boundingBox();
  // 按住鼠标持续追最近的落地虫
  let down = false;
  let killed = false;
  for (let i = 0; i < 45; i++) {
    const info = await page.evaluate(() => {
      const s = window.__GAISHI_DEBUG__.getState();
      const bugs = s.bugs.filter((b) => b.state !== 'fall');
      if (!bugs.length) return { done: s.kills > 0, kills: s.kills, score: s.score, p: null };
      bugs.sort((a, b) => Math.hypot(a.x - s.chicken.x, a.z - s.chicken.z) - Math.hypot(b.x - s.chicken.x, b.z - s.chicken.z));
      const p = window.__GAISHI_DEBUG__.project(bugs[0].x, bugs[0].z);
      return { done: s.kills > 0, kills: s.kills, score: s.score, p, bug: { x: bugs[0].x, z: bugs[0].z, state: bugs[0].state, id: bugs[0].id } };
    });
    if (info.done) { killed = true; break; }
    if (info.p) {
      const px = Math.max(box.x + 6, Math.min(box.x + box.width - 6, info.p.x));
      const py = Math.max(box.y + 80, Math.min(box.y + box.height - 110, info.p.y));
      if (!down) {
        await page.mouse.move(px, py);
        await page.mouse.down();
        down = true;
      } else {
        await page.mouse.move(px, py, { steps: 2 });
      }
    }
    await page.waitForTimeout(90);
  }
  if (down) await page.mouse.up();
  const s = await state(page);
  check('真实拖动靠近虫子后自动啄食产生击杀', killed || s.kills > 0, `kills=${s.kills} score=${s.score}`);
  check('击杀后有分数与连击', s.score >= 10 && s.combo >= 1, `score=${s.score} combo=${s.combo}`);
  check('HUD 分数显示同步', (await page.getByTestId('score').textContent()) === String(s.score), `hud=${await page.getByTestId('score').textContent()}`);
  await page.screenshot({ path: path.join(OUT, '11-e2e-pecking.png') });
}

console.log('4) 植物受击 / 血条 / 警告');
{
  // 把鸡拉远，放一只甲虫去啃植物
  const far = await page.evaluate(() => window.__GAISHI_DEBUG__.project(-2.6, 3.7));
  const box = await page.locator('#scene').boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(far.x, far.y, { steps: 6 });
  await page.mouse.up();
  await page.evaluate(() => {
    window.__GAISHI_DEBUG__.spawnBug('beetle');
    window.__GAISHI_DEBUG__.spawnBug('locust');
  });
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants.some((p) => p.hp < 100), null, { timeout: 16000 }).catch(() => {});
  const s = await state(page);
  const damaged = s.plants.filter((p) => p.hp < 100);
  check('虫子落到植物上会啃咬掉血', damaged.length > 0, JSON.stringify(s.plants.map((p) => p.hp)));
  if (damaged.length) {
    const idx = s.plants.indexOf(damaged[0]);
    const bar = page.locator(`[data-testid=plant-health-${idx}]`);
    const text = await bar.locator('.plant-hp-text').textContent();
    const width = await bar.locator('.plant-hp-fill').evaluate((el) => el.style.width);
    check('植物血条文本同步当前血量', text === String(Math.ceil(damaged[0].hp)), `text=${text} hp=${damaged[0].hp}`);
    check('植物血条宽度同步减少', parseFloat(width) < 100 && Math.abs(parseFloat(width) - damaged[0].hp) < 1, `width=${width}`);
  }
  await page.screenshot({ path: path.join(OUT, '12-e2e-plant-hit.png') });
}

console.log('5) 功夫值满 / 金翅旋风');
{
  await page.evaluate(() => window.__GAISHI_DEBUG__.forceFury());
  await page.waitForFunction(() => document.querySelector('[data-testid=fury-button]').classList.contains('ready'), null, { timeout: 5000 });
  const s0 = await state(page);
  const readyInfo = await page.evaluate(() => ({
    aria: document.querySelector('[data-testid=fury-button]').getAttribute('aria-label'),
    now: document.querySelector('[data-testid=fury-meter]').getAttribute('aria-valuenow'),
    tag: document.getElementById('fury-ready-tag').classList.contains('show'),
  }));
  check('满槽后 fury 按钮进入 ready 并显示就绪标签', s0.fury >= 100 && readyInfo.tag && readyInfo.aria.includes('已蓄满'), JSON.stringify(readyInfo));
  check('fury-meter aria-valuenow=100', readyInfo.now === '100', readyInfo.now);
  await page.screenshot({ path: path.join(OUT, '13-e2e-fury-ready.png') });
  await page.getByTestId('fury-button').click();
  await page.waitForTimeout(60);
  await page.screenshot({ path: path.join(OUT, '14-e2e-fury-active.png') });
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().fury === 0, null, { timeout: 4000 }).catch(() => {});
  const s1 = await state(page);
  check('点击功夫后功夫值清零', s1.fury < 100 && s1.fury === 0, `fury=${s1.fury}`);
  check('旋风清场并增加分数', s1.score > s0.score, `before=${s0.score} after=${s1.score}`);
  check('连击在旋风中延续/增长', s1.combo >= s0.combo, `combo ${s0.combo}→${s1.combo}`);
}

console.log('6) 暂停 / 继续 / 暂停层按钮唯一性');
{
  await page.getByTestId('pause-button').click();
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'paused', null, { timeout: 3000 });
  const p0 = await state(page);
  await page.waitForTimeout(450);
  const p1 = await state(page);
  check('暂停冻结倒计时', p0.timeLeft === p1.timeLeft, `${p0.timeLeft} vs ${p1.timeLeft}`);
  const pauseVisible = await page.evaluate(() => ({
    overlay: !document.getElementById('pause-overlay').hidden,
    restartBtns: [...document.querySelectorAll('[data-testid=restart-button]')].filter((e) => e.offsetParent !== null).length,
    homeBtns: [...document.querySelectorAll('[data-testid=home-button]')].filter((e) => e.offsetParent !== null).length,
  }));
  check('暂停层可见且 restart/home 各仅一个可见', pauseVisible.overlay && pauseVisible.restartBtns === 1 && pauseVisible.homeBtns === 1, JSON.stringify(pauseVisible));
  await page.screenshot({ path: path.join(OUT, '15-e2e-pause.png') });
  await page.getByTestId('resume-button').click();
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing', null, { timeout: 3000 });
  await page.waitForFunction((t0) => window.__GAISHI_DEBUG__.getState().timeLeft < t0 - 0.05, p1.timeLeft, { timeout: 5000 }).catch(() => {});
  const p2 = await state(page);
  check('继续后恢复计时', p2.mode === 'playing' && p2.timeLeft < p1.timeLeft, `${p1.timeLeft} → ${p2.timeLeft}`);
}

console.log('7) 结算与重开');
{
  const before = await state(page);
  await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.04));
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'result', null, { timeout: 5000 });
  const r = await state(page);
  const ui = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const rect = (s) => { const b = q(s).getBoundingClientRect(); return { y: b.y, bottom: b.bottom, x: b.x, right: b.right, h: b.height }; };
    return {
      score: q('[data-testid=result-score]').textContent,
      rank: q('[data-testid=result-rank]').textContent,
      title: q('#result-title').textContent,
      card: rect('.result-card'),
      restartBtns: [...document.querySelectorAll('[data-testid=restart-button]')].filter((e) => e.offsetParent !== null).length,
      homeBtns: [...document.querySelectorAll('[data-testid=home-button]')].filter((e) => e.offsetParent !== null).length,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      overflowY: document.documentElement.scrollHeight > window.innerHeight,
      cardScroll: q('.result-card').scrollHeight > q('.result-card').clientHeight + 2,
      aliveText: q('#result-alive').textContent,
    };
  });
  check('倒计时归零进入结算', r.mode === 'result' && r.timeLeft === 0);
  check('结算分数与状态一致', ui.score === String(r.score), `${ui.score} vs ${r.score}`);
  check('结算评级 S/A/B/C', ['S', 'A', 'B', 'C'].includes(ui.rank) && ui.rank === r.lastResult.rank, `${ui.rank}/${r.lastResult.rank}`);
  check('结算卡完整在视口内且不溢出', ui.card.y >= 0 && ui.card.bottom <= 844 && !ui.overflowX && !ui.overflowY && !ui.cardScroll, JSON.stringify(ui.card));
  check('结算层 restart/home 各仅一个可见', ui.restartBtns === 1 && ui.homeBtns === 1, JSON.stringify(ui));
  await page.screenshot({ path: path.join(OUT, '16-e2e-result.png') });
  await page.getByTestId('restart-button').click();
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing', null, { timeout: 3000 });
  const rr = await state(page);
  check('再守一局状态完全重置', rr.score === 0 && rr.kills === 0 && rr.combo === 0 && rr.fury === 0 && rr.plants.every((p) => p.hp === 100 && p.alive), JSON.stringify({ score: rr.score, kills: rr.kills, plants: rr.plants.map((p) => p.hp) }));
  check('重开后时间从 60 重新倒计时', rr.timeLeft > 58, `time=${rr.timeLeft}`);
  const hudScore = await page.getByTestId('score').textContent();
  const hudTimer = await page.getByTestId('timer').textContent();
  check('HUD 分数/倒计时同步重置', hudScore === '0' && Number(hudTimer) >= 58, `score=${hudScore} timer=${hudTimer}`);
}

console.log('8) 360×800 与小屏 360×640');
{
  const { ctx: ctx2, page: page2 } = await newPage(360, 800);
  await page2.goto(BASE, { waitUntil: 'networkidle' });
  await page2.waitForTimeout(500);
  const m = await page2.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x, y: b.y, right: b.right, bottom: b.bottom, w: b.width, h: b.height }; };
    return { startBtn: r('[data-testid=start-button]'), howto: r('.howto'), title: r('.game-title'), overflowX: document.documentElement.scrollWidth > innerWidth, overflowY: document.documentElement.scrollHeight > innerHeight };
  });
  check('360×800 开始界面无溢出且按钮在视口内', !m.overflowX && !m.overflowY && m.startBtn.bottom <= 800 && m.startBtn.right <= 360 && m.howto.bottom < m.startBtn.y, JSON.stringify(m));
  await page2.screenshot({ path: path.join(OUT, '17-360-menu.png') });
  await page2.getByTestId('start-button').click();
  await page2.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
  await page2.evaluate(() => window.__GAISHI_DEBUG__.spawnBug('aphid'));
  await page2.waitForTimeout(1400);
  const play = await page2.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x, y: b.y, right: b.right, bottom: b.bottom, w: b.width, h: b.height }; };
    const bars = [...document.querySelectorAll('.plant-bar')].map((e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; });
    const overlap = (a, b) => !(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y);
    const topbar = r('.topbar');
    const fury = r('[data-testid=fury-button]');
    const sound = r('[data-testid=sound-button]');
    return {
      bars, fury, sound, timer: r('#timer-pill'),
      overflowX: document.documentElement.scrollWidth > innerWidth, overflowY: document.documentElement.scrollHeight > innerHeight,
      barOverlap: bars.some((a, i) => bars.some((b, j) => j > i && !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t))),
      furyOverlapBar: bars.some((b) => !(b.r <= fury.x || fury.right <= b.l || b.b <= fury.y || fury.bottom <= b.t)),
      furyRightGap: innerWidth - fury.right, furyBottomGap: innerHeight - fury.bottom,
    };
  });
  check('360×800 游戏中无溢出', !play.overflowX && !play.overflowY);
  check('360×800 五株植物血条互不重叠', play.bars.length === 5 && !play.barOverlap, JSON.stringify(play.bars));
  check('功夫按钮不遮挡血条、在安全区内', !play.furyOverlapBar && play.furyRightGap >= 8 && play.furyBottomGap >= 12, JSON.stringify(play.fury));
  await page2.screenshot({ path: path.join(OUT, '18-360-play.png') });
  await ctx2.close();

  const { ctx: ctx3, page: page3 } = await newPage(360, 640);
  await page3.goto(BASE, { waitUntil: 'networkidle' });
  await page3.waitForTimeout(500);
  const small = await page3.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x, y: b.y, right: b.right, bottom: b.bottom, w: b.width, h: b.height }; };
    return { startBtn: r('[data-testid=start-button]'), title: r('.game-title'), sound: r('[data-testid=sound-button]'), howto: document.querySelector('.howto').offsetParent !== null, overflowX: document.documentElement.scrollWidth > innerWidth, overflowY: document.documentElement.scrollHeight > innerHeight };
  });
  check('360×640 小屏开始按钮/标题/音效完整可见', !small.overflowX && !small.overflowY && small.startBtn.bottom <= 640 && small.startBtn.right <= 360 && small.title.y >= 0, JSON.stringify(small));
  await page3.screenshot({ path: path.join(OUT, '19-360x640-menu.png') });
  await page3.getByTestId('start-button').click();
  await page3.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
  await page3.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.04));
  await page3.waitForFunction(() => document.getElementById('app').dataset.state === 'result', null, { timeout: 5000 });
  const smallResult = await page3.evaluate(() => {
    const card = document.querySelector('.result-card');
    const b = card.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, scroll: card.scrollHeight > card.clientHeight + 2, restart: (() => { const r = document.querySelector('[data-testid=restart-button]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; })(), overlayScroll: document.querySelector('.overlay').scrollHeight > document.querySelector('.overlay').clientHeight + 2 };
  });
  check('360×640 结算卡可通过滚动/布局完整触达按钮', smallResult.restart.bottom <= 640 || smallResult.overlayScroll, JSON.stringify(smallResult));
  await page3.screenshot({ path: path.join(OUT, '20-360x640-result.png') });
  await ctx3.close();
}

console.log('9) 控制台与资源');
{
  check('无 console error / pageerror', errors.length === 0, JSON.stringify(errors.slice(0, 5)));
  check('无 4xx/失败资源请求', badResponses.length === 0, JSON.stringify(badResponses.slice(0, 5)));
}

console.log(`\nE2E RESULT: ${passed} passed, ${failed} failed`);
await ctx.close();
await browser.close();
if (failed > 0) process.exitCode = 1;
