'use strict';
const { W, rr, glow, softShadow, glare, innerVignette, brandMark, markText } = require('./common');
const { font, fontStack } = require('../fonts');
const ui = (weight, size) => `${weight} ${size}px "TC Noto", ${fontStack()}`;

const BW = 322;
const BH = 672;
const INSET = 11;
const SW = BW - INSET * 2;
const SH = BH - INSET * 2;
const GAP = 92;
const X1 = (W - (BW * 2 + GAP)) / 2;
const X2 = X1 + BW + GAP;
const Y = 128;
const R_BODY = 56;
const R_SCREEN = 45;

const lg = (ctx, x0, y0, x1, y1, stops) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
};

function body(ctx, x, y) {

  const side = (bx, by, h) => {
    ctx.fillStyle = lg(ctx, bx, 0, bx + 3.5, 0, [
      [0, '#6a6a74'],
      [1, '#2c2c32'],
    ]);
    rr(ctx, bx, y + by, 3.5, h, 1.5);
    ctx.fill();
  };
  side(x - 2.5, 118, 28);
  side(x - 2.5, 168, 52);
  side(x - 2.5, 230, 52);
  side(x + BW - 1, 196, 84);

ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 24;
  rr(ctx, x, y, BW, BH, R_BODY);
  ctx.fillStyle = lg(ctx, x, y, x + BW, y + BH, [
    [0, '#a4a4ae'],
    [0.2, '#4d4d56'],
    [0.5, '#2a2a30'],
    [0.8, '#4a4a53'],
    [1, '#8e8e99'],
  ]);
  ctx.fill();
  ctx.restore();

rr(ctx, x + 3.5, y + 3.5, BW - 7, BH - 7, R_BODY - 3.5);
  ctx.fillStyle = '#050507';
  ctx.fill();
  rr(ctx, x + 0.75, y + 0.75, BW - 1.5, BH - 1.5, R_BODY - 0.75);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  return { sx: x + INSET, sy: y + INSET };
}

