import { drawFittedText } from './lib/safe-layout.js';

export function inRect(r, x, y) {
  return !!r && x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}
export function inCircle(c, x, y) {
  return !!c && Math.hypot(x - c.x, y - c.y) <= c.r;
}
export function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(Math.abs(r), w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
export function drawButton(ctx, r, label, font, opts = {}) {
  const { primary = true, pressed = false, size = 20, sub = '' } = opts;
  ctx.save();
  const y = pressed ? r.y + 2 : r.y;
  if (primary) {
    const g = ctx.createLinearGradient(0, y, 0, y + r.height);
    g.addColorStop(0, pressed ? '#ffd98a' : '#ffe6a8');
    g.addColorStop(1, pressed ? '#e8a23e' : '#f7bf5a');
    ctx.fillStyle = g;
    roundRect(ctx, r.x, y, r.width, r.height, Math.min(22, r.height * 0.34));
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,249,233,0.9)';
    ctx.stroke();
    ctx.fillStyle = '#163e36';
  } else {
    ctx.fillStyle = pressed ? 'rgba(255,255,255,0.22)' : 'rgba(255,249,233,0.14)';
    roundRect(ctx, r.x, y, r.width, r.height, Math.min(22, r.height * 0.34));
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,222,150,0.65)';
    ctx.stroke();
    ctx.fillStyle = '#fff9e9';
  }
  if (sub) {
    drawFittedText(ctx, label, r.x + r.width / 2, y + r.height * 0.38, r.width - 24, r.height * 0.46, { fontSize: size, minFontSize: 12, fontWeight: '900', fontFamily: font, maxLines: 1 });
    drawFittedText(ctx, sub, r.x + r.width / 2, y + r.height * 0.74, r.width - 24, r.height * 0.26, { fontSize: Math.max(10, size * 0.46), minFontSize: 9, fontWeight: '600', fontFamily: font, maxLines: 1 });
  } else {
    drawFittedText(ctx, label, r.x + r.width / 2, y + r.height / 2, r.width - 20, r.height - 10, { fontSize: size, minFontSize: 11, fontWeight: '900', fontFamily: font, maxLines: 1 });
  }
  ctx.restore();
}
export function drawPill(ctx, x, y, w, h, opts = {}) {
  const { fill = 'rgba(16,62,54,0.78)', stroke = 'rgba(255,222,150,0.35)', radius = h / 2 } = opts;
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.lineWidth = 1.5; ctx.strokeStyle = stroke; ctx.stroke(); }
  ctx.restore();
}
export function drawIconButton(ctx, r, kind, font) {
  ctx.save();
  roundRect(ctx, r.x, r.y, r.width, r.height, r.width * 0.32);
  ctx.fillStyle = 'rgba(16,62,54,0.78)'; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,222,150,0.45)'; ctx.stroke();
  ctx.fillStyle = '#fff3da';
  const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  if (kind === 'pause') {
    ctx.fillRect(cx - 8, cy - 10, 6, 20); ctx.fillRect(cx + 2, cy - 10, 6, 20);
  } else if (kind === 'sound') {
    ctx.beginPath(); ctx.moveTo(cx - 11, cy - 4); ctx.lineTo(cx - 5, cy - 4); ctx.lineTo(cx + 2, cy - 11); ctx.lineTo(cx + 2, cy + 11); ctx.lineTo(cx - 5, cy + 4); ctx.lineTo(cx - 11, cy + 4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 3, cy, 9, -0.8, 0.8); ctx.lineWidth = 2.2; ctx.strokeStyle = '#fff3da'; ctx.stroke();
  }
  ctx.restore();
}
export function drawPlantIcon(ctx, id, cx, cy, s) {
  const colors = { orchid: '#8a7bff', fruit: '#ff6a5a', vine: '#25d6bd', sun: '#ffb52e', peach: '#ff8f9c' };
  ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = colors[id] || '#ffd45c';
  if (id === 'orchid') {
    for (let i = 0; i < 6; i++) { ctx.save(); ctx.rotate(i * Math.PI / 3); ctx.beginPath(); ctx.ellipse(0, -s * 0.42, s * 0.16, s * 0.38, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(0, 0, s * 0.16, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'fruit') {
    ctx.beginPath(); ctx.arc(0, s * 0.08, s * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4ea85c'; ctx.beginPath(); ctx.ellipse(s * 0.22, -s * 0.36, s * 0.24, s * 0.12, -0.5, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'vine') {
    ctx.beginPath(); ctx.moveTo(0, s * 0.45); ctx.bezierCurveTo(-s * 0.65, 0, -s * 0.3, -s * 0.55, 0, -s * 0.2); ctx.bezierCurveTo(s * 0.3, -s * 0.55, s * 0.65, 0, 0, s * 0.45); ctx.fill();
    ctx.fillStyle = '#d8fff8'; ctx.beginPath(); ctx.arc(0, s * 0.12, s * 0.11, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'sun') {
    for (let i = 0; i < 8; i++) { ctx.save(); ctx.rotate(i * Math.PI / 4); ctx.beginPath(); ctx.ellipse(0, -s * 0.4, s * 0.13, s * 0.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = '#7a4a12'; ctx.beginPath(); ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(-s * 0.05, s * 0.08, s * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.18, s * 0.08, s * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4ea85c'; ctx.beginPath(); ctx.ellipse(s * 0.2, -s * 0.38, s * 0.24, s * 0.11, -0.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
export { drawFittedText };
