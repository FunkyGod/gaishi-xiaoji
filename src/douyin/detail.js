import { PLANT_DEFS, FURY_COST, RANKS, RANK_RULES } from '../game/config.js';
import { resolveSafeRegions, placeCenteredHitbox, centeredBand, drawFittedText } from './lib/safe-layout.js';
import { drawButton, drawPill, drawIconButton, drawPlantIcon, inRect, inCircle, roundRect } from './ui.js';

const FORM_TEXT = { radiant: '华彩盛放', healthy: '茁壮成长', stressed: '带伤坚持', withered: '枯萎了' };

export function createDetail(shared) {
  const { world, sim, overlay } = shared;
  let W = 1, H = 1, regions = null, snapshot = null;
  let buttons = {};
  let pressKind = null;
  let activePointer = null;
  let lastMode = null;
  let floats = [];
  let toast = null;
  let tipUntil = 0;
  let calloutUntil = 0;
  let lastTimerSec = -1, lastScore = -1, lastFury = -1, lastCombo = -1;
  let barPositions = PLANT_DEFS.map(() => ({ left: 0, top: 0 }));

  function computeButtons() {
    const safe = regions ? regions.safe : { left: 0, top: 0, right: W, bottom: H };
    const mode = sim.mode;
    buttons = {};
    if (mode === 'menu') {
      const bw = Math.max(150, Math.min(W * 0.78, 330));
      const bh = Math.max(54, Math.min(66, W * 0.155));
      const bottomMargin = Math.max(18, W * 0.05);
      const placed = placeCenteredHitbox({ width: bw, height: bh, preferredY: safe.bottom - bh / 2 - bottomMargin, hardMinWidth: 120, minHeight: 48, bottomGap: bottomMargin }, regions);
      buttons.start = { x: placed.x, y: placed.y, width: placed.width, height: placed.height };
    } else if (mode === 'playing' || mode === 'paused') {
      const ps = Math.max(38, Math.min(46, W * 0.115));
      buttons.pause = { x: safe.right - ps - 4, y: safe.top + 6, width: ps, height: ps };
      const fr = Math.max(32, Math.min(42, W * 0.105));
      buttons.fury = { x: safe.right - fr - 12, y: safe.bottom - fr - 14, r: fr };
    }
    if (mode === 'paused') {
      const cw = Math.min(W - 36, 310), cx = (W - cw) / 2;
      const cy = H * 0.5;
      buttons.resume = { x: cx + 24, y: cy - 30, width: cw - 48, height: 50 };
      buttons.restart = { x: cx + 24, y: cy + 30, width: cw - 48, height: 44 };
      buttons.home = { x: cx + 24, y: cy + 84, width: cw - 48, height: 44 };
    }
    if (mode === 'result') {
      const card = resultCardRect();
      const bw = (card.w - 42) / 2;
      const by = card.y + card.h - 64;
      buttons.restart = { x: card.x + 16, y: by, width: bw, height: 46 };
      buttons.home = { x: card.x + 26 + bw, y: by, width: bw, height: 46 };
    }
  }

  function resultCardRect() {
    const safe = regions ? regions.safe : { left: 0, top: 0, right: W, bottom: H };
    const maxH = H - 20;
    const cardH = Math.min(maxH, Math.max(430, H * 0.88));
    const cardW = Math.min(W - 20, 420);
    const y = Math.max(10, Math.min(H - cardH - 10, (H - cardH) / 2));
    return { x: (W - cardW) / 2, y, w: cardW, h: cardH };
  }

  function layout(snap) {
    console.log('[dbg-detail-layout]', JSON.stringify(snap && snap.safeArea));
    snapshot = snap;
    W = overlay.W; H = overlay.H;
    regions = resolveSafeRegions({ left: 0, top: 0, right: W, bottom: H }, snap, 'detail');
    computeButtons();
  }

  function handleEvents(events, now) {
    for (const ev of events) {
      if (ev.type === 'start') {
        floats = []; toast = null; tipUntil = now + 2800; lastTimerSec = -1; lastScore = -1; lastFury = -1; lastCombo = -1;
      } else if (ev.type === 'kill') {
        const p = world.project(ev.x, Math.max(0.55, (ev.y || 0) + 0.5), ev.z);
        if (p && p.visible) floats.push({ x: p.x, y: p.y, text: `+${ev.gained}`, color: ev.gained >= 80 ? '#ffe27a' : '#fff9e9', until: now + 900, big: ev.gained >= 80 });
      } else if (ev.type === 'plantHit') {
        const def = PLANT_DEFS[ev.index];
        toast = { text: `${def.name}被啃了！`, tone: 'danger', until: now + 1100 };
      } else if (ev.type === 'guardian') {
        toast = { text: `根脉守护：${ev.name}坚持到最后！`, tone: 'ready', until: now + 2400 };
      } else if (ev.type === 'plantWither') {
        toast = { text: `${ev.name}枯萎了……`, tone: 'danger', until: now + 1600 };
      } else if (ev.type === 'eliteWarn') {
        toast = { text: '独角虫王来袭！', tone: 'danger', until: now + 1700 };
      } else if (ev.type === 'furyReady') {
        toast = { text: '旋风就绪！', tone: 'gold', until: now + 1100 };
      } else if (ev.type === 'fury') {
        calloutUntil = now + 900;
      } else if (ev.type === 'lastTen') {
        toast = { text: '最后 10 秒，全力冲刺！', tone: 'danger', until: now + 1400 };
      } else if (ev.type === 'plantStage') {
        const p = world.project(ev.x || PLANT_DEFS[ev.index].x, 2.2, ev.z || PLANT_DEFS[ev.index].z);
        if (p && p.visible) floats.push({ x: p.x, y: p.y, text: `${ev.name} · ${ev.stageName}`, color: '#ffe9b8', until: now + 1050, note: true });
      } else if (ev.type === 'home') {
        floats = []; toast = null;
      }
    }
  }

  function update(dt, events, now) {
    if (sim.mode !== lastMode) {
      lastMode = sim.mode;
      if (!regions) layout(snapshot);
      computeButtons();
    }
    if (events && events.length) handleEvents(events, now);
    floats = floats.filter((f) => f.until > now);
  }

  function drawMenu(ctx, now) {
    const safe = regions.safe;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(24,34,74,0.72)'); g.addColorStop(0.45, 'rgba(24,34,74,0.12)'); g.addColorStop(0.75, 'rgba(16,40,32,0.25)'); g.addColorStop(1, 'rgba(12,32,26,0.9)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const cx = W / 2;
    const band = centeredBand(safe.top + 6, safe.top + 120, regions);
    const top = band.top;
    const titleSize = Math.min(62, Math.max(38, W * 0.18));
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${titleSize}px ${overlay.fontFamily}`;
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillText('盖世小鸡', cx, top + titleSize * 0.55 + 4, band.width);
    ctx.fillStyle = '#fff9e9'; ctx.fillText('盖世小鸡', cx, top + titleSize * 0.55, band.width);
    const subW = Math.min(band.width * 0.66, 220), subH = Math.max(30, titleSize * 0.5), subY = top + titleSize * 1.04;
    roundRect(ctx, cx - subW / 2, subY, subW, subH, subH / 2);
    ctx.fillStyle = '#c43e2c'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#ffde96'; ctx.stroke();
    ctx.font = `800 ${Math.max(15, Math.min(22, subH * 0.55))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#fff3da'; ctx.fillText('珍植保卫战', cx, subY + subH / 2, subW - 16);
    ctx.font = `700 ${Math.max(13, Math.min(18, W * 0.046))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#ffe9b8'; ctx.fillText('一鸡在手，虫群退散！', cx, subY + subH + 26, band.width);
    ctx.restore();

    const lines = ['按住拖动 · 小鸡自动啄虫', '守护五株珍植 · 少受伤更盛放', '蓄满功夫 · 点右下角放旋风'];
    const lsz = Math.max(11, Math.min(15, W * 0.039));
    const lx = cx;
    const ly = Math.min(H * 0.58, subY + subH + 76);
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `600 ${lsz}px ${overlay.fontFamily}`;
    ctx.fillStyle = 'rgba(255,249,233,0.95)';
    lines.forEach((t, i) => {
      const yy = ly + i * (lsz + 16);
      roundRect(ctx, cx - Math.min(W * 0.42, 170), yy - lsz * 0.95, Math.min(W * 0.84, 340), lsz * 1.9, lsz);
      ctx.fillStyle = 'rgba(16,62,54,0.55)'; ctx.fill();
      ctx.fillStyle = 'rgba(255,249,233,0.95)'; ctx.fillText(t, lx, yy, Math.min(W * 0.8, 320));
    });
    ctx.restore();

    const bestY = Math.max(ly + lines.length * (lsz + 16) + 12, H * 0.66);
    const bestText = `历史最高分  ${sim.best || 0}`;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(12, Math.min(15, W * 0.038))}px ${overlay.fontFamily}`;
    const bw = Math.min(W * 0.56, 210), bh = 32;
    drawPill(ctx, cx - bw / 2, bestY - bh / 2, bw, bh);
    ctx.fillStyle = '#ffe9b8'; ctx.fillText(bestText, cx, bestY);
    ctx.restore();

    if (buttons.start) {
      drawButton(ctx, buttons.start, '开始守护', overlay.fontFamily, { primary: true, pressed: pressKind === 'start', size: Math.min(26, Math.max(18, W * 0.062)), sub: '60 秒 · 少受伤，养出满园盛放' });
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.max(10, Math.min(13, W * 0.034))}px ${overlay.fontFamily}`;
      ctx.fillStyle = 'rgba(255,233,184,0.85)';
      ctx.fillText('拖动小鸡 · 少伤盛放 · 满槽放旋风', cx, Math.min(H - 10, buttons.start.y + buttons.start.height + 22), W - 24);
      ctx.restore();
    }
  }

  function drawHud(ctx, now) {
    const safe = regions.safe;
    const playing = sim.mode === 'playing';
    const sec = Math.max(0, Math.ceil(sim.timeLeft - 1e-6));
    const pad = 6;
    const topY = safe.top + 6;
    const pillH = Math.max(44, Math.min(54, W * 0.13));
    const timerW = Math.min(112, W * 0.29);
    const scoreW = Math.min(128, W * 0.33);
    const pauseS = Math.max(38, Math.min(46, W * 0.115));
    const cx = W / 2;
    // 顶栏
    drawPill(ctx, safe.left + 2, topY, timerW, pillH, { fill: 'rgba(16,62,54,0.82)' });
    ctx.save(); ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.max(10, Math.min(12, W * 0.031))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#ffe9b8'; ctx.textAlign = 'center';
    ctx.fillText('剩余时间', safe.left + 2 + timerW / 2, topY + pillH * 0.3);
    ctx.font = `900 ${Math.max(20, Math.min(28, W * 0.07))}px ${overlay.fontFamily}`;
    ctx.fillStyle = sec <= 10 ? '#ff9a7a' : '#fff9e9';
    ctx.fillText(`${sec}`, safe.left + 2 + timerW * 0.44, topY + pillH * 0.7);
    ctx.font = `600 ${Math.max(10, Math.min(12, W * 0.031))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#ffe9b8'; ctx.fillText('秒', safe.left + 2 + timerW * 0.76, topY + pillH * 0.74);
    drawPill(ctx, cx - scoreW / 2, topY, scoreW, pillH, { fill: 'rgba(16,62,54,0.82)' });
    ctx.textAlign = 'center';
    ctx.font = `600 ${Math.max(10, Math.min(12, W * 0.031))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#ffe9b8'; ctx.fillText('分数', cx, topY + pillH * 0.3);
    ctx.font = `900 ${Math.max(22, Math.min(30, W * 0.075))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#ffd45c'; ctx.fillText(String(sim.score), cx, topY + pillH * 0.72);
    ctx.restore();
    if (buttons.pause) drawIconButton(ctx, buttons.pause, 'pause', overlay.fontFamily);

    // 连击
    const combo = sim.combo, mult = sim.getMultiplier();
    if (combo >= 2) {
      const cw = Math.min(150, W * 0.4), ch = 32, cy = topY + pillH + 10;
      drawPill(ctx, cx - cw / 2, cy, cw, ch, { fill: combo >= 10 ? 'rgba(150,58,28,0.86)' : 'rgba(16,62,54,0.82)' });
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(13, Math.min(17, W * 0.045))}px ${overlay.fontFamily}`;
      ctx.fillStyle = '#fff3da'; ctx.fillText(`连击 ×${combo}  ×${mult.toFixed(1)}`, cx, cy + ch / 2);
      ctx.restore();
    }

    // 五株植物血条
    const barW = Math.min(100, Math.max(78, W * 0.27));
    const barH = Math.max(32, Math.min(38, W * 0.095));
    const topLimit = topY + pillH + (combo >= 2 ? 50 : 14);
    const botLimit = H - Math.max(96, W * 0.3);
    const half = barW / 2;
    const positions = sim.plants.map((p, i) => {
      const proj = world.project(p.x, world.plantBarY(i), p.z);
      const px = Math.max(half + 4, Math.min(W - half - 4, proj.x));
      let py = Math.max(topLimit, Math.min(botLimit, proj.y - 6));
      // 若虫王下落遮挡，略上移
      return { left: px, top: py, halfW: half, height: barH };
    });
    const placed = [];
    for (const pos of [...positions].sort((a, b) => a.top - b.top)) {
      const collides = (left, top) => placed.some((q) => Math.abs(left - q.left) < pos.halfW + q.halfW + 4 && top > q.top - q.height - 4 && top - pos.height < q.top + 4);
      if (collides(pos.left, pos.top)) {
        const xs = [pos.left], ys = [pos.top];
        for (const q of placed) {
          xs.push(q.left - q.halfW - pos.halfW - 5, q.left + q.halfW + pos.halfW + 5);
          ys.push(q.top - q.height - 5, q.top + pos.height + 5);
        }
        let best = null;
        for (const left of xs) for (const top of ys) {
          if (left < pos.halfW + 4 || left > W - pos.halfW - 4 || top < topLimit || top > botLimit || collides(left, top)) continue;
          const cost = (left - pos.left) ** 2 + 2 * (top - pos.top) ** 2;
          if (!best || cost < best.cost) best = { left, top, cost };
        }
        if (best) { pos.left = best.left; pos.top = best.top; }
      }
      placed.push(pos);
    }
    for (let i = 0; i < sim.plants.length; i++) {
      const p = sim.plants[i];
      const pos = positions[i];
      barPositions[i] = pos;
      const x = pos.left - barW / 2, y = pos.top;
      const form = p.form || 'radiant';
      const stage = p.stage || 0;
      let label;
      if (form === 'withered') label = '枯萎';
      else if (form === 'stressed') label = '受创';
      else if (stage === 0) label = '幼苗';
      else if (stage === 1) label = '抽芽';
      else if (stage === 2) label = '含苞';
      else label = form === 'radiant' ? '盛放' : '茁壮';
      ctx.save();
      roundRect(ctx, x, y, barW, barH, barH * 0.28);
      ctx.fillStyle = p.alive ? 'rgba(16,62,54,0.82)' : 'rgba(30,36,36,0.72)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = p.guardian ? '#ffd45c' : p.alive && p.hp <= 30 ? '#ff8a6a' : 'rgba(255,222,150,0.4)';
      ctx.stroke();
      // 名称 + 形态
      const nameSize = Math.max(10, Math.min(12, barW * 0.115));
      ctx.font = `800 ${nameSize}px ${overlay.fontFamily}`;
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      const dotColor = { orchid: '#8a7bff', fruit: '#ff6a5a', vine: '#25d6bd', sun: '#ffb52e', peach: '#ff8f9c' }[p.id];
      ctx.fillStyle = dotColor; ctx.beginPath(); ctx.arc(x + 9, y + 11, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.alive ? '#fff9e9' : '#b8b8ae';
      ctx.fillText(p.name, x + 16, y + 11);
      ctx.fillStyle = p.alive ? (form === 'radiant' ? '#ffe27a' : form === 'stressed' ? '#ff9a7a' : '#bfe9c8') : '#a8a8a0';
      ctx.textAlign = 'right';
      ctx.fillText(label, x + barW - 6, y + 11);
      // 血条
      const barX = x + 7, barY = y + barH * 0.56, barW2 = barW - 14, barH2 = Math.max(5, barH * 0.16);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(ctx, barX, barY, barW2, barH2, barH2 / 2); ctx.fill();
      const hpRatio = p.alive ? Math.max(0, Math.min(1, p.hp / 100)) : 0;
      if (hpRatio > 0) {
        ctx.fillStyle = form === 'radiant' ? '#7ee0a0' : form === 'healthy' ? '#9fd86a' : form === 'stressed' ? '#ffb35c' : '#ff6a5a';
        roundRect(ctx, barX, barY, Math.max(barH2, barW2 * hpRatio), barH2, barH2 / 2); ctx.fill();
      }
      // 生长格
      const pipY = y + barH - 6, pipW = (barW2 - 9) / 4;
      const filled = p.alive ? Math.max(1, Math.min(4, stage + 1)) : 0;
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = k < filled ? '#ffd45c' : 'rgba(255,255,255,0.18)';
        roundRect(ctx, barX + k * (pipW + 3), pipY - 1.5, pipW, 3, 1.5); ctx.fill();
      }
      // 受袭叹号
      if (p.alive && sim.bugs.some((b) => !b.dead && b.targetPlant === i)) {
        ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(x + barW - 8, y - 2, 9, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff7e8'; ctx.stroke();
        ctx.fillStyle = '#fff7e8'; ctx.font = `900 13px ${overlay.fontFamily}`; ctx.textAlign = 'center'; ctx.fillText('!', x + barW - 8, y - 1);
      }
      ctx.restore();
    }

    // 功夫按钮
    if (buttons.fury) {
      const f = buttons.fury;
      const pct = Math.max(0, Math.min(100, sim.fury));
      const active = sim.furyActive > 0;
      const ready = playing && pct >= FURY_COST && !active;
      ctx.save();
      const g = ctx.createRadialGradient(f.x, f.y - f.r * 0.25, f.r * 0.15, f.x, f.y, f.r);
      if (ready) { g.addColorStop(0, '#fff6c9'); g.addColorStop(0.65, '#ffd45c'); g.addColorStop(1, '#e8902a'); }
      else { g.addColorStop(0, '#2f6b5e'); g.addColorStop(1, '#123a32'); }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = ready ? '#fff9e9' : 'rgba(255,222,150,0.55)'; ctx.stroke();
      // 进度弧
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (pct / 100));
      ctx.lineWidth = 3; ctx.strokeStyle = ready ? '#fff9e9' : '#ffd45c'; ctx.stroke();
      ctx.fillStyle = ready ? '#3a2408' : '#fff9e9';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.max(13, f.r * 0.42)}px ${overlay.fontFamily}`;
      ctx.fillText(active ? '释放中' : '功夫', f.x, f.y - f.r * 0.18);
      ctx.font = `700 ${Math.max(10, f.r * 0.3)}px ${overlay.fontFamily}`;
      ctx.fillText(active ? '' : `${Math.round(pct)}/100`, f.x, f.y + f.r * 0.36);
      ctx.restore();
      if (ready) {
        const tw = 84, th = 24, tx = f.x - tw / 2, ty = f.y - f.r - th - 8;
        drawPill(ctx, tx, ty, tw, th, { fill: 'rgba(255,212,92,0.95)', stroke: '#fff9e9' });
        ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `800 12px ${overlay.fontFamily}`; ctx.fillStyle = '#3a2408'; ctx.fillText('旋风就绪！', f.x, ty + th / 2);
        ctx.restore();
      }
    }

    // 首次提示
    if (playing && now < tipUntil) {
      const tw = Math.min(W - 28, 280), th = 34;
      const tx = (W - tw) / 2, ty = Math.max(topLimit + 6, H * 0.42);
      drawPill(ctx, tx, ty, tw, th, { fill: 'rgba(16,62,54,0.86)' });
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.max(12, Math.min(14, W * 0.037))}px ${overlay.fontFamily}`;
      ctx.fillStyle = '#fff3da'; ctx.fillText('拖动小鸡，靠近虫子就会自动啄！', W / 2, ty + th / 2, tw - 16);
      ctx.restore();
    }
    if (playing) {
      ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.max(10, Math.min(12, W * 0.03))}px ${overlay.fontFamily}`;
      ctx.fillStyle = 'rgba(255,249,233,0.72)';
      ctx.fillText('拖动小鸡 · 自动啄虫', 12, H - Math.max(10, safe.bottom ? H - safe.bottom + 10 : 12));
      ctx.restore();
    }

    // 浮字
    for (const f of floats) {
      const remain = Math.max(0, f.until - now);
      const a = Math.min(1, remain / 320);
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${f.big ? 20 : f.note ? 13 : 15}px ${overlay.fontFamily}`;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(12,32,26,0.85)';
      ctx.strokeText(f.text, f.x, f.y - (1 - remain / 900) * 26);
      ctx.fillStyle = f.color || '#fff9e9';
      ctx.fillText(f.text, f.x, f.y - (1 - remain / 900) * 26);
      ctx.restore();
    }
    // 旋风呼号
    if (now < calloutUntil) {
      const a = Math.min(1, (calloutUntil - now) / 300);
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.min(44, W * 0.13)}px ${overlay.fontFamily}`;
      ctx.lineWidth = 6; ctx.strokeStyle = '#163e36'; ctx.strokeText('金翅旋风！', W / 2, H * 0.34);
      ctx.fillStyle = '#ffe27a'; ctx.fillText('金翅旋风！', W / 2, H * 0.34);
      ctx.restore();
    }
    // Toast
    if (toast && toast.until > now) {
      const tw = Math.min(W - 28, 300), th = 36, tx = (W - tw) / 2, ty = Math.max(topY + pillH + 52, H * 0.3);
      const color = toast.tone === 'danger' ? 'rgba(176,52,38,0.94)' : toast.tone === 'gold' ? 'rgba(190,128,30,0.95)' : toast.tone === 'ready' ? 'rgba(36,120,92,0.95)' : 'rgba(16,62,54,0.92)';
      drawPill(ctx, tx, ty, tw, th, { fill: color, stroke: 'rgba(255,249,233,0.55)' });
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(12, Math.min(15, W * 0.04))}px ${overlay.fontFamily}`;
      ctx.fillStyle = '#fff9e9'; ctx.fillText(toast.text, W / 2, ty + th / 2, tw - 18);
      ctx.restore();
    }
  }

  function drawPause(ctx) {
    ctx.fillStyle = 'rgba(8,24,20,0.62)'; ctx.fillRect(0, 0, W, H);
    const cw = Math.min(W - 36, 310), ch = 336, x = (W - cw) / 2, y = H * 0.5 - 200;
    ctx.save();
    roundRect(ctx, x, y, cw, ch, 22); ctx.fillStyle = 'rgba(18,56,48,0.96)'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,222,150,0.65)'; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9b8'; ctx.font = `700 12px ${overlay.fontFamily}`; ctx.fillText('歇口气', W / 2, y + 30);
    ctx.fillStyle = '#fff9e9'; ctx.font = `900 28px ${overlay.fontFamily}`; ctx.fillText('暂停', W / 2, y + 66);
    ctx.fillStyle = '#cfe9e2'; ctx.font = `600 13px ${overlay.fontFamily}`; ctx.fillText('歇口气，农场等你回来', W / 2, y + 94);
    ctx.fillStyle = '#ffe9b8'; ctx.font = `700 13px ${overlay.fontFamily}`;
    ctx.fillText(`当前分数 ${sim.score} · 剩余时间 ${Math.max(0, Math.ceil(sim.timeLeft))}s`, W / 2, y + 124);
    ctx.restore();
    if (buttons.resume) drawButton(ctx, buttons.resume, '继续守护', overlay.fontFamily, { primary: true, pressed: pressKind === 'resume', size: 19 });
    if (buttons.restart) drawButton(ctx, buttons.restart, '重新开始', overlay.fontFamily, { primary: false, pressed: pressKind === 'restart', size: 16 });
    if (buttons.home) drawButton(ctx, buttons.home, '返回首页', overlay.fontFamily, { primary: false, pressed: pressKind === 'home', size: 16 });
  }

  function drawResult(ctx) {
    const card = resultCardRect();
    const result = sim.lastResult || sim.getState().lastResult;
    ctx.fillStyle = 'rgba(8,24,20,0.68)'; ctx.fillRect(0, 0, W, H);
    const x = card.x, y = card.y, w = card.w, h = card.h;
    ctx.save();
    roundRect(ctx, x, y, w, h, 20); ctx.fillStyle = 'rgba(18,56,48,0.97)'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,222,150,0.7)'; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (!result) { ctx.restore(); return; }
    const info = RANKS[result.rank] || RANKS.C;
    const innerW = w - 28;
    let cy = y + 26;
    ctx.fillStyle = '#ffe9b8'; ctx.font = `700 ${Math.max(11, w * 0.032)}px ${overlay.fontFamily}`;
    ctx.fillText('守护结束', W / 2, cy); cy += 20;
    // 评级 + 标题
    const medalR = Math.max(24, Math.min(32, w * 0.085));
    const medalX = x + 20 + medalR + 4, medalY = cy + medalR;
    ctx.beginPath(); ctx.arc(medalX, medalY, medalR, 0, Math.PI * 2);
    const mg = ctx.createLinearGradient(0, medalY - medalR, 0, medalY + medalR);
    mg.addColorStop(0, result.rank === 'S' ? '#ffe27a' : result.rank === 'A' ? '#ffd45c' : '#b8d8c8');
    mg.addColorStop(1, result.rank === 'S' ? '#e08a2a' : result.rank === 'A' ? '#c47a2a' : '#6e9a88');
    ctx.fillStyle = mg; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#fff9e9'; ctx.stroke();
    ctx.fillStyle = '#163e36'; ctx.font = `900 ${medalR * 1.2}px ${overlay.fontFamily}`;
    ctx.fillText(result.rank, medalX, medalY + 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff9e9'; ctx.font = `900 ${Math.max(18, Math.min(24, w * 0.065))}px ${overlay.fontFamily}`;
    ctx.fillText(info.title, medalX + medalR + 12, medalY - 10, w - (medalX + medalR + 12 - x) - 14);
    ctx.fillStyle = '#cfe9e2'; ctx.font = `600 ${Math.max(10, Math.min(12, w * 0.033))}px ${overlay.fontFamily}`;
    let subText = info.sub;
    if (result.plants && result.plants.some((p) => p.guardian)) subText = '根脉守护保住了最后的希望！';
    ctx.fillText(subText, medalX + medalR + 12, medalY + 14, w - (medalX + medalR + 12 - x) - 14);
    cy = medalY + medalR + 14;
    // 分数
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9b8'; ctx.font = `700 ${Math.max(10, w * 0.03)}px ${overlay.fontFamily}`;
    ctx.fillText('本局分数', W / 2, cy); cy += 20;
    ctx.fillStyle = '#ffd45c'; ctx.font = `900 ${Math.max(30, Math.min(42, w * 0.11))}px ${overlay.fontFamily}`;
    ctx.fillText(String(result.score), W / 2, cy); cy += Math.max(24, w * 0.065);
    if (result.isNewBest) {
      ctx.fillStyle = '#ff9a7a'; ctx.font = `800 ${Math.max(10, w * 0.03)}px ${overlay.fontFamily}`;
      ctx.fillText('新纪录！', W / 2, cy); cy += 18;
    }
    // 五株结果
    const colW = innerW / 5;
    const cardTop = cy;
    result.plants.forEach((p, i) => {
      const cx = x + 14 + colW * (i + 0.5);
      const form = p.form || (p.alive ? 'healthy' : 'withered');
      drawPlantIcon(ctx, PLANT_DEFS[i].id, cx, cardTop + 16, 22);
      ctx.fillStyle = p.alive ? '#fff9e9' : '#a8a8a0';
      ctx.font = `700 ${Math.max(9, Math.min(11, w * 0.028))}px ${overlay.fontFamily}`;
      ctx.fillText(PLANT_DEFS[i].name, cx, cardTop + 38, colW - 4);
      ctx.fillStyle = form === 'radiant' ? '#ffe27a' : form === 'stressed' ? '#ff9a7a' : form === 'withered' ? '#a8a8a0' : '#bfe9c8';
      ctx.font = `700 ${Math.max(9, Math.min(11, w * 0.028))}px ${overlay.fontFamily}`;
      ctx.fillText(FORM_TEXT[form] || '茁壮成长', cx, cardTop + 54, colW - 4);
    });
    cy = cardTop + 72;
    // 统计 2x2
    const stats = [['守住植物', `${result.plantsAlive}/5`], ['最高连击', String(result.maxCombo)], ['消灭虫数', String(result.kills)], ['历史最高分', String(result.best)]];
    const cellW = innerW / 2, cellH = 34;
    stats.forEach(([label, val], i) => {
      const sx = x + 14 + (i % 2) * cellW, sy = cy + Math.floor(i / 2) * (cellH + 4);
      roundRect(ctx, sx + 2, sy, cellW - 4, cellH, 9); ctx.fillStyle = 'rgba(255,249,233,0.08)'; ctx.fill();
      ctx.textAlign = 'left'; ctx.fillStyle = '#cfe9e2'; ctx.font = `600 ${Math.max(10, w * 0.03)}px ${overlay.fontFamily}`;
      ctx.fillText(label, sx + 10, sy + cellH / 2);
      ctx.textAlign = 'right'; ctx.fillStyle = '#fff9e9'; ctx.font = `800 ${Math.max(12, w * 0.038)}px ${overlay.fontFamily}`;
      ctx.fillText(val, sx + cellW - 10, sy + cellH / 2);
    });
    cy += (cellH + 4) * 2 + 6;
    // 成长汇总
    const summary = result.growthSummary || { radiant: 0, healthy: 0, stressed: 0, withered: 0 };
    const sumText = `成长成果  盛放×${summary.radiant || 0}  茁壮×${summary.healthy || 0}  受创×${summary.stressed || 0}  枯萎×${summary.withered || 0}`;
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9b8'; ctx.font = `700 ${Math.max(10, Math.min(12, w * 0.031))}px ${overlay.fontFamily}`;
    ctx.fillText(sumText, W / 2, cy, innerW); cy += 20;
    let growthMsg = '';
    if (summary.perfect) growthMsg = result.rank === 'S' ? '完美守护：五株珍植全部盛放！' : '五株已全部盛放，再冲高分更完美！';
    else if (result.plantsAlive === 5) growthMsg = '再少受点伤，让五株都盛放，解锁完美守护！';
    else if (result.plantsAlive === 0) growthMsg = '先从保护好一株开始，少受伤才能盛放。';
    else growthMsg = '少受伤才能长得盛放，下局把五株都养到最好看！';
    ctx.fillStyle = summary.perfect ? '#ffe27a' : '#cfe9e2';
    ctx.font = `600 ${Math.max(10, Math.min(12, w * 0.03))}px ${overlay.fontFamily}`;
    ctx.fillText(growthMsg, W / 2, cy, innerW);
    ctx.restore();
    if (buttons.restart) drawButton(ctx, buttons.restart, '再守一局', overlay.fontFamily, { primary: true, pressed: pressKind === 'restart', size: 17 });
    if (buttons.home) drawButton(ctx, buttons.home, '返回首页', overlay.fontFamily, { primary: false, pressed: pressKind === 'home', size: 16 });
  }

  function drawHud(now) {
    if (!regions || !overlay.begin(now)) return;
    const ctx = overlay.ctx;
    const mode = sim.mode;
    if (mode === 'menu') drawMenu(ctx, now);
    else if (mode === 'playing') drawHudPlaying(ctx, now);
    else if (mode === 'paused') { drawHudPlaying(ctx, now); drawPause(ctx); }
    else if (mode === 'result') drawResult(ctx);
    overlay.end();
  }
  function drawHudPlaying(ctx, now) { drawHudScene(ctx, now); }
  function drawHudScene(ctx, now) {
    // 复用同一套绘制函数
    drawPlayingLayer(ctx, now);
  }
  function drawPlayingLayer(ctx, now) {
    // 调用上方定义的 drawHud 主体（重命名避免递归）
    drawPlayHud(ctx, now);
  }
  const drawPlayHud = (ctx, now) => {
    const safe = regions.safe;
    const playing = sim.mode === 'playing';
    const sec = Math.max(0, Math.ceil(sim.timeLeft - 1e-6));
    const topY = safe.top + 6;
    const pillH = Math.max(44, Math.min(54, W * 0.13));
    const timerW = Math.min(112, W * 0.29);
    const scoreW = Math.min(128, W * 0.33);
    const cx = W / 2;
    drawPill(ctx, safe.left + 2, topY, timerW, pillH, { fill: 'rgba(16,62,54,0.82)' });
    ctx.save(); ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.max(10, Math.min(12, W * 0.031))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#ffe9b8'; ctx.textAlign = 'center';
    ctx.fillText('剩余时间', safe.left + 2 + timerW / 2, topY + pillH * 0.3);
    ctx.font = `900 ${Math.max(20, Math.min(28, W * 0.07))}px ${overlay.fontFamily}`;
    ctx.fillStyle = sec <= 10 ? '#ff9a7a' : '#fff9e9';
    ctx.fillText(`${sec}`, safe.left + 2 + timerW * 0.44, topY + pillH * 0.7);
    ctx.font = `600 ${Math.max(10, Math.min(12, W * 0.031))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#ffe9b8'; ctx.fillText('秒', safe.left + 2 + timerW * 0.76, topY + pillH * 0.74);
    drawPill(ctx, cx - scoreW / 2, topY, scoreW, pillH, { fill: 'rgba(16,62,54,0.82)' });
    ctx.textAlign = 'center';
    ctx.font = `600 ${Math.max(10, Math.min(12, W * 0.031))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#ffe9b8'; ctx.fillText('分数', cx, topY + pillH * 0.3);
    ctx.font = `900 ${Math.max(22, Math.min(30, W * 0.075))}px ${overlay.fontFamily}`;
    ctx.fillStyle = '#ffd45c'; ctx.fillText(String(sim.score), cx, topY + pillH * 0.72);
    ctx.restore();
    if (buttons.pause) drawIconButton(ctx, buttons.pause, 'pause', overlay.fontFamily);
    const combo = sim.combo, mult = sim.getMultiplier();
    if (combo >= 2) {
      const cw = Math.min(150, W * 0.4), ch = 32, cy = topY + pillH + 10;
      drawPill(ctx, cx - cw / 2, cy, cw, ch, { fill: combo >= 10 ? 'rgba(150,58,28,0.86)' : 'rgba(16,62,54,0.82)' });
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(13, Math.min(17, W * 0.045))}px ${overlay.fontFamily}`;
      ctx.fillStyle = '#fff3da'; ctx.fillText(`连击 ×${combo}  ×${mult.toFixed(1)}`, cx, cy + ch / 2);
      ctx.restore();
    }
    const barW = Math.min(100, Math.max(78, W * 0.27));
    const barH = Math.max(32, Math.min(38, W * 0.095));
    const topLimit = topY + pillH + (combo >= 2 ? 50 : 14);
    const botLimit = H - Math.max(96, W * 0.3);
    const half = barW / 2;
    const positions = sim.plants.map((p, i) => {
      const proj = world.project(p.x, world.plantBarY(i), p.z);
      const px = Math.max(half + 4, Math.min(W - half - 4, proj.x));
      const py = Math.max(topLimit, Math.min(botLimit, proj.y - 6));
      return { left: px, top: py, halfW: half, height: barH };
    });
    const placed = [];
    for (const pos of [...positions].sort((a, b) => a.top - b.top)) {
      const collides = (left, top) => placed.some((q) => Math.abs(left - q.left) < pos.halfW + q.halfW + 4 && top > q.top - q.height - 4 && top - pos.height < q.top + 4);
      if (collides(pos.left, pos.top)) {
        const xs = [pos.left], ys = [pos.top];
        for (const q of placed) { xs.push(q.left - q.halfW - pos.halfW - 5, q.left + q.halfW + pos.halfW + 5); ys.push(q.top - q.height - 5, q.top + pos.height + 5); }
        let best = null;
        for (const left of xs) for (const top of ys) {
          if (left < pos.halfW + 4 || left > W - pos.halfW - 4 || top < topLimit || top > botLimit || collides(left, top)) continue;
          const cost = (left - pos.left) ** 2 + 2 * (top - pos.top) ** 2;
          if (!best || cost < best.cost) best = { left, top, cost };
        }
        if (best) { pos.left = best.left; pos.top = best.top; }
      }
      placed.push(pos);
    }
    for (let i = 0; i < sim.plants.length; i++) {
      const p = sim.plants[i], pos = positions[i];
      barPositions[i] = pos;
      const x = pos.left - barW / 2, y = pos.top;
      const form = p.form || 'radiant', stage = p.stage || 0;
      let label;
      if (form === 'withered') label = '枯萎';
      else if (form === 'stressed') label = '受创';
      else if (stage === 0) label = '幼苗';
      else if (stage === 1) label = '抽芽';
      else if (stage === 2) label = '含苞';
      else label = form === 'radiant' ? '盛放' : '茁壮';
      ctx.save();
      roundRect(ctx, x, y, barW, barH, barH * 0.28);
      ctx.fillStyle = p.alive ? 'rgba(16,62,54,0.82)' : 'rgba(30,36,36,0.72)'; ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = p.guardian ? '#ffd45c' : p.alive && p.hp <= 30 ? '#ff8a6a' : 'rgba(255,222,150,0.4)'; ctx.stroke();
      const nameSize = Math.max(10, Math.min(12, barW * 0.115));
      ctx.font = `800 ${nameSize}px ${overlay.fontFamily}`;
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      const dotColor = { orchid: '#8a7bff', fruit: '#ff6a5a', vine: '#25d6bd', sun: '#ffb52e', peach: '#ff8f9c' }[p.id];
      ctx.fillStyle = dotColor; ctx.beginPath(); ctx.arc(x + 9, y + 11, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.alive ? '#fff9e9' : '#b8b8ae'; ctx.fillText(p.name, x + 16, y + 11);
      ctx.fillStyle = p.alive ? (form === 'radiant' ? '#ffe27a' : form === 'stressed' ? '#ff9a7a' : '#bfe9c8') : '#a8a8a0';
      ctx.textAlign = 'right'; ctx.fillText(label, x + barW - 6, y + 11);
      const barX = x + 7, barY = y + barH * 0.56, barW2 = barW - 14, barH2 = Math.max(5, barH * 0.16);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(ctx, barX, barY, barW2, barH2, barH2 / 2); ctx.fill();
      const hpRatio = p.alive ? Math.max(0, Math.min(1, p.hp / 100)) : 0;
      if (hpRatio > 0) {
        ctx.fillStyle = form === 'radiant' ? '#7ee0a0' : form === 'healthy' ? '#9fd86a' : form === 'stressed' ? '#ffb35c' : '#ff6a5a';
        roundRect(ctx, barX, barY, Math.max(barH2, barW2 * hpRatio), barH2, barH2 / 2); ctx.fill();
      }
      const pipY = y + barH - 6, pipW = (barW2 - 9) / 4;
      const filled = p.alive ? Math.max(1, Math.min(4, stage + 1)) : 0;
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = k < filled ? '#ffd45c' : 'rgba(255,255,255,0.18)';
        roundRect(ctx, barX + k * (pipW + 3), pipY - 1.5, pipW, 3, 1.5); ctx.fill();
      }
      if (p.alive && sim.bugs.some((b) => !b.dead && b.targetPlant === i)) {
        ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(x + barW - 8, y - 2, 9, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff7e8'; ctx.stroke();
        ctx.fillStyle = '#fff7e8'; ctx.font = `900 13px ${overlay.fontFamily}`; ctx.textAlign = 'center'; ctx.fillText('!', x + barW - 8, y - 1);
      }
      ctx.restore();
    }
    if (buttons.fury) {
      const f = buttons.fury;
      const pct = Math.max(0, Math.min(100, sim.fury));
      const active = sim.furyActive > 0;
      const ready = playing && pct >= FURY_COST && !active;
      ctx.save();
      const g = ctx.createRadialGradient(f.x, f.y - f.r * 0.25, f.r * 0.15, f.x, f.y, f.r);
      if (ready) { g.addColorStop(0, '#fff6c9'); g.addColorStop(0.65, '#ffd45c'); g.addColorStop(1, '#e8902a'); }
      else { g.addColorStop(0, '#2f6b5e'); g.addColorStop(1, '#123a32'); }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = ready ? '#fff9e9' : 'rgba(255,222,150,0.55)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (pct / 100));
      ctx.lineWidth = 3; ctx.strokeStyle = ready ? '#fff9e9' : '#ffd45c'; ctx.stroke();
      ctx.fillStyle = ready ? '#3a2408' : '#fff9e9';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.max(13, f.r * 0.42)}px ${overlay.fontFamily}`;
      ctx.fillText(active ? '释放中' : '功夫', f.x, f.y - f.r * 0.18);
      ctx.font = `700 ${Math.max(10, f.r * 0.3)}px ${overlay.fontFamily}`;
      ctx.fillText(active ? '' : `${Math.round(pct)}/100`, f.x, f.y + f.r * 0.36);
      ctx.restore();
      if (ready) {
        const tw = 84, th = 24, tx = f.x - tw / 2, ty = f.y - f.r - th - 8;
        drawPill(ctx, tx, ty, tw, th, { fill: 'rgba(255,212,92,0.95)', stroke: '#fff9e9' });
        ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `800 12px ${overlay.fontFamily}`; ctx.fillStyle = '#3a2408'; ctx.fillText('旋风就绪！', f.x, ty + th / 2);
        ctx.restore();
      }
    }
    if (playing && now < tipUntil) {
      const tw = Math.min(W - 28, 280), th = 34, tx = (W - tw) / 2, ty = Math.max(topLimit + 6, H * 0.42);
      drawPill(ctx, tx, ty, tw, th, { fill: 'rgba(16,62,54,0.86)' });
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.max(12, Math.min(14, W * 0.037))}px ${overlay.fontFamily}`;
      ctx.fillStyle = '#fff3da'; ctx.fillText('拖动小鸡，靠近虫子就会自动啄！', W / 2, ty + th / 2, tw - 16);
      ctx.restore();
    }
    for (const f of floats) {
      const remain = Math.max(0, f.until - now);
      const a = Math.min(1, remain / 320);
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${f.big ? 20 : f.note ? 13 : 15}px ${overlay.fontFamily}`;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(12,32,26,0.85)';
      ctx.strokeText(f.text, f.x, f.y - (1 - remain / 900) * 26);
      ctx.fillStyle = f.color || '#fff9e9';
      ctx.fillText(f.text, f.x, f.y - (1 - remain / 900) * 26);
      ctx.restore();
    }
    if (now < calloutUntil) {
      const a = Math.min(1, (calloutUntil - now) / 300);
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.min(44, W * 0.13)}px ${overlay.fontFamily}`;
      ctx.lineWidth = 6; ctx.strokeStyle = '#163e36'; ctx.strokeText('金翅旋风！', W / 2, H * 0.34);
      ctx.fillStyle = '#ffe27a'; ctx.fillText('金翅旋风！', W / 2, H * 0.34);
      ctx.restore();
    }
    if (toast && toast.until > now) {
      const tw = Math.min(W - 28, 300), th = 36, tx = (W - tw) / 2, ty = Math.max(topY + pillH + 52, H * 0.3);
      const color = toast.tone === 'danger' ? 'rgba(176,52,38,0.94)' : toast.tone === 'gold' ? 'rgba(190,128,30,0.95)' : toast.tone === 'ready' ? 'rgba(36,120,92,0.95)' : 'rgba(16,62,54,0.92)';
      drawPill(ctx, tx, ty, tw, th, { fill: color, stroke: 'rgba(255,249,233,0.55)' });
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(12, Math.min(15, W * 0.04))}px ${overlay.fontFamily}`;
      ctx.fillStyle = '#fff9e9'; ctx.fillText(toast.text, W / 2, ty + th / 2, tw - 18);
      ctx.restore();
    }
  };

  function pointerDown(x, y, id, event) {
    pressKind = null;
    if (sim.mode === 'menu') {
      if (inRect(buttons.start, x, y)) pressKind = 'start';
      return;
    }
    if (sim.mode === 'playing') {
      if (inRect(buttons.pause, x, y)) { pressKind = 'pause'; return; }
      if (inCircle(buttons.fury, x, y)) { pressKind = 'fury'; return; }
      activePointer = id;
      dragTo(event);
      return;
    }
    if (sim.mode === 'paused') {
      if (inRect(buttons.resume, x, y)) pressKind = 'resume';
      else if (inRect(buttons.restart, x, y)) pressKind = 'restart';
      else if (inRect(buttons.home, x, y)) pressKind = 'home';
      return;
    }
    if (sim.mode === 'result') {
      if (inRect(buttons.restart, x, y)) pressKind = 'restart';
      else if (inRect(buttons.home, x, y)) pressKind = 'home';
    }
  }
  function dragTo(event) {
    if (sim.mode !== 'playing') return;
    const g = world.pointerToGround(event.clientX, event.clientY);
    if (!g) return;
    const lift = event.pointerType === 'touch' ? 0.46 : 0;
    sim.setTarget(g.x, g.z - lift);
  }
  function pointerMove(x, y, id, event) {
    if (sim.mode === 'playing' && activePointer === id) dragTo(event);
  }
  function pointerUp(x, y, id, event) {
    if (sim.mode === 'playing' && activePointer === id) activePointer = null;
    const kind = pressKind; pressKind = null;
    if (!kind) return;
    if (kind === 'start' && sim.mode === 'menu' && inRect(buttons.start, x, y)) sim.start();
    else if (kind === 'pause' && sim.mode === 'playing' && inRect(buttons.pause, x, y)) sim.pause();
    else if (kind === 'fury' && sim.mode === 'playing' && inCircle(buttons.fury, x, y)) { if (sim.fury >= FURY_COST && sim.furyActive <= 0) sim.activateFury(); }
    else if (kind === 'resume' && sim.mode === 'paused' && inRect(buttons.resume, x, y)) sim.resume();
    else if (kind === 'restart' && (sim.mode === 'paused' || sim.mode === 'result') && inRect(buttons.restart, x, y)) { floats = []; toast = null; sim.restart(); }
    else if (kind === 'home' && (sim.mode === 'paused' || sim.mode === 'result') && inRect(buttons.home, x, y)) { floats = []; toast = null; sim.goHome(); }
    computeButtons();
  }
  function pointerCancel() { pressKind = null; activePointer = null; }

  return { layout, update, drawHud, pointerDown, pointerMove, pointerUp, pointerCancel, computeButtons, debug: () => ({ W, H, safe: regions && regions.safe, buttons, mode: sim.mode }) };
}
