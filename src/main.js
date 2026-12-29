import './styles.css';
import { GameSimulation } from './game/simulation.js';
import { GameWorld } from './game/world.js';
import { AudioEngine } from './game/audio.js';
import {
  FURY_COST,
  GROWTH_STAGE_NAMES,
  PLANT_DEFS,
  PLANT_FINAL_FORM_NAMES,
  RANKS,
  RANK_RULES,
} from './game/config.js';

const $ = (id) => document.getElementById(id);

const app = $('app');
const canvas = $('scene');
const startScreen = $('start-screen');
const hud = $('game-hud');
const pauseOverlay = $('pause-overlay');
const resultScreen = $('result-screen');

const startBtn = $('start-button');
const pauseBtn = $('pause-button');
const resumeBtn = $('resume-button');
const pauseRestartBtn = $('pause-restart-button');
const pauseHomeBtn = $('pause-home-button');
const resultRestartBtn = $('result-restart-button');
const resultHomeBtn = $('result-home-button');
const soundBtn = $('sound-button');
const furyBtn = $('fury-button');
const furyMeter = $('fury-meter');
const furyCount = $('fury-count');
const furyReadyTag = $('fury-ready-tag');

const timerPill = $('timer-pill');
const timerEl = $('timer');
const scoreEl = $('score');
const comboEl = $('combo-display');
const comboCountEl = $('combo-count');
const comboMultEl = $('combo-mult');
const toastEl = $('toast');
const furyCallout = $('fury-callout');
const hudTip = $('hud-tip');
const floatLayer = $('float-layer');
const eliteStatusEl = $('elite-status');
const elitePipsEl = $('elite-pips');
const elitePipEls = elitePipsEl ? [...elitePipsEl.querySelectorAll('i')] : [];
const threatEl = $('threat-vignette');
const furyFlashEl = $('fury-flash');
const keyArt = $('key-art');

const menuBestEl = $('menu-best');
const pauseScoreEl = $('pause-score');
const pauseTimeEl = $('pause-time');
const rankMedal = $('rank-medal');
const rankLetter = $('result-rank');
const resultTitle = $('result-title');
const resultSub = $('result-sub');
const rankHintEl = $('rank-hint');
const resultScoreEl = $('result-score');
const newRecordEl = $('new-record');
const resultAliveEl = $('result-alive');
const resultMaxComboEl = $('result-max-combo');
const resultKillsEl = $('result-kills');
const resultBestEl = $('result-best');
const resultPlantEls = PLANT_DEFS.map((_, i) => $('result-plant-' + i));
const resultPlantFormEls = PLANT_DEFS.map((_, i) => document.querySelector(`[data-testid="result-plant-form-${i}"]`));
const plantBarEls = PLANT_DEFS.map((_, i) => document.querySelector(`[data-testid="plant-health-${i}"]`));
const plantBarFillEls = plantBarEls.map((el) => el.querySelector('.plant-hp-fill'));
const plantBarTextEls = plantBarEls.map((el) => el.querySelector('.plant-hp-text'));
const plantFormEls = PLANT_DEFS.map((_, i) => document.querySelector(`[data-testid="plant-form-${i}"]`));
const plantGrowthEls = PLANT_DEFS.map((_, i) => document.querySelector(`[data-testid="plant-growth-${i}"]`));
const plantPips = plantGrowthEls.map((el) => [...el.querySelectorAll('.pip')]);
const growthSummaryEl = $('growth-summary');
const perfectGuardEl = $('perfect-guard');
const growthHintEl = $('growth-hint');
const growthCountEls = {
  radiant: document.querySelector('[data-testid="growth-radiant"]'),
  healthy: document.querySelector('[data-testid="growth-healthy"]'),
  stressed: document.querySelector('[data-testid="growth-stressed"]'),
  withered: document.querySelector('[data-testid="growth-withered"]'),
};
const PLANT_BAR_Y = PLANT_DEFS.map(() => 2.68);

// ---------- 主视觉兜底 ----------
function markArtFailed() {
  app.classList.add('art-failed');
}
keyArt.addEventListener('error', markArtFailed);
if (keyArt.complete && keyArt.naturalWidth === 0) markArtFailed();

// ---------- 初始化 ----------
const sim = new GameSimulation();
const audio = new AudioEngine();
let world = null;
try {
  world = new GameWorld(canvas);
} catch (err) {
  console.error('[GAISHI] WebGL 初始化失败', err);
  document.body.insertAdjacentHTML(
    'beforeend',
    '<div style="position:fixed;inset:0;z-index:999;display:flex;align-items:center;justify-content:center;background:#123a32;color:#fff3da;padding:24px;text-align:center;font-size:15px;line-height:1.8;">当前浏览器无法开启 3D 画面，请更换 Chrome / Safari 最新版后重试。</div>'
  );
}

