import { centeredBand, drawFittedText, placeCenteredHitbox, resolveSafeRegions, isPointInteractive } from './lib/safe-layout.js';
import { drawButton, inRect } from './ui.js';

export function createFeed(shared, onEnter) {
  const overlay = shared.overlay;
  let W = 1, H = 1, regions = null, buttonRect = null, titleBand = null;
  let pressed = false, down = null, ripple = null;

  function layout(snapshot) {
    W = overlay.W; H = overlay.H;
    const vp = { left: 0, top: 0, right: W, bottom: H };
    regions = resolveSafeRegions(vp, snapshot, 'feed');
    const safe = regions.safe;
    titleBand = centeredBand(safe.top + 8, safe.top + 150, regions);
    const bw = Math.max(140, Math.min(W * 0.76, 320));
    const bh = Math.max(52, Math.min(64, W * 0.15));
    const bottomMargin = Math.max(20, W * 0.055);
    const placed = placeCenteredHitbox({
      width: bw, height: bh,
      preferredY: safe.bottom - bh / 2 - bottomMargin,
      hardMinWidth: 120, minHeight: 48, bottomGap: bottomMargin,
    }, regions);
    buttonRect = { x: placed.x, y: placed.y, width: placed.width, height: placed.height };
  }

  function drawHud(now) {
    if (!regions || !overlay.begin(now)) return;
    const ctx = overlay.ctx, font = overlay.fontFamily, safe = regions.safe;
    const gTop = ctx.createLinearGradient(0, 0, 0, Math.min(H * 0.42, safe.top + 240));
    gTop.addColorStop(0, 'rgba(10,26,48,0.78)'); gTop.addColorStop(1, 'rgba(10,26,48,0)');
    ctx.fillStyle = gTop; ctx.fillRect(0, 0, W, Math.min(H * 0.42, safe.top + 240));
    const gBot = ctx.createLinearGradient(0, H * 0.6, 0, H);
    gBot.addColorStop(0, 'rgba(10,26,24,0)'); gBot.addColorStop(1, 'rgba(10,26,24,0.86)');
    ctx.fillStyle = gBot; ctx.fillRect(0, H * 0.6, W, H * 0.4);

    const cx = titleBand ? titleBand.cx : W / 2;
    const top = titleBand ? titleBand.top : safe.top + 10;
    const availW = Math.max(120, (titleBand ? titleBand.width : W * 0.84) - 12);
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const titleSize = Math.min(56, Math.max(34, availW * 0.17));
    ctx.font = `900 ${titleSize}px ${font}`;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText('盖世小鸡', cx, top + titleSize * 0.58 + 4, availW);
    ctx.fillStyle = '#fff9e9';
    ctx.fillText('盖世小鸡', cx, top + titleSize * 0.58, availW);
    // 副标题红带
    const subW = Math.min(availW * 0.62, 210), subH = Math.max(28, titleSize * 0.52), subY = top + titleSize * 1.08;
    ctx.fillStyle = '#c43e2c';
    ctx.beginPath();
    const sx = cx - subW / 2, sr = subH / 2;
    ctx.moveTo(sx + sr, subY); ctx.lineTo(sx + subW - sr, subY);
    ctx.quadraticCurveTo(sx + subW, subY, sx + subW, subY + sr);
    ctx.quadraticCurveTo(sx + subW, subY + subH, sx + subW - sr, subY + subH);
    ctx.lineTo(sx + sr, subY + subH);
    ctx.quadraticCurveTo(sx, subY + subH, sx, subY + sr);
    ctx.quadraticCurveTo(sx, subY, sx + sr, subY);
    ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#ffde96'; ctx.stroke();
    ctx.font = `800 ${Math.max(15, Math.min(22, subH * 0.56))}px ${font}`;
    ctx.fillStyle = '#fff3da';
    ctx.fillText('珍植保卫战', cx, subY + subH / 2, subW - 18);
    ctx.font = `700 ${Math.max(13, Math.min(18, W * 0.046))}px ${font}`;
    ctx.fillStyle = '#ffe9b8';
    ctx.fillText('一鸡在手，虫群退散！', cx, subY + subH + 26, availW);
    // 玩法三点
    const lines = ['按住拖动 · 小鸡自动啄虫', '守护五株珍植 · 少受伤更盛放', '蓄满功夫 · 点右下角放旋风'];
    const lineSize = Math.max(11, Math.min(14, W * 0.036));
    ctx.font = `600 ${lineSize}px ${font}`;
    ctx.fillStyle = 'rgba(255,249,233,0.92)';
    const baseY = Math.min(H * 0.56, subY + subH + 72);
    lines.forEach((t, i) => ctx.fillText(t, cx, baseY + i * (lineSize + 11), availW));
    ctx.restore();

    if (ripple && now - ripple.t < 420) {
      const p = (now - ripple.t) / 420;
      ctx.save(); ctx.strokeStyle = `rgba(255,233,184,${0.75 * (1 - p)})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(ripple.x, ripple.y, 8 + p * 34, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    if (buttonRect) {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.max(11, Math.min(13, W * 0.034))}px ${font}`;
      ctx.fillStyle = 'rgba(255,249,233,0.88)';
      ctx.fillText('点按进入农场，开始 60 秒守护', cx, buttonRect.y - 18, Math.max(120, safe.right - safe.left - 16));
      ctx.restore();
      drawButton(ctx, buttonRect, '开始守护', font, { primary: true, pressed, size: Math.min(25, Math.max(18, W * 0.06)), sub: '60 秒 · 少受伤，养出满园盛放' });
    }
    overlay.end();
  }

  return {
    layout,
    update() {},
    drawHud,
    pointerDown(x, y, id) { down = { x, y, t: performance.now(), id }; pressed = inRect(buttonRect, x, y); },
    pointerMove(x, y, id) { if (!down || down.id !== id) return; if (Math.hypot(x - down.x, y - down.y) > 16) pressed = false; },
    pointerUp(x, y, id) {
      if (!down || down.id !== id) return null;
      const dur = performance.now() - down.t;
      const moved = Math.hypot(x - down.x, y - down.y);
      const was = pressed; down = null; pressed = false;
      if (was && inRect(buttonRect, x, y)) { onEnter(); return 'enter-detail'; }
      if (dur <= 750 && moved <= 16 && regions && isPointInteractive({ x, y }, regions)) {
        ripple = { x, y, t: performance.now() };
        return 'feedback';
      }
      return null;
    },
    pointerCancel() { down = null; pressed = false; },
  };
}
