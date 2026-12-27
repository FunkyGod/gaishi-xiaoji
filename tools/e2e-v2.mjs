// Lead v2.0 end-to-end verification: landing anywhere, growth/forms, result growth summary, real touch drag
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { PLANT_DEFS, LANDING } from '../src/game/config.js';

const BASE = process.argv[2] || 'http://127.0.0.1:5180';
const OUT = path.resolve('tools/out');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required',
  ],
});
let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}
const errors = [], badResponses = [];
async function newPage(w, h, mobile = true) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: mobile, isMobile: mobile });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`); });
  return { ctx, page };
}
const state = (page) => page.evaluate(() => window.__GAISHI_DEBUG__.getState());
const bars = (page) => page.evaluate(() => [...document.querySelectorAll('.plant-bar')].map((b) => ({
  testid: b.dataset.testid || b.getAttribute('data-testid'), label: b.dataset.label, stage: b.dataset.stage, form: b.dataset.form,
  formText: b.querySelector('.plant-form')?.textContent, hp: b.querySelector('.plant-hp-text')?.textContent,
  pips: [...b.querySelectorAll('.pip')].filter((p) => p.classList.contains('on')).length,
  pipsTotal: b.querySelectorAll('.pip').length,
  growthAria: b.querySelector('.plant-growth')?.getAttribute('aria-label'),
  aria: b.getAttribute('aria-label'),
  rect: (() => { const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; })(),
})));

const { ctx, page } = await newPage(390, 844);
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);

console.log('1) v2 开始界面文案与基础布局');
{
  const info = await page.evaluate(() => ({
    howto: [...document.querySelectorAll('.howto-text')].map((e) => e.textContent.trim()),
    sub: document.querySelector('.start-btn .btn-sub')?.textContent,
    foot: document.querySelector('.start-foot')?.textContent,
    overflowX: document.documentElement.scrollWidth > innerWidth,
    overflowY: document.documentElement.scrollHeight > innerHeight,
  }));
  check('玩法提示更新为「守护珍植 / 少受伤，更盛放」', info.howto[1]?.includes('守护珍植') && info.howto[1]?.includes('少受伤，更盛放'), JSON.stringify(info.howto));
  check('开始按钮副文案体现养出满园盛放', info.sub?.includes('养出满园盛放'), info.sub);
  check('开始界面无溢出', !info.overflowX && !info.overflowY);
}

console.log('2) 植物生长阶段、四格生长点与形态标签（真实 UI）');
{
  await page.getByTestId('start-button').click();
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); });
  await page.waitForTimeout(250);
  let b = await bars(page);
  let s = await state(page);
  check('开局五株为幼苗、1 格亮、radiant/盛放、100 血', b.every((x) => x.label === '幼苗' && x.pips === 1 && x.pipsTotal === 4 && x.form === 'radiant' && x.formText === '幼苗' && x.hp === '100') && s.plants.every((p) => p.stage === 0 && p.form === 'radiant' && p.growth <= 0.08 && p.hp === 100), JSON.stringify({ b: b[0], p: s.plants[0] }));

  // 8 秒：抽芽 + 每株独立轻提示（不用顶部 toast）
  await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(51.85));
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 1, null, { timeout: 5000 });
  await page.waitForFunction(() => document.querySelectorAll('.stage-note').length >= 3, null, { timeout: 1500 }).catch(() => {});
  const noteInfo = await page.evaluate(() => ({
    notes: [...document.querySelectorAll('.stage-note')].map((e) => e.textContent),
    toast: document.getElementById('toast').textContent,
    toastShown: document.getElementById('toast').classList.contains('show'),
  }));
  b = await bars(page);
  check('8 秒：五株标签变为「抽芽」、2 格亮、stage=1', b.every((x) => x.label === '抽芽' && x.pips === 2 && x.stage === '1'), JSON.stringify(b[0]));
  check('阶段提升出现 5 条独立轻提示（星辉兰/虹彩果/月露藤 · 抽芽）', noteInfo.notes.length === 5 && noteInfo.notes.every((t) => t.includes('抽芽')) && noteInfo.notes.some((t) => t.startsWith('星辉兰')) && noteInfo.notes.some((t) => t.startsWith('虹彩果')) && noteInfo.notes.some((t) => t.startsWith('月露藤')), JSON.stringify(noteInfo));
  check('阶段轻提示不占用顶部 toast 通道', !noteInfo.toastShown, `toast=${noteInfo.toast} shown=${noteInfo.toastShown}`);
  await page.screenshot({ path: path.join(OUT, '50-v2-stage-note.png') });

  // 22 秒：含苞
  await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(37.85));
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 2, null, { timeout: 5000 });
  await page.waitForTimeout(120);
  b = await bars(page);
  check('22 秒：五株标签变为「含苞」、3 格亮、stage=2', b.every((x) => x.label === '含苞' && x.pips === 3 && x.stage === '2'), JSON.stringify(b[0]));

  // 38 秒：成熟，满血 → 盛放
  await page.evaluate(() => window.__GAISHI_DEBUG__.setTime(21.85));
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3, null, { timeout: 5000 });
  await page.waitForTimeout(250);
  b = await bars(page);
  s = await state(page);
  check('38 秒后满血成熟：标签「盛放」、4 格亮、data-form=radiant', b.every((x) => x.label === '盛放' && x.pips === 4 && x.form === 'radiant' && x.stage === '3'), JSON.stringify(b[0]));
  check('getState 生长数据完整（growth/stage/stageName/form/formName）', s.plants.every((p) => p.growth > 0.9 && p.stage === 3 && p.stageName === '成熟' && p.form === 'radiant' && p.formName === '盛放'), JSON.stringify(s.plants[0]));
  await page.screenshot({ path: path.join(OUT, '51-v2-radiant.png') });

  // 四形态切换（debugSetPlantHp 精确边界）
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.setPlantHp(0, 80); d.setPlantHp(1, 50); d.setPlantHp(2, 0); });
  await page.waitForFunction(() => { const p = window.__GAISHI_DEBUG__.getState().plants; return p[0].form === 'healthy' && p[1].form === 'stressed' && p[2].form === 'withered'; }, null, { timeout: 4000 });
  await page.waitForTimeout(250);
  b = await bars(page);
  check('HP=80→茁壮、HP=50→受创、HP=0→枯萎（标签/形态/血条）', b[0].label === '茁壮' && b[0].form === 'healthy' && b[1].label === '受创' && b[1].form === 'stressed' && b[2].label === '枯萎' && b[2].form === 'withered' && b[2].hp === '0', JSON.stringify(b.map((x) => [x.label, x.form, x.hp])));
  check('生长点 4 格保留（枯萎/受创不回退阶段）', b.every((x) => x.pips === 4 && x.pipsTotal === 4), JSON.stringify(b.map((x) => x.pips)));
  check('血条无障碍 aria 含阶段/形态/生命', b[0].aria.includes('茁壮') && b[0].aria.includes('成熟') && b[0].aria.includes('80/100') && b[2].aria.includes('已枯萎'), b[0].aria + ' | ' + b[2].aria);
  const geom = await page.evaluate(() => {
    const bs = [...document.querySelectorAll('.plant-bar')].map((e) => e.getBoundingClientRect());
    let overlap = false;
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (!(bs[i].right <= bs[j].left || bs[j].right <= bs[i].left || bs[i].bottom <= bs[j].top || bs[j].bottom <= bs[i].top)) overlap = true;
    return { overlap, w: bs[0].width };
  });
  check('96px 血条互不重叠', !geom.overlap && geom.w >= 94 && geom.w <= 98, JSON.stringify(geom));
  await page.screenshot({ path: path.join(OUT, '52-v2-forms.png') });
}

console.log('3) v2 结算：最终形态名 / 成长成果 / 完美守护');
{
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.setPlantHp(0, 90); d.setPlantHp(1, 60); d.setPlantHp(2, 30); d.setTime(0.05); });
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'result', null, { timeout: 5000 });
  await page.waitForTimeout(450);
  const r = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const lr = window.__GAISHI_DEBUG__.getState().lastResult;
    const card = q('.result-card').getBoundingClientRect();
    return {
      rank: lr.rank, summary: lr.growthSummary,
      forms: [0, 1, 2].map((i) => q(`[data-testid=result-plant-form-${i}]`).textContent),
      counts: ['radiant', 'healthy', 'stressed', 'withered'].map((k) => q(`[data-testid=growth-${k}]`).textContent),
      perfectHidden: q('#perfect-guard').hidden, growthHint: q('#growth-hint').textContent,
      cardBottom: card.bottom, cardTop: card.top, restartRect: q('[data-testid=restart-button]').getBoundingClientRect().toJSON(),
      overflowY: document.documentElement.scrollHeight > innerHeight,
    };
  });
  check('混合形态结算：华彩盛放 / 茁壮成长 / 带伤坚持', r.forms[0] === '华彩盛放' && r.forms[1] === '茁壮成长' && r.forms[2] === '带伤坚持', JSON.stringify(r.forms));
  check('成长成果 盛放×3 茁壮×1 受创×1 枯萎×0', r.counts.join(',') === '3,1,1,0' && r.summary.perfect === false, JSON.stringify(r.counts));
  check('非完美：不显示完美守护，引导文案正确', r.perfectHidden && r.growthHint.includes('五株都盛放'), r.growthHint);
  check('结算卡与再守一局按钮完整在 390×844 视口内', r.cardTop >= 0 && r.cardBottom <= 844 && r.restartRect.bottom <= 844 && !r.overflowY, JSON.stringify({ top: r.cardTop, bottom: r.cardBottom }));
  await page.screenshot({ path: path.join(OUT, '53-v2-result-mixed.png') });

  // 完美守护
  await page.getByTestId('restart-button').click();
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); d.setTime(18.1); });
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3, null, { timeout: 5000 });
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.setPlantHp(0, 95); d.setPlantHp(1, 90); d.setPlantHp(2, 85); d.setTime(0.05); });
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'result', null, { timeout: 5000 });
  await page.waitForTimeout(450);
  const r2 = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const lr = window.__GAISHI_DEBUG__.getState().lastResult;
    return { summary: lr.growthSummary, perfectHidden: q('#perfect-guard').hidden, hint: q('#growth-hint').textContent, counts: [...document.querySelectorAll('.growth-count b')].map((e) => e.textContent) };
  });
  check('五株 HP>80 → 成长成果 盛放×5、完美守护显示', r2.summary.perfect === true && r2.counts.join(',') === '5,0,0,0' && r2.perfectHidden === false, JSON.stringify(r2));
  check('完美守护 + 非 S 时给出双喜临门提示', r2.hint.includes('五株已全部盛放') && r2.hint.includes('1400'), r2.hint);
  await page.screenshot({ path: path.join(OUT, '54-v2-result-perfect.png') });
}

console.log('4) 空地降落分布、爬向植物与目标标记（真实进度）');
{
  await page.getByTestId('restart-button').click();
  await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); });
  // 把鸡放到右下，采样落点并记录
  const target0 = await page.evaluate(() => window.__GAISHI_DEBUG__.project(2.6, 3.3));
  const box = await page.locator('#scene').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(target0.x, target0.y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const types = ['aphid', 'beetle', 'locust', 'moth', 'aphid', 'beetle', 'aphid', 'moth', 'locust', 'aphid'];
  for (const t of types) await page.evaluate((ty) => window.__GAISHI_DEBUG__.spawnBug(ty), t);
  let s = await state(page);
  const bugs = s.bugs.slice(0, 10);
  const inBounds = bugs.every((b) => b.landX >= -2.8001 && b.landX <= 2.8001 && b.landZ >= -1.7501 && b.landZ <= 5.9001);
  const awayPlants = bugs.every((b) => {
    return PLANT_DEFS.every((p, idx) => {
      const d = Math.hypot(b.landX - p.x, b.landZ - p.z);
      return d >= (idx === b.targetPlant ? 1.35 : LANDING.plantExclude) - 0.001;
    });
  });
  check('10 只虫落点全部在开放空地范围内', inBounds, JSON.stringify(bugs.map((b) => [b.landX.toFixed(2), b.landZ.toFixed(2)])));
  check('落点不在花盆/植物排除区内', awayPlants, JSON.stringify(bugs.map((b) => [b.type, b.targetPlant, +b.landX.toFixed(2), +b.landZ.toFixed(2)])));
  const quadCount = { lf: 0, rf: 0, lb: 0, rb: 0 };
  for (const b of bugs) { if (b.landX < 0 && b.landZ < 1) quadCount.lb++; else if (b.landX >= 0 && b.landZ < 1) quadCount.rb++; else if (b.landX < 0) quadCount.lf++; else quadCount.rf++; }
  const quadrantsCovered = Object.values(quadCount).filter((n) => n > 0).length;
  check('落点覆盖左右/前后多个区域（≥3 个象限）', quadrantsCovered >= 3, JSON.stringify(quadCount));
  // 落点屏幕投影在画布内（不被 HUD 遮挡：y<640 或不在按钮区域）
  const projected = await page.evaluate((list) => list.map((b) => { const p = window.__GAISHI_DEBUG__.project(b.landX, b.landZ); return [Math.round(p.x), Math.round(p.y), p.visible]; }), bugs);
  check('落点投影均在屏幕内且可见', projected.every(([x, y, v]) => v && x > 10 && x < 380 && y > 90 && y < 700), JSON.stringify(projected));
  await page.screenshot({ path: path.join(OUT, '55-v2-landing.png') });

  // 等待有虫落地并爬到植物造成伤害（鸡在右下，暂不操作；选一只不朝右株的）
  const beforeHp = (await state(page)).plants.map((p) => p.hp);
  await page.waitForFunction((hp0) => { const st = window.__GAISHI_DEBUG__.getState(); return st.plants.some((p, i) => p.hp < hp0[i]); }, beforeHp, { timeout: 22000 }).catch(() => {});
  const s2 = await state(page);
  const damaged = s2.plants.filter((p, i) => p.hp < beforeHp[i]);
  check('落地后的虫子实际爬向植物并开始啃咬掉血', damaged.length > 0, JSON.stringify({ beforeHp, after: s2.plants.map((p) => p.hp), bugs: s2.bugs.map((b) => [b.type, b.state, +b.x.toFixed(1), +b.z.toFixed(1)]) }));
  check('虫子经历 fall→seek/bite 状态', s2.bugs.some((b) => b.state === 'seek' || b.state === 'bite'), JSON.stringify(s2.bugs.map((b) => b.state)));
  await page.screenshot({ path: path.join(OUT, '56-v2-crawling.png') });
}

console.log('5) 移动端真实触摸拖动杀空地落虫（390×844）');
{
  const cdp = await ctx.newCDPSession(page);
  if ((await state(page)).mode !== 'playing') {
    await page.evaluate(() => window.__GAISHI_DEBUG__.restart());
    await page.waitForFunction(() => document.getElementById('app').dataset.state === 'playing', null, { timeout: 3000 });
  }
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; if (d.getState().mode !== 'playing') d.restart(); d.freezeSpawns(); d.clearBugs(); d.setTime(45); });
  await page.waitForTimeout(200);
  // 清空可能残留并冻结，刷 3 只虫
  for (const t of ['aphid', 'beetle', 'aphid']) await page.evaluate((ty) => window.__GAISHI_DEBUG__.spawnBug(ty), t);
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().bugs.filter((b) => b.state !== 'fall').length >= 1, null, { timeout: 12000 });
  const startKills = (await state(page)).kills;
  let touchActive = false;
  let touchId = 1;

  async function touchDragKill(pickLeft) {
    let targetId = null;
    const baseKills = (await state(page)).kills;
    for (let i = 0; i < 110; i++) {
      const info = await page.evaluate(({ left, id }) => {
        const d = window.__GAISHI_DEBUG__;
        const s = d.getState();
        let bug = id != null ? s.bugs.find((b) => b.id === id) : null;
        if (id == null || !bug) {
          const landed = s.bugs.filter((b) => b.state !== 'fall');
          if (!landed.length) return { done: false, noBug: true, kills: s.kills };
          let pool = landed.filter((b) => (left ? b.x < 0 : b.x >= 0));
          if (!pool.length) pool = landed;
          pool.sort((a, b) => Math.hypot(a.x - s.chicken.x, a.z - s.chicken.z) - Math.hypot(b.x - s.chicken.x, b.z - s.chicken.z));
          bug = pool[0];
        }
        // 触摸点需要 z+0.46 来补偿手指遮挡
        const p = d.project(bug.x, bug.z + 0.46);
        return { done: false, kills: s.kills, mode: s.mode, id: bug.id, state: bug.state, p: { x: p.x, y: p.y }, bug: { id: bug.id, x: bug.x, z: bug.z, type: bug.type } };
      }, { left: pickLeft, id: targetId });
      if (info.done) break;
      if (info.id != null) targetId = info.id;
      if (info.noBug) { await page.waitForTimeout(80); continue; }
      const x = Math.max(8, Math.min(390 - 8, info.p.x));
      const y = Math.max(90, Math.min(844 - 180, info.p.y));
      if (!touchActive) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: touchId }] });
        touchActive = true;
      } else {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: touchId }] });
      }
      const now = await state(page);
      if (now.kills > baseKills) return { killed: true, state: now, iters: i + 1 };
      if (now.mode !== 'playing') return { killed: false, state: now, reason: 'mode=' + now.mode };
      await page.waitForTimeout(70);
    }
    return { killed: false, state: await state(page) };
  }

  const res1 = await touchDragKill(true);
  if (touchActive) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); touchActive = false; }
  const after1 = await state(page);
  check('真实触摸拖动能啄杀左侧空地落虫', after1.kills > startKills, `kills ${startKills}→${after1.kills}, target=${JSON.stringify(res1.state?.bugs?.map((b) => [b.type, b.state, +b.x.toFixed(1)]))}`);

  // 重新清场并生成一批新虫，再触摸杀一只右侧/任意落虫
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.clearBugs(); d.setTime(45); d.spawnBug('aphid'); d.spawnBug('beetle'); d.spawnBug('aphid'); });
  await page.waitForFunction(() => window.__GAISHI_DEBUG__.getState().bugs.filter((b) => b.state !== 'fall').length >= 1, null, { timeout: 12000 });
  const k2 = (await state(page)).kills;
  const res2 = await touchDragKill(false);
  if (touchActive) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); touchActive = false; }
  const after2 = await state(page);
  const dbg2 = await state(page);
  const inn2 = await page.evaluate(() => window.__GAISHI_DEBUG__.internals ? window.__GAISHI_DEBUG__.internals() : null);
  check('真实触摸拖动能继续啄杀右侧/任意落虫', after2.kills > k2, `kills ${k2}→${after2.kills} mode=${dbg2.mode} t=${dbg2.timeLeft.toFixed(1)} bugs=${JSON.stringify(dbg2.bugs.map((b) => [b.id, b.type, b.state, +b.x.toFixed(1), +b.z.toFixed(1)]))} chicken=${dbg2.chicken.x.toFixed(2)},${dbg2.chicken.z.toFixed(2)} inn=${JSON.stringify(inn2 && {peck:[inn2.peckCooldown,inn2.peckTimer,inn2.pendingPeck], fury:inn2.furyActive})} res2=${JSON.stringify(res2.reason || res2.iters || null)}`);
  await page.screenshot({ path: path.join(OUT, '57-v2-touch-kill.png') });
}

console.log('5b) 虫王状态条（5 格生命）与追啄同步');
{
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); d.setTime(45); d.spawnBug('king'); });
  await page.waitForFunction(() => { const s = window.__GAISHI_DEBUG__.getState(); const k = s.bugs.find((b) => b.type === 'king'); return k && k.state !== 'fall'; }, null, { timeout: 12000 });
  await page.waitForFunction(() => !document.getElementById('elite-status').hidden, null, { timeout: 3000 });
  const e0 = await page.evaluate(() => {
    const el = document.getElementById('elite-status');
    const b = el.getBoundingClientRect();
    return { pips: [...el.querySelectorAll('i')].filter((i) => i.classList.contains('on')).length, text: el.querySelector('.elite-name').textContent, aria: document.getElementById('elite-pips').getAttribute('aria-label'), rect: { x: b.x, y: b.y, right: b.right, bottom: b.bottom } };
  });
  check('虫王落地后显示状态条：名称+5 格生命，且在视口内', e0.text.includes('虫王') && e0.pips === 5 && e0.aria.includes('5/5') && e0.rect.x >= 0 && e0.rect.right <= 390 && e0.rect.y >= 80 && e0.rect.bottom <= 844, JSON.stringify(e0));
  await page.screenshot({ path: path.join(OUT, '60-v2-elite.png') });
  const boxE = await page.locator('#scene').boundingBox();
  await page.mouse.move(boxE.x + boxE.width / 2, boxE.y + boxE.height * 0.62);
  await page.mouse.down();
  let reduced = false, pipsAfter = null, hpSeen = 5;
  for (let i = 0; i < 120; i++) {
    const info = await page.evaluate(() => {
      const d = window.__GAISHI_DEBUG__; const s = d.getState();
      const k = s.bugs.find((b) => b.type === 'king');
      if (!k) return { gone: true, kills: s.kills };
      const p = d.project(k.x, k.z);
      return { gone: false, hp: k.hp, px: p.x, py: p.y };
    });
    if (info.gone) { reduced = true; break; }
    if (info.hp < 5) {
      reduced = true; hpSeen = info.hp;
      await page.waitForTimeout(60);
      pipsAfter = await page.evaluate(() => [...document.querySelectorAll('#elite-pips i')].filter((i) => i.classList.contains('on')).length);
      break;
    }
    await page.mouse.move(Math.max(8, Math.min(382, info.px)), Math.max(88, Math.min(666, info.py)));
    await page.waitForTimeout(65);
  }
  await page.mouse.up();
  check('真实鼠标追啄虫王可削减其生命', reduced, JSON.stringify({ reduced, hpSeen }));
  if (pipsAfter != null) check('虫王受击后状态条亮格数与剩余生命同步', pipsAfter === Math.max(1, hpSeen), `pips=${pipsAfter} hp=${hpSeen}`);
  await page.evaluate(() => window.__GAISHI_DEBUG__.clearBugs());
  await page.waitForFunction(() => document.getElementById('elite-status').hidden, null, { timeout: 3000 }).catch(() => {});
  const hiddenAfter = await page.evaluate(() => document.getElementById('elite-status').hidden);
  check('清场/虫王消失后状态条自动隐藏', hiddenAfter === true);
  await page.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.setTime(45); d.freezeSpawns(); d.clearBugs(); });
}

console.log('6) 360×800 / 360×640 移动端适配');
{
  for (const [w, h] of [[360, 800], [360, 640]]) {
    const { ctx: c2, page: p2 } = await newPage(w, h);
    await p2.goto(BASE, { waitUntil: 'networkidle' });
    await p2.waitForTimeout(600);
    const menu = await p2.evaluate(() => {
      const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x, y: b.y, right: b.right, bottom: b.bottom }; };
      return { btn: r('[data-testid=start-button]'), howto: r('.howto'), overflowX: document.documentElement.scrollWidth > innerWidth, overflowY: document.documentElement.scrollHeight > innerHeight };
    });
    check(`${w}×${h} 开始界面无溢出且按钮可见`, !menu.overflowX && !menu.overflowY && menu.btn.bottom <= h && menu.btn.right <= w, JSON.stringify(menu));
    await p2.getByTestId('start-button').click();
    await p2.waitForFunction(() => document.getElementById('app').dataset.state === 'playing');
    await p2.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.freezeSpawns(); d.clearBugs(); d.setTime(18.2); });
    await p2.waitForFunction(() => window.__GAISHI_DEBUG__.getState().plants[0].stage === 3, null, { timeout: 5000 });
    await p2.evaluate(() => { const d = window.__GAISHI_DEBUG__; d.setPlantHp(0, 90); d.setPlantHp(1, 60); d.setPlantHp(2, 0); });
    await p2.waitForTimeout(350);
    const b = await bars(p2);
    const geom = await p2.evaluate(() => {
      const bs = [...document.querySelectorAll('.plant-bar')].map((e) => e.getBoundingClientRect());
      const f = document.querySelector('[data-testid=fury-button]').getBoundingClientRect();
      let overlap = false, furyOverlap = false;
      for (let i = 0; i < bs.length; i++) {
        for (let j = i + 1; j < bs.length; j++) if (!(bs[i].right <= bs[j].left || bs[j].right <= bs[i].left || bs[i].bottom <= bs[j].top || bs[j].bottom <= bs[i].top)) overlap = true;
        if (!(bs[i].right <= f.left || f.right <= bs[i].left || bs[i].bottom <= f.top || f.bottom <= bs[i].top)) furyOverlap = true;
      }
      return { overlap, furyOverlap, top: Math.min(...bs.map((x) => x.top)), left: Math.min(...bs.map((x) => x.left)), right: Math.max(...bs.map((x) => x.right)), overflowX: document.documentElement.scrollWidth > innerWidth, overflowY: document.documentElement.scrollHeight > innerHeight };
    });
    check(`${w}×${h} 游戏中五株血条不重叠、不被功夫按钮遮挡、无溢出`, !geom.overlap && !geom.furyOverlap && geom.left >= 0 && geom.right <= w && geom.top >= 64 && !geom.overflowX && !geom.overflowY, JSON.stringify(geom));
    check(`${w}×${h} 血条含形态标签与 4 格生长点`, b[0].label === '盛放' && b[1].label === '茁壮' && b[2].label === '枯萎' && b.every((x) => x.pipsTotal === 4 && x.pips === 4), JSON.stringify(b.map((x) => [x.label, x.pips])));
    await p2.screenshot({ path: path.join(OUT, `58-v2-${w}x${h}-play.png`) });
    await p2.evaluate(() => window.__GAISHI_DEBUG__.setTime(0.05));
    await p2.waitForFunction(() => document.getElementById('app').dataset.state === 'result', null, { timeout: 5000 });
    await p2.waitForTimeout(450);
    const res = await p2.evaluate(() => {
      const card = document.querySelector('.result-card').getBoundingClientRect();
      const btn = document.querySelector('[data-testid=restart-button]').getBoundingClientRect();
      return { top: card.top, bottom: card.bottom, btnBottom: btn.bottom, scroll: card.scrollHeight > card.clientHeight + 2, overlayScroll: document.querySelector('.overlay').scrollHeight > document.querySelector('.overlay').clientHeight + 2, overflowX: document.documentElement.scrollWidth > innerWidth, overflowY: document.documentElement.scrollHeight > innerHeight };
    });
    const buttonsReachable = res.btnBottom <= h || res.overlayScroll || res.bottom <= h;
    check(`${w}×${h} 结算含成长成果且按钮可达、无横向溢出`, buttonsReachable && !res.overflowX, JSON.stringify(res));
    await p2.screenshot({ path: path.join(OUT, `59-v2-${w}x${h}-result.png`) });
    await c2.close();
  }
}

console.log('7) 控制台与资源');
check('无 console error / pageerror', errors.length === 0, JSON.stringify(errors.slice(0, 4)));
check('无 4xx / 失败请求', badResponses.length === 0, JSON.stringify(badResponses.slice(0, 4)));

console.log(`\nV2 E2E RESULT: ${passed} passed, ${failed} failed`);
await ctx.close();
await browser.close();
if (failed > 0) process.exitCode = 1;