// ---------- 音效开关 ----------
function updateSoundUI() {
  const muted = audio.isMuted();
  soundBtn.classList.toggle('muted', muted);
  soundBtn.setAttribute('aria-pressed', String(muted));
  const label = muted ? '音效：关' : '音效：开';
  soundBtn.setAttribute('aria-label', label);
  soundBtn.title = label;
}
updateSoundUI();

soundBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  const muted = audio.toggleMute();
  if (!muted) {
    audio.unlock();
    audio.play('click');
  }
  updateSoundUI();
});

// ---------- 界面状态 ----------
let shownMode = 'menu';
let tipTimer = null;
let toastTimer = null;
let threatTimer = null;
let lowWarned = PLANT_DEFS.map(() => false);
let firstBiteShown = false;
let lastPlantHitSfx = 0;
let lastResult = null;

function updateMenuBest() {
  menuBestEl.textContent = String(sim.best || 0);
}

function setModeUI(mode) {
  app.dataset.state = mode;
  startScreen.hidden = mode !== 'menu';
  hud.hidden = mode === 'menu' || mode === 'result';
  pauseOverlay.hidden = mode !== 'paused';
  resultScreen.hidden = mode !== 'result';

  // 让 restart-button / home-button 在任一时刻只出现一个可见 testid（避免自动化定位歧义）
  if (mode === 'paused') {
    pauseRestartBtn.setAttribute('data-testid', 'restart-button');
    pauseHomeBtn.setAttribute('data-testid', 'home-button');
    resultRestartBtn.removeAttribute('data-testid');
    resultHomeBtn.removeAttribute('data-testid');
  } else {
    pauseRestartBtn.removeAttribute('data-testid');
    pauseHomeBtn.removeAttribute('data-testid');
    resultRestartBtn.setAttribute('data-testid', 'restart-button');
    resultHomeBtn.setAttribute('data-testid', 'home-button');
  }

  if (mode !== 'playing') {
    activePointerId = null;
    keys.clear();
  }
  if (mode === 'menu') updateMenuBest();
  shownMode = mode;
}

function resetHudState() {
  timerEl.textContent = '60';
  scoreEl.textContent = '0';
  scoreEl.classList.remove('pop');
  timerPill.classList.remove('last-ten', 'tick');
  comboCountEl.textContent = '0';
  comboMultEl.textContent = '×1.0';
  comboEl.classList.remove('active', 'hot', 'bump');
  furyCallout.classList.remove('show');
  furyFlashEl.classList.remove('active');
  threatEl.classList.remove('active');
  floatLayer.innerHTML = '';
  hudTip.classList.remove('show');
  clearTimeout(tipTimer);
  clearTimeout(toastTimer);
  clearTimeout(threatTimer);
  toastEl.classList.remove('show');
  toastEl.textContent = '';
  if (eliteStatusEl) eliteStatusEl.hidden = true;
  lowWarned = PLANT_DEFS.map(() => false);
  firstBiteShown = false;
  lastPlantHitSfx = 0;
  prevScore = -1;
  prevCombo = -1;
  prevFury = -1;
  prevTimer = -1;
  prevStage = PLANT_DEFS.map(() => -1);
  prevBarLabel = PLANT_DEFS.map(() => '');
  prevBarForm = PLANT_DEFS.map(() => '');
  plantBarEls.forEach((bar, i) => {
    bar.classList.remove('low', 'dead', 'hit', 'guarded', 'form-radiant', 'form-healthy', 'form-stressed', 'form-withered', 'label-radiant', 'label-stressed', 'label-withered');
    bar.classList.add('form-radiant');
    bar.dataset.stage = '0';
    bar.dataset.form = 'radiant';
    bar.dataset.label = '幼苗';
    bar.dataset.form = 'radiant';
    bar.setAttribute('aria-label', `${PLANT_DEFS[i].name}，生长阶段：幼苗，形态：盛放，生命 100/100`);
    plantBarFillEls[i].style.width = '100%';
    plantBarTextEls[i].textContent = '100';
    if (plantFormEls[i]) plantFormEls[i].textContent = '幼苗';
    if (plantGrowthEls[i]) {
      plantGrowthEls[i].dataset.filled = '1';
      plantGrowthEls[i].classList.remove('dead');
      plantGrowthEls[i].setAttribute('aria-label', '生长阶段 1/4：幼苗');
    }
    if (plantPips[i]) plantPips[i].forEach((pip, k) => { pip.classList.remove('bump'); pip.classList.toggle('on', k === 0); });
  });
}

function showHudTip() {
  hudTip.classList.add('show');
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => hudTip.classList.remove('show'), 2500);
}

