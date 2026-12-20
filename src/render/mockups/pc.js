'use strict';
const { W, rr, glow, softShadow, glare, innerVignette, brandMark, reflect, desk } = require('./common');
const { font } = require('../fonts');

const SW = 960;
const SH = 540;
const SX = (W - SW) / 2;
const SY = 116;
const BEZEL = 12;
const CHIN = 30;

function metal(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}

function desktopUi(ctx) {

  for (let i = 0; i < 4; i++) {
    const x = SX + 34;
    const y = SY + 30 + i * 92;
    const g = ctx.createLinearGradient(x, y, x, y + 54);
    g.addColorStop(0, 'rgba(255,255,255,0.30)');
    g.addColorStop(1, 'rgba(255,255,255,0.12)');
    rr(ctx, x, y, 54, 54, 13);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    rr(ctx, x + 4, y + 62, 46, 6, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fill();
  }

const th = 44;
  const ty = SY + SH - th;
  ctx.fillStyle = 'rgba(14,14,20,0.66)';
  ctx.fillRect(SX, ty, SW, th);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fillRect(SX, ty, SW, 1);

  const colors = ['#8fd0ff', '#ffd479', '#9bf0b8', '#ff9ab0', '#c8aaff', '#ffffff'];
  const size = 26;
  const gap = 13;
  const total = colors.length * size + (colors.length - 1) * gap;
  let ix = SX + SW / 2 - total / 2;
  colors.forEach((c, i) => {
    const iy = ty + (th - size) / 2;
    const g = ctx.createLinearGradient(ix, iy, ix, iy + size);
    g.addColorStop(0, c);
    g.addColorStop(1, 'rgba(60,40,90,0.95)');
    rr(ctx, ix, iy, size, size, 7);
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.globalAlpha = 1;
    if (i === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      rr(ctx, ix + size / 2 - 8, iy + size + 3, 16, 3, 1.5);
      ctx.fill();
    }
    ix += size + gap;
  });

const rx = SX + SW - 24;
  const cy = ty + th / 2;
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = font(600, 12);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('9:41 PM', rx, cy - 7);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = font(400, 11);
  ctx.fillText('12/3/2026', rx, cy + 8);

  const sx = rx - 86;
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1.6;
  rr(ctx, sx, cy - 5, 18, 10, 3);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  rr(ctx, sx + 2.5, cy - 2.5, 10, 5, 1.5);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(sx - 22, cy - 3);
  ctx.lineTo(sx - 18, cy - 3);
  ctx.lineTo(sx - 13, cy - 7);
  ctx.lineTo(sx - 13, cy + 7);
  ctx.lineTo(sx - 18, cy + 3);
  ctx.lineTo(sx - 22, cy + 3);
  ctx.closePath();
  ctx.fill();
  for (let r = 1; r <= 3; r++) {
    ctx.beginPath();
    ctx.arc(sx - 46, cy + 5, r * 4.2, Math.PI * 1.25, Math.PI * 1.75);
    ctx.stroke();
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function draw(ctx, wall, color) {
  const cx = W / 2;
  const neckTop = SY + SH + CHIN - 3;
  const by = neckTop + 122;
  const groundY = by + 22;

glow(ctx, cx, SY + SH / 2, 780, color, 0.34, 0.62);
  desk(ctx, groundY - 1, color);
  softShadow(ctx, cx, groundY + 4, 340, 24, 0.75);

ctx.fillStyle = metal(ctx, cx - 70, 0, cx + 70, 0, [
    [0, '#26262c'],
    [0.3, '#7a7a86'],
    [0.55, '#52525c'],
    [1, '#1f1f25'],
  ]);
  ctx.beginPath();
  ctx.moveTo(cx - 60, neckTop);
  ctx.lineTo(cx + 60, neckTop);
  ctx.lineTo(cx + 38, by + 4);
  ctx.lineTo(cx - 38, by + 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(cx - 34, neckTop + 4, 3, by - neckTop - 4);

ctx.fillStyle = metal(ctx, 0, by, 0, by + 24, [
    [0, '#9a9aa6'],
    [0.45, '#52525c'],
    [1, '#1b1b20'],
  ]);
  rr(ctx, cx - 190, by, 380, 22, 11);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  rr(ctx, cx - 172, by + 1.5, 344, 2, 1);
  ctx.fill();

const bx = SX - BEZEL;
  const bY = SY - BEZEL;
  const bw = SW + BEZEL * 2;
  const bh = SH + BEZEL + CHIN;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 56;
  ctx.shadowOffsetY = 24;
  rr(ctx, bx, bY, bw, bh, 18);
  ctx.fillStyle = metal(ctx, bx, bY, bx + bw, bY + bh, [
    [0, '#3d3d46'],
    [0.45, '#17171b'],
    [1, '#0a0a0d'],
  ]);
  ctx.fill();
  ctx.restore();

  rr(ctx, bx + 0.75, bY + 0.75, bw - 1.5, bh - 1.5, 17.5);
  ctx.strokeStyle = metal(ctx, bx, bY, bx, bY + bh, [
    [0, 'rgba(255,255,255,0.32)'],
    [0.5, 'rgba(255,255,255,0.10)'],
    [1, 'rgba(255,255,255,0.18)'],
  ]);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  rr(ctx, SX - 3, SY - 3, SW + 6, SH + 6, 10);
  ctx.fillStyle = '#000';
  ctx.fill();

ctx.save();
  rr(ctx, SX, SY, SW, SH, 7);
  ctx.clip();
  ctx.drawImage(wall, SX, SY, SW, SH);
  ctx.restore();
  desktopUi(ctx);
  innerVignette(ctx, SX, SY, SW, SH, 7, 0.26);
  glare(ctx, SX, SY, SW, SH, 7);

brandMark(ctx, cx, SY + SH + CHIN * 0.5 + 1, { size: 14, spacing: 4.5, alpha: 0.92 });
  ctx.fillStyle = 'rgba(140,210,255,0.9)';
  ctx.beginPath();
  ctx.arc(SX + SW - 22, SY + SH + CHIN * 0.5 + 1, 1.9, 0, Math.PI * 2);
  ctx.fill();

reflect(ctx, { x: cx - 380, w: 760, groundY, height: 110, alpha: 0.16 });
}

module.exports = { draw, screen: { w: SW, h: SH } };