function islandAndStatus(ctx, sx, sy, { time, carrier }) {

  rr(ctx, sx + SW / 2 - 48, sy + 11, 96, 28, 14);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.fillStyle = 'rgba(40,40,60,0.9)';
  ctx.beginPath();
  ctx.arc(sx + SW / 2 + 30, sy + 25, 4.5, 0, Math.PI * 2);
  ctx.fill();

const cy = sy + 25;
  ctx.fillStyle = '#fff';
  if (time) {
    ctx.font = ui(700, 15);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('9:41', sx + 52, cy);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  if (carrier) brandMark(ctx, sx + 30, cy, { size: 13, spacing: 1.6, weight: 700, align: 'left', tone: 'white', alpha: 0.95 });

const rx = sx + SW - 24;
  ctx.lineCap = 'round';

  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.2;
  rr(ctx, rx - 22.5, cy - 5.5, 22.5, 11, 3.2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  rr(ctx, rx - 20.8, cy - 3.8, 17.6, 7.6, 1.9);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  rr(ctx, rx + 1.2, cy - 2, 1.8, 4, 0.9);
  ctx.fill();

  const wx = rx - 22.5 - 6 - 8.4;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.7;
  for (let r = 1; r <= 3; r++) {
    ctx.beginPath();
    ctx.arc(wx, cy + 4.6, r * 3.1, Math.PI * 1.26, Math.PI * 1.74);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(wx, cy + 4.2, 1.25, 0, Math.PI * 2);
  ctx.fill();

  const sigW = 2.6;
  const sigGap = 2.3;
  const sigLeft = wx - 9.8 - 6 - (4 * sigW + 3 * sigGap);
  for (let i = 0; i < 4; i++) {
    const h = 3.8 + i * 2.3;
    rr(ctx, sigLeft + i * (sigW + sigGap), cy + 5.5 - h, sigW, h, 0.9);
    ctx.fill();
  }
  ctx.lineCap = 'butt';
}

function appIcon(ctx, x, y, size, alpha = 0.24) {
  const g = ctx.createLinearGradient(x, y, x, y + size);
  g.addColorStop(0, `rgba(255,255,255,${alpha + 0.08})`);
  g.addColorStop(1, `rgba(255,255,255,${alpha - 0.07})`);
  rr(ctx, x, y, size, size, size * 0.27);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function homeScreen(ctx, sx, sy) {
  islandAndStatus(ctx, sx, sy, { time: true });
  const cell = 64;
  const gx = sx + 22;
  const gy = sy + 78;
  const rowH = 92;
  const label = (x, y) => {
    rr(ctx, x + 8, y, 36, 5, 2.5);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fill();
  };

const wx = gx + 6;
  const wy = gy;
  const ww = cell + 52;
  const wh = rowH + 52;
  const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
  wg.addColorStop(0, 'rgba(255,255,255,0.30)');
  wg.addColorStop(1, 'rgba(255,255,255,0.14)');
  rr(ctx, wx, wy, ww, wh, 26);
  ctx.fillStyle = wg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (markText()) {

    brandMark(ctx, wx + 16, wy + 26, { size: 17, spacing: 2, weight: 700, align: 'left', tone: 'white', alpha: 0.95 });
  } else {
    rr(ctx, wx + 16, wy + 18, 46, 8, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
  }
  rr(ctx, wx + 16, wy + 36, 74, 22, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fill();

for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (r < 2 && c < 2) continue;
      const x = gx + c * cell + 6;
      const y = gy + r * rowH;
      appIcon(ctx, x, y, 52);
      label(x, y + 60);
    }
  }

const dy = sy + SH - 126;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === 0 ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(sx + SW / 2 + (i - 1) * 13, dy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

const dockY = sy + SH - 104;
  const dg = ctx.createLinearGradient(0, dockY, 0, dockY + 84);
  dg.addColorStop(0, 'rgba(255,255,255,0.26)');
  dg.addColorStop(1, 'rgba(255,255,255,0.14)');
  rr(ctx, sx + 12, dockY, SW - 24, 84, 32);
  ctx.fillStyle = dg;
  ctx.fill();
  for (let c = 0; c < 4; c++) appIcon(ctx, gx + c * cell + 6 - 10 + 10, dockY + 16, 52, 0.28);

rr(ctx, sx + SW / 2 - 54, sy + SH - 12, 108, 4.5, 2.25);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fill();
}

function lockScreen(ctx, sx, sy) {
  islandAndStatus(ctx, sx, sy, { time: false, carrier: true });
  const cx = sx + SW / 2;

ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2;
  rr(ctx, cx - 6, sy + 62, 12, 9, 2.5);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, sy + 62, 4.6, Math.PI, 0);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = ui(600, 17);
  ctx.fillText('Thursday, December 3', cx, sy + 106);
  ctx.font = ui(700, 112);
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.fillText('9:41', cx, sy + 208);
  ctx.textAlign = 'left';

const by = sy + SH - 84;
  const circle = (x) => {
    ctx.beginPath();
    ctx.arc(x, by, 25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18,18,24,0.5)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  const lx = sx + 44;
  const rx = sx + SW - 44;
  circle(lx);
  circle(rx);

  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.moveTo(lx - 7, by - 12);
  ctx.lineTo(lx + 7, by - 12);
  ctx.lineTo(lx + 4.5, by - 5);
  ctx.lineTo(lx - 4.5, by - 5);
  ctx.closePath();
  ctx.fill();
  rr(ctx, lx - 4.5, by - 4, 9, 17, 2.5);
  ctx.fill();
  ctx.fillStyle = 'rgba(18,18,24,0.7)';
  rr(ctx, lx - 1.5, by, 3, 5, 1.5);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  rr(ctx, rx - 13, by - 8, 26, 18, 5);
  ctx.fill();
  rr(ctx, rx - 5, by - 12, 10, 6, 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(18,18,24,0.75)';
  ctx.beginPath();
  ctx.arc(rx, by + 1.5, 5.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(rx, by + 1.5, 2.2, 0, Math.PI * 2);
  ctx.fill();

  rr(ctx, cx - 54, sy + SH - 12, 108, 4.5, 2.25);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fill();
}

function draw(ctx, wall, color) {
  glow(ctx, W / 2, Y + BH / 2, 820, color, 0.32, 0.8);
  softShadow(ctx, X1 + BW / 2, Y + BH + 22, 190, 20, 0.6);
  softShadow(ctx, X2 + BW / 2, Y + BH + 22, 190, 20, 0.6);

  [
    [X1, 'home'],
    [X2, 'lock'],
  ].forEach(([x, mode]) => {
    const { sx, sy } = body(ctx, x, Y);
    ctx.save();
    rr(ctx, sx, sy, SW, SH, R_SCREEN);
    ctx.clip();
    ctx.drawImage(wall, sx, sy, SW, SH);

    if (mode === 'home') {
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      ctx.fillRect(sx, sy, SW, SH);
    }

    const tg = ctx.createLinearGradient(0, sy, 0, sy + 150);
    tg.addColorStop(0, 'rgba(0,0,0,0.28)');
    tg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(sx, sy, SW, 150);
    const bg = ctx.createLinearGradient(0, sy + SH - 180, 0, sy + SH);
    bg.addColorStop(0, 'rgba(0,0,0,0)');
    bg.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = bg;
    ctx.fillRect(sx, sy + SH - 180, SW, 180);
    ctx.restore();

    if (mode === 'home') homeScreen(ctx, sx, sy);
    else lockScreen(ctx, sx, sy);

    innerVignette(ctx, sx, sy, SW, SH, R_SCREEN, 0.18);
    glare(ctx, sx, sy, SW, SH, R_SCREEN, 0.85);
  });
}

module.exports = { draw, screen: { w: SW, h: SH } };