function showToast(text, tone = 'info', duration = 1400) {
  toastEl.textContent = text;
  toastEl.className = `toast show ${tone}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
  }, duration);
}

function pulseThreat(ms = 180) {
  threatEl.classList.add('active');
  clearTimeout(threatTimer);
  threatTimer = setTimeout(() => threatEl.classList.remove('active'), ms);
}

function playFuryPresentation() {
  furyFlashEl.classList.remove('active');
  void furyFlashEl.offsetWidth;
  furyFlashEl.classList.add('active');
  furyCallout.classList.remove('show');
  void furyCallout.offsetWidth;
  furyCallout.classList.add('show');
}

function spawnFloat(pos, text, cls = '', dx = 0, dy = 0) {
  if (!world) return;
  const p = world.project(pos.x, pos.y ?? 0.5, pos.z);
  if (!p.visible) return;
  const el = document.createElement('div');
  el.className = `float-text ${cls}`;
  el.textContent = text;
  const x = Math.min(world.width - 34, Math.max(34, p.x + dx));
  const y = Math.min(world.height - 120, Math.max(92, p.y + dy));
  el.style.left = `${x.toFixed(1)}px`;
  el.style.top = `${y.toFixed(1)}px`;
  floatLayer.appendChild(el);
  while (floatLayer.children.length > 30) {
    floatLayer.firstElementChild?.remove();
  }
  setTimeout(() => el.remove(), 980);
}

function spawnStageNote(ev) {
  const bar = plantBarEls[ev.index];
  if (!bar) return;
  const r = bar.getBoundingClientRect();
  const el = document.createElement('div');
  let tone = '';
  if (ev.form === 'stressed') tone = ' stressed';
  else if (ev.stage === 3 && ev.form === 'radiant') tone = ' radiant';
  else if (ev.stage === 3) tone = ' mature';
  el.className = `stage-note stage-${ev.stage}${tone}`;
  el.textContent = `${ev.name} · ${ev.stageName}`;
  el.style.left = `${(r.left + r.width / 2).toFixed(1)}px`;
  el.style.top = `${Math.max(84, r.top - 5).toFixed(1)}px`;
  floatLayer.appendChild(el);
  while (floatLayer.children.length > 36) floatLayer.firstElementChild?.remove();
  setTimeout(() => el.remove(), 1050);
}

function popClass(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

// ---------- 结算 ----------
function showResult(result) {
  lastResult = result;
  const info = RANKS[result.rank] || RANKS.C;
  rankMedal.dataset.rank = result.rank;
  rankLetter.textContent = result.rank;
  resultTitle.textContent = info.title;
  const total = result.plants.length;
  let subText = info.sub;
  if (result.rank === 'A' && result.plantsAlive < total) {
    subText = '火力全开，下一局把珍植也守住！';
  } else if (result.rank === 'A' && result.plantsAlive === total) {
    const stressedPlants = result.plants.filter((p) => p.form === 'stressed');
    if (stressedPlants.length === 1) subText = `五株都守住了，${stressedPlants[0].name}带伤坚持。`;
    else if (stressedPlants.length > 1) subText = '五株都守住了，下次再少挨几口。';
  }
  if (result.rank === 'B' && result.plantsAlive < 2) subText = '虫群吃了亏，下一局守住更多珍植！';
  if (result.plants.some((p) => p.guardian)) subText = '根脉守护保住了最后的希望，下局再多守住几株！';
  resultSub.textContent = subText;
  resultScoreEl.textContent = String(result.score);
  newRecordEl.hidden = !result.isNewBest;
  resultAliveEl.textContent = `${result.plantsAlive}/${total}`;
  resultMaxComboEl.textContent = String(result.maxCombo);
  resultKillsEl.textContent = String(result.kills);
  resultBestEl.textContent = String(result.best);
  result.plants.forEach((plant, i) => {
    const el = resultPlantEls[i];
    el.classList.remove('dead', 'radiant', 'healthy', 'stressed');
    const form = plant.form || (plant.alive ? 'healthy' : 'withered');
    el.classList.add(form === 'withered' ? 'dead' : form);
    el.dataset.form = form;
    const stateEl = resultPlantFormEls[i] || el.querySelector('.result-plant-state');
    if (stateEl) stateEl.textContent = plant.finalFormName || PLANT_FINAL_FORM_NAMES[form] || '茁壮成长';
  });

  const summary = result.growthSummary || { radiant: 0, healthy: 0, stressed: 0, withered: 0, perfect: false };
  Object.entries(growthCountEls).forEach(([key, el]) => {
    if (el) el.textContent = String(summary[key] || 0);
  });
  const perfect = !!summary.perfect;
  if (perfectGuardEl) perfectGuardEl.hidden = !perfect;
  if (growthSummaryEl) growthSummaryEl.classList.toggle('perfect', perfect);

  const gap = Math.max(0, RANK_RULES.S_SCORE - result.score);
  if (result.rank === 'S') {
    rankHintEl.textContent = '五株珍植全活，高分封神！';
    rankHintEl.classList.add('is-s');
  } else {
    rankHintEl.classList.remove('is-s');
    if (result.plantsAlive === total) {
      rankHintEl.textContent = gap > 0 ? `还差 ${gap} 分就能冲上 S！` : '再守住五株珍植，就能冲上 S！';
    } else {
      rankHintEl.textContent = `五株全活 + ${RANK_RULES.S_SCORE} 分即可获得 S，下次一株都别丢！`;
    }
  }

  let growthMsg;
  if (perfect) {
    growthMsg = result.rank === 'S' ? '完美守护：五株珍植全部盛放！' : `五株已全部盛放，再拿 ${gap} 分就是双喜临门！`;
  } else if (result.rank === 'S') {
    growthMsg = '离「完美守护」只差一步：让五株都盛放！';
  } else if (result.plantsAlive === total) {
    growthMsg = '再少受点伤，让五株都盛放，就能解锁「完美守护」！';
  } else if (result.plantsAlive === 0) {
    growthMsg = '先从保护好一株开始，少受伤，它才能长得盛放。';
  } else {
    growthMsg = '少受伤才能长得盛放，下局把五株都养到最好看！';
  }
  if (growthHintEl) {
    growthHintEl.textContent = growthMsg;
    growthHintEl.classList.toggle('is-perfect', perfect);
  }
  setModeUI('result');
  updateMenuBest();
  audio.stopBgm();
  audio.play(result.rank === 'S' || result.rank === 'A' ? 'resultWin' : 'resultLose');
  if (perfect) {
    setTimeout(() => {
      if (sim.mode === 'result') audio.play('bloom');
    }, 360);
  }
}

// ---------- 事件 -> UI / 音频 ----------
function handleEvents(events) {
  for (const ev of events) {
    switch (ev.type) {
      case 'start':
        resetHudState();
        setModeUI('playing');
        audio.startBgm();
        showHudTip();
        if (ev.shieldCharges > 0) {
          showToast('护盾生效：可抵挡一次虫咬！', 'ready', 2200);
        }
        window.dispatchEvent(new CustomEvent('gaishi:run-start', { detail: { shield: ev.shieldCharges || 0 } }));
        break;
      case 'pause':
        pauseScoreEl.textContent = String(sim.score);
        pauseTimeEl.textContent = `${Math.max(0, Math.ceil(sim.timeLeft))}s`;
        setModeUI('paused');
        audio.pauseBgm();
        break;
      case 'resume':
        setModeUI('playing');
        audio.resumeBgm();
        break;
      case 'home':
        setModeUI('menu');
        audio.stopBgm();
        resetHudState();
        updateMenuBest();
        break;
      case 'peck':
        audio.play('peck');
        break;
      case 'bugHurt':
        audio.play('hit');
        if (ev.maxHp > 1) {
          spawnFloat({ x: ev.x, y: 0.82, z: ev.z }, '-1', 'small', (Math.random() - 0.5) * 12, -6);
        }
        break;
      case 'kill': {
        const name = ev.bugType === 'king' ? '独角虫王' : '';
        if (ev.cause !== 'fury' || ev.bugType === 'king') audio.play('kill');
        const baseY = Math.max(0.55, (ev.y || 0) + 0.5);
        const jx = (Math.random() - 0.5) * 26;
        const jy = (Math.random() - 0.5) * 10;
        const cls = ev.gained >= 80 ? 'big' : ev.bugType === 'moth' ? 'gold' : '';
        spawnFloat({ x: ev.x, y: baseY, z: ev.z }, `+${ev.gained}`, cls, jx, jy - 10);
        if (ev.furyBonus) {
          spawnFloat({ x: ev.x, y: baseY, z: ev.z }, `+${ev.furyBonus} 功夫`, 'time', jx + 14, jy + 13);
        }
        if (name) {
          showToast(`击败${name}！`, 'gold', 1100);
        }
        if (ev.combo >= 2 && ev.combo % 5 === 0) {
          audio.play('combo', { combo: ev.combo });
          const multText = ev.mult > 1 ? ` 倍率 ×${ev.mult.toFixed(1)}` : '';
          showToast(`连击 ×${ev.combo}！${multText}`, 'gold', 950);
        }
        break;
      }
      case 'shieldBlock': {
        showToast('护盾抵挡了一次虫咬！', 'ready', 1600);
        spawnFloat({ x: ev.x, y: 1.35, z: ev.z }, '护盾抵挡', 'gold', 0, -6);
        window.dispatchEvent(new CustomEvent('gaishi:shield-block', { detail: { remaining: ev.remaining || 0 } }));
        break;
      }
      case 'plantHit': {
        const def = PLANT_DEFS[ev.index];
        const now = performance.now();
        if (now - lastPlantHitSfx > 200) {
          lastPlantHitSfx = now;
          audio.play('plantHit');
        }
        pulseThreat(150);
        const bar = plantBarEls[ev.index];
        if (bar) popClass(bar, 'hit');
        if (!firstBiteShown) {
          firstBiteShown = true;
          showToast('植物被啃了，快救它！', 'danger', 1300);
        }
        if (ev.alive && ev.hp <= 30 && !lowWarned[ev.index]) {
          lowWarned[ev.index] = true;
          showToast(`${def.name}快撑不住了！`, 'danger', 1500);
        }
        break;
      }
      case 'guardian': {
        showToast(`根脉守护：${ev.name}将坚持长到最后！`, 'ready', 2600);
        break;
      }
      case 'plantWither': {
        const def = PLANT_DEFS[ev.index];
        audio.play('plantWither');
        pulseThreat(420);
        showToast(`${def.name}枯萎了……`, 'danger', 1800);
        spawnFloat({ x: ev.x, y: 1.55, z: ev.z }, '枯萎', 'warn', 0, -4);
        break;
      }
      case 'eliteWarn':
        audio.play('eliteWarn');
        showToast('独角虫王来袭！', 'danger', 1800);
        break;
      case 'eliteSpawn':
        pulseThreat(220);
        break;
      case 'spawn':
        if (ev.bug && ev.bug.type === 'moth' && sim.elapsed() > 9.5) {
          showToast('金翅蛾出现！', 'gold', 1150);
        }
        break;
      case 'furyReady':
        audio.play('furyReady');
        showToast('旋风就绪！', 'gold', 1100);
        break;
      case 'fury':
        audio.play('fury');
        playFuryPresentation();
        break;
      case 'lastTen':
        showToast('最后 10 秒，全力冲刺！', 'danger', 1550);
        break;
      case 'tick':
        audio.play('tick');
        popClass(timerPill, 'tick');
        break;
      case 'plantStage':
        spawnStageNote(ev);
        break;
      case 'growStage':
        audio.play('grow');
        break;
      case 'result':
        showResult(ev.result);
        break;
      default:
        break;
    }
  }
}

// ---------- HUD 每帧刷新 ----------
let prevScore = -1;
let prevCombo = -1;
let prevFury = -1;
let prevTimer = -1;
let prevFuryLabel = '';
let prevReady = false;
let prevFuryActive = false;
let prevStage = PLANT_DEFS.map(() => -1);
let prevBarLabel = PLANT_DEFS.map(() => '');
let prevBarForm = PLANT_DEFS.map(() => '');

function updateHud() {
  if (!world) return;
  const mode = sim.mode;

  // 倒计时
  const sec = Math.max(0, Math.ceil(sim.timeLeft - 1e-6));
  if (sec !== prevTimer) {
    timerEl.textContent = String(sec);
    prevTimer = sec;
  }
  timerPill.classList.toggle('last-ten', mode === 'playing' && sim.timeLeft <= 10 && sim.timeLeft > 0);

  // 分数
  if (sim.score !== prevScore) {
    scoreEl.textContent = String(sim.score);
    if (prevScore >= 0 && sim.score > prevScore) popClass(scoreEl, 'pop');
    prevScore = sim.score;
  }

  // 连击
  const combo = sim.combo;
  const mult = sim.getMultiplier();
  comboCountEl.textContent = combo >= 2 ? `×${combo}` : String(combo);
  comboMultEl.textContent = `×${mult.toFixed(1)}`;
  comboEl.classList.toggle('active', combo >= 2);
  comboEl.classList.toggle('hot', combo >= 10);
  if (combo !== prevCombo) {
    if (combo > prevCombo && combo >= 2 && world) popClass(comboEl, 'bump');
    prevCombo = combo;
  }

  // 功夫值 / 旋风按钮
  const pct = Math.max(0, Math.min(100, sim.fury));
  const active = sim.furyActive > 0;
  const ready = mode === 'playing' && pct >= FURY_COST && !active;
  if (pct !== prevFury) {
    furyBtn.style.setProperty('--fury', pct.toFixed(0));
    furyMeter.setAttribute('aria-valuenow', String(Math.round(pct)));
    prevFury = pct;
  }
  if (active) furyCount.textContent = '释放中';
  else furyCount.textContent = `${Math.round(pct)}/100`;
  prevFuryActive = active;
  furyBtn.classList.toggle('ready', ready);
  furyBtn.classList.toggle('active', active);
  furyReadyTag.classList.toggle('show', ready);
  if (ready !== prevReady) {
    prevReady = ready;
    const label = ready ? '功夫已蓄满，点击释放金翅旋风' : `功夫，${Math.round(pct)}/100，尚未蓄满`;
    if (label !== prevFuryLabel) {
      furyBtn.setAttribute('aria-label', label);
      furyBtn.setAttribute('aria-disabled', String(!ready));
      prevFuryLabel = label;
    }
  } else if (!ready) {
    const label = `功夫，${Math.round(pct)}/100，尚未蓄满`;
    if (label !== prevFuryLabel) {
      furyBtn.setAttribute('aria-label', label);
      furyBtn.setAttribute('aria-disabled', 'true');
      prevFuryLabel = label;
    }
  }

  // 血条分别跟随五株植物，不把不同纵深的血条挤成一行。
  const barPositions = sim.plants.map((p, i) => {
    const bar = plantBarEls[i];
    const halfW = (bar.offsetWidth || 96) / 2;
    const height = bar.offsetHeight || 38;
    const barY = typeof world.plantBarY === 'function' ? world.plantBarY(i) : PLANT_BAR_Y[i];
    const proj = world.project(p.x, barY, p.z);
    let top = Math.max(112, Math.min(world.height - 124, proj.y - 6));
    for (const b of sim.bugs) {
      if (b.type !== 'king' || b.state !== 'fall') continue;
      const kp = world.project(b.x, (b.y || 0) + 0.25, b.z);
      if (kp.visible && Math.abs(kp.x - proj.x) < halfW + 12 && kp.y > top - 82 && kp.y < top + 26) top = Math.max(112, top - 38);
    }
    return { left: Math.max(halfW + 3, Math.min(world.width - halfW - 3, proj.x)), top, halfW, height };
  });
  const placed = [];
  for (const pos of [...barPositions].sort((a, b) => a.top - b.top)) {
    const collides = (left, top) => placed.some((q) =>
      Math.abs(left - q.left) < pos.halfW + q.halfW + 4 &&
      top > q.top - q.height - 4 && top - pos.height < q.top + 4
    );
    if (collides(pos.left, pos.top)) {
      // Find the nearest free position on either side of an occupied label.
      // Always moving upward can otherwise push a front-row label past the back row.
      const xs = [pos.left], ys = [pos.top];
      for (const q of placed) {
        xs.push(q.left - q.halfW - pos.halfW - 5, q.left + q.halfW + pos.halfW + 5);
        ys.push(q.top - q.height - 6, q.top + pos.height + 6);
      }
      let best = null;
      for (const left of xs) for (const top of ys) {
        if (left < pos.halfW + 3 || left > world.width - pos.halfW - 3 || top < 112 || top > world.height - 124 || collides(left, top)) continue;
        const cost = (left - pos.left) ** 2 + 2 * (top - pos.top) ** 2;
        if (!best || cost < best.cost) best = { left, top, cost };
      }
      if (best) { pos.left = best.left; pos.top = best.top; }
    }
    placed.push(pos);
  }

  // 植物血条：生命 + 生长阶段 + 四形态标签
  for (let i = 0; i < sim.plants.length; i++) {
    const p = sim.plants[i];
    const bar = plantBarEls[i];
    const form = p.form || 'radiant';
    const stage = p.stage ?? 0;
    let label;
    if (form === 'withered') label = '枯萎';
    else if (form === 'stressed') label = '受创';
    else if (stage === 0) label = '幼苗';
    else if (stage === 1) label = '抽芽';
    else if (stage === 2) label = '含苞';
    else label = form === 'radiant' ? '盛放' : '茁壮';

    bar.dataset.stage = String(stage);
    bar.dataset.form = form;
    bar.dataset.label = label;

    if (prevBarLabel[i] !== label) {
      if (plantFormEls[i]) plantFormEls[i].textContent = label;
      prevBarLabel[i] = label;
      bar.classList.toggle('label-radiant', label === '盛放');
      bar.classList.toggle('label-stressed', label === '受创');
      bar.classList.toggle('label-withered', label === '枯萎');
    }
    if (prevBarForm[i] !== form) {
      bar.classList.remove('form-radiant', 'form-healthy', 'form-stressed', 'form-withered');
      bar.classList.add('form-' + form);
      prevBarForm[i] = form;
    }

    const hp = Math.max(0, Math.ceil(p.hp - 1e-6));
    plantBarFillEls[i].style.width = `${p.alive ? Math.max(0, Math.min(100, p.hp)) : 0}%`;
    plantBarTextEls[i].textContent = p.alive ? String(hp) : '0';
    bar.classList.toggle('low', p.alive && p.hp <= 30);
    bar.classList.toggle('dead', !p.alive);
    bar.classList.toggle('guarded', !!p.guardian);
    bar.dataset.guardian = String(!!p.guardian);
    const threatened = p.alive && sim.bugs.some((b) => !b.dead && b.targetPlant === i);
    bar.classList.toggle('threat', threatened || (p.alive && p.hp <= 30));
    bar.setAttribute(
      'aria-label',
      p.alive
        ? `${p.name}，生长阶段：${p.stageName || GROWTH_STAGE_NAMES[stage]}，形态：${p.formName || '盛放'}，生命 ${hp}/100`
        : `${p.name}，已枯萎，形态：枯萎`
    );

    const filled = Math.max(1, Math.min(4, stage + 1));
    if (prevStage[i] !== stage) {
      const pips = plantPips[i] || [];
      pips.forEach((pip, k) => pip.classList.toggle('on', k < filled));
      if (prevStage[i] >= 0 && stage > prevStage[i] && pips[filled - 1]) {
        const pip = pips[filled - 1];
        pip.classList.remove('bump');
        void pip.offsetWidth;
        pip.classList.add('bump');
      }
      if (plantGrowthEls[i]) {
        plantGrowthEls[i].dataset.filled = String(filled);
        plantGrowthEls[i].setAttribute('aria-label', `生长阶段 ${filled}/4：${GROWTH_STAGE_NAMES[stage]}`);
        plantGrowthEls[i].classList.toggle('dead', !p.alive);
      }
      prevStage[i] = stage;
    }
    if (plantGrowthEls[i]) plantGrowthEls[i].classList.toggle('dead', !p.alive);

    const pos = barPositions[i];
    if (pos) {
      bar.style.left = `${pos.left.toFixed(1)}px`;
      bar.style.top = `${pos.top.toFixed(1)}px`;
    }
  }

  // 虫王状态条：显示剩余生命（5 格），并跟随虫王投影位置
  const kingBug = mode === 'playing' || mode === 'paused' ? sim.bugs.find((b) => b.type === 'king' && !b.dead) : null;
  if (kingBug && eliteStatusEl) {
    const kp = world.project(kingBug.x, (kingBug.y || 0) + 3.0, kingBug.z);
    if (kp.visible) {
      const ex = Math.max(66, Math.min(world.width - 66, kp.x));
      const ey = Math.max(128, Math.min(world.height - 190, kp.y - 4));
      eliteStatusEl.hidden = false;
      eliteStatusEl.style.left = `${ex.toFixed(1)}px`;
      eliteStatusEl.style.top = `${ey.toFixed(1)}px`;
      const khp = Math.max(0, Math.ceil(kingBug.hp));
      elitePipEls.forEach((pip, i) => pip.classList.toggle('on', i < khp));
      elitePipsEl.setAttribute('aria-label', `独角虫王生命 ${khp}/5`);
      eliteStatusEl.classList.toggle('low', khp <= 2);
    } else {
      eliteStatusEl.hidden = true;
    }
  } else if (eliteStatusEl) {
    eliteStatusEl.hidden = true;
  }
}

// ---------- 操作 ----------
let activePointerId = null;
const keys = new Set();

function applyPointer(clientX, clientY, pointerType) {
  if (!world || sim.mode !== 'playing') return;
  const g = world.pointerToGround(clientX, clientY);
  if (!g) return;
  const lift = pointerType === 'touch' ? 0.46 : 0;
  sim.setTarget(g.x, g.z - lift);
}

canvas.addEventListener('pointerdown', (e) => {
  if (sim.mode !== 'playing') return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  activePointerId = e.pointerId;
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    /* noop */
  }
  applyPointer(e.clientX, e.clientY, e.pointerType);
  e.preventDefault();
});

canvas.addEventListener('pointermove', (e) => {
  if (activePointerId !== e.pointerId || sim.mode !== 'playing') return;
  applyPointer(e.clientX, e.clientY, e.pointerType);
  e.preventDefault();
});

function endPointer(e) {
  if (activePointerId !== e.pointerId) return;
  activePointerId = null;
  try {
    canvas.releasePointerCapture(e.pointerId);
  } catch {
    /* noop */
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('lostpointercapture', () => {
  activePointerId = null;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const MOVE_KEYS = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'];
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (MOVE_KEYS.includes(k)) {
    keys.add(k);
    e.preventDefault();
    return;
  }
  if (k === 'f' && sim.mode === 'playing') {
    e.preventDefault();
    if (sim.fury >= FURY_COST && sim.furyActive <= 0) {
      audio.unlock();
      sim.activateFury();
    }
    return;
  }
  if (k === ' ' || k === 'escape' || k === 'p') {
    if (sim.mode === 'playing') {
      e.preventDefault();
      sim.pause();
    } else if (sim.mode === 'paused') {
      e.preventDefault();
      sim.resume();
    }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => {
  keys.clear();
  activePointerId = null;
});

// 按钮动作
function beginFromGesture(action) {
  audio.unlock();
  action();
}

startBtn.addEventListener('click', () => {
  if (sim.mode !== 'menu') return;
  beginFromGesture(() => {
    audio.play('click');
    sim.start();
  });
});

pauseBtn.addEventListener('click', () => {
  if (sim.mode !== 'playing') return;
  audio.play('click');
  sim.pause();
});

resumeBtn.addEventListener('click', () => {
  if (sim.mode !== 'paused') return;
  audio.unlock();
  audio.play('click');
  sim.resume();
});

const restartHandler = () => {
  if (sim.mode !== 'paused' && sim.mode !== 'result' && sim.mode !== 'playing') return;
  beginFromGesture(() => {
    audio.play('click');
    sim.restart();
  });
};
const homeHandler = () => {
  if (sim.mode !== 'paused' && sim.mode !== 'result') return;
  audio.play('click');
  sim.goHome();
};
pauseRestartBtn.addEventListener('click', restartHandler);
resultRestartBtn.addEventListener('click', restartHandler);
pauseHomeBtn.addEventListener('click', homeHandler);
resultHomeBtn.addEventListener('click', homeHandler);

furyBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (sim.mode !== 'playing' || sim.furyActive > 0) return;
  if (sim.fury >= FURY_COST) {
    audio.unlock();
    sim.activateFury();
  } else {
    if (furyBtn.animate) {
      furyBtn.animate(
        [
          { transform: 'translateX(0)' },
          { transform: 'translateX(-4px)' },
          { transform: 'translateX(4px)' },
          { transform: 'translateX(0)' },
        ],
        { duration: 220, easing: 'ease-out' }
      );
    }
  }
});

// 页面切后台自动暂停
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    keys.clear();
    activePointerId = null;
    if (sim.mode === 'playing') sim.pause();
  } else {
    lastTs = performance.now();
  }
});

// 尺寸变化
function handleResize() {
  if (world) world.resize();
}
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => setTimeout(handleResize, 140));
if (window.visualViewport) window.visualViewport.addEventListener('resize', handleResize);

// ---------- 可选奖励桥接（仅当外部奖励入口加载时使用，默认不显示任何入口） ----------
window.__GAISHI_REWARD_BRIDGE__ = {
  grantShield(count = 1) {
    return sim.grantShieldForNextRun(count);
  },
  getShieldPending() {
    return sim.pendingShield;
  },
  isShieldActive() {
    return sim.shieldCharges;
  },
};

// ---------- 调试接口 ----------
window.__GAISHI_DEBUG__ = {
  getState() {
    return { ...sim.getState(), muted: audio.isMuted() };
  },
  start() {
    sim.start();
  },
  pause() {
    return sim.pause();
  },
  resume() {
    return sim.resume();
  },
  restart() {
    sim.restart();
  },
  home() {
    sim.goHome();
  },
  forceFury() {
    sim.setFury(FURY_COST);
  },
  setTime(seconds) {
    sim.setTime(seconds);
  },
  spawnBug(type = 'aphid') {
    sim.debugSpawn(type);
  },
  activateFury() {
    return sim.activateFury();
  },
  setTarget(x, z) {
    sim.setTarget(x, z);
  },
  addFury(n) {
    sim.setFury(sim.fury + n);
  },
  setPlantHp(index, hp) {
    return sim.debugSetPlantHp(index, hp);
  },
  clearBugs() {
    sim.bugs.length = 0;
    sim.pendingPeck = null;
  },
  freezeSpawns() {
    sim.spawnTimer = 1e9;
    sim.eliteStates.forEach((es) => {
      es.warned = true;
      es.spawned = true;
    });
  },
  project(x, z, y = 0) {
    return world ? world.project(x, y, z) : null;
  },
  internals() {
    return {
      mode: sim.mode,
      timeLeft: sim.timeLeft,
      peckCooldown: sim.chicken.peckCooldown,
      peckTimer: sim.chicken.peckTimer,
      pendingPeck: sim.pendingPeck ? { ...sim.pendingPeck } : null,
      furyActive: sim.furyActive,
      chicken: { ...sim.chicken },
    };
  },
  renderInfo() {
    if (!world) return null;
    const r = world.renderer.info;
    return {
      calls: r.render.calls,
      triangles: r.render.triangles,
      points: r.render.points,
      geometries: r.memory.geometries,
      textures: r.memory.textures,
      programs: r.programs ? r.programs.length : 0,
    };
  },
};

// ---------- 启动 ----------
setModeUI('menu');
resetHudState();
updateMenuBest();

let lastTs = performance.now();
let clock = 0;
let perfAcc = 0;
let perfFrames = 0;
let qualityLevel = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - lastTs) / 1000;
  lastTs = now;
  const dt = Math.min(Math.max(rawDt, 0), 0.12);
  clock += dt;

  // 移动端自适应清晰度：持续低于约 28fps 时逐级降低渲染分辨率，优先保证操作顺滑
  if (world && !window.__GAISHI_NO_AUTO_QUALITY__ && rawDt > 0 && rawDt < 0.5) {
    perfAcc += rawDt;
    perfFrames++;
    if (perfAcc >= 2) {
      const avg = perfAcc / perfFrames;
      if (avg > 0.036 && qualityLevel < 2) {
        qualityLevel++;
        world.setQualityLevel(qualityLevel);
      }
      perfAcc = 0;
      perfFrames = 0;
    }
  }

  if (sim.mode === 'playing') {
    let kx = 0;
    let kz = 0;
    if (keys.has('a') || keys.has('arrowleft')) kx -= 1;
    if (keys.has('d') || keys.has('arrowright')) kx += 1;
    if (keys.has('w') || keys.has('arrowup')) kz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) kz += 1;
    sim.setKeyAxis(kx, kz);
  } else {
    sim.setKeyAxis(0, 0);
  }

  sim.update(dt);
  const events = sim.takeEvents();
  let playDt = dt;
  if (sim.mode === 'menu') playDt = 0;
  if (world) {
    world.processEvents(events);
    world.sync(sim, playDt, clock);
  }
  handleEvents(events);
  updateHud();
  if (world) world.render();
}

requestAnimationFrame(frame);
