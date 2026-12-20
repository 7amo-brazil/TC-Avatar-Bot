'use strict';
const { W, rr, glow, softShadow, glare, innerVignette, brandMark, reflect, desk } = require('./common');
const fs = require('node:fs');
const path = require('node:path');
const { loadImage } = require('@napi-rs/canvas');
const config = require('../../config');
const { font } = require('../fonts');
const logoService = require('../../services/logo');

const TILES_DIR = path.join(config.ASSETS_DIR, 'ps5', 'tiles');
const TITLES = [
  ['Grand Theft Auto VI', 'Rockstar Games'],
];
let tilesCache = null;
async function loadTiles() {
  if (tilesCache) return tilesCache;
  const files = fs.existsSync(TILES_DIR) ? fs.readdirSync(TILES_DIR).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort((a, b) => parseInt(a) - parseInt(b)) : [];
  tilesCache = await Promise.all(files.slice(0, 7).map((f) => loadImage(fs.readFileSync(path.join(TILES_DIR, f)))));
  return tilesCache;
}

async function prepare() {
  const [tiles, logo] = await Promise.all([loadTiles(), logoService.getLogoImage()]);
  return { tiles, logo };
}

const SW = 960;
const SH = 540;
const SX = (W - SW) / 2;
const SY = 112;
const BEZEL = 8;
const CHIN = 26;

function rgbToHsl({ r, g, b }) {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

const hsl = (h, s, l, a = 1) => `hsla(${Math.round(((h % 360) + 360) % 360)},${Math.round(s * 100)}%,${Math.round(l * 100)}%,${a})`;

function ui(ctx, color, extra = {}) {
  const base = rgbToHsl(color);
  const { tiles = [], logo = null } = extra;

const bg = ctx.createLinearGradient(0, SY + SH * 0.38, 0, SY + SH);
  bg.addColorStop(0, 'rgba(0,0,0,0)');
  bg.addColorStop(1, 'rgba(0,0,0,0.78)');
  ctx.fillStyle = bg;
  ctx.fillRect(SX, SY + SH * 0.38, SW, SH * 0.62);
  const tg = ctx.createLinearGradient(0, SY, 0, SY + 120);
  tg.addColorStop(0, 'rgba(0,0,0,0.55)');
  tg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = tg;
  ctx.fillRect(SX, SY, SW, 120);

ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = font(700, 21);
  ctx.fillStyle = '#fff';
  ctx.fillText('Games', SX + 52, SY + 62);
  rr(ctx, SX + 52, SY + 72, 36, 3.5, 1.75);
  ctx.fill();
  ctx.font = font(600, 21);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText('Media', SX + 142, SY + 62);

const cy = SY + 54;
  const R = 21;
  const logoCx = SX + SW - 52 - R;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#1b1226';
  ctx.beginPath();
  ctx.arc(logoCx, cy, R + 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (logo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(logoCx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logo, logoCx - R, cy - R, R * 2, R * 2);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(logoCx, cy, R + 1.5, 0, Math.PI * 2);
  ctx.stroke();

  let x = logoCx - R - 24;
  ctx.textAlign = 'right';
  ctx.font = font(600, 19);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText('9:41 PM', x, cy + 7);
  x -= 96;

  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(x - 12, cy, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - 12, cy, 3.4, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(x - 12 + Math.cos(a) * 10, cy + Math.sin(a) * 10);
    ctx.lineTo(x - 12 + Math.cos(a) * 14, cy + Math.sin(a) * 14);
    ctx.stroke();
  }
  x -= 56;

  ctx.beginPath();
  ctx.arc(x - 14, cy - 2, 8.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 8, cy + 4);
  ctx.lineTo(x - 1, cy + 11);
  ctx.stroke();
  ctx.textAlign = 'left';

const bottom = SY + SH - 66;
  const big = 168;
  const small = 96;
  const gap = 14;
  const tx = SX + 50;
  const tileTop = bottom - big;

const [title, sub] = TITLES[0];
  ctx.fillStyle = '#fff';
  ctx.font = font(700, 34);
  ctx.fillText(title, tx, tileTop - 92);
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.font = font(500, 16);
  ctx.fillText(sub, tx, tileTop - 66);
  rr(ctx, tx, tileTop - 50, 124, 40, 20);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.fillStyle = '#16161c';
  ctx.beginPath();
  ctx.moveTo(tx + 24, tileTop - 39);
  ctx.lineTo(tx + 24, tileTop - 21);
  ctx.lineTo(tx + 39, tileTop - 30);
  ctx.closePath();
  ctx.fill();
  ctx.font = font(700, 17);
  ctx.fillText('Play', tx + 50, tileTop - 24);

  const drawTile = (img, x, y, size, r, i) => {
    ctx.save();
    rr(ctx, x, y, size, size, r);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, x, y, size, size);
    } else {
      const g = ctx.createLinearGradient(x, y, x + size, y + size);
      g.addColorStop(0, hsl(base.h + 40 + i * 47, 0.55, 0.38, 0.92));
      g.addColorStop(1, hsl(base.h + 70 + i * 47, 0.55, 0.16, 0.92));
      ctx.fillStyle = g;
      ctx.fillRect(x, y, size, size);
    }
    ctx.restore();
  };

ctx.save();
  ctx.shadowColor = 'rgba(255,255,255,0.38)';
  ctx.shadowBlur = 34;
  rr(ctx, tx, tileTop, big, big, 20);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.restore();
  drawTile(tiles[0], tx, tileTop, big, 20, 0);
  rr(ctx, tx, tileTop, big, big, 20);
  ctx.strokeStyle = 'rgba(255,255,255,0.96)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

let sxp = tx + big + gap + 4;
  for (let i = 1; i <= 6; i++) {
    drawTile(tiles[i], sxp, bottom - small, small, 15, i);

    rr(ctx, sxp, bottom - small, small, small, 15);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    sxp += small + gap;
  }
}

function draw(ctx, wall, color, extra = {}) {
  const cx = W / 2;
  const bx = SX - BEZEL;
  const by = SY - BEZEL;
  const bw = SW + BEZEL * 2;
  const bh = SH + BEZEL + CHIN;
  const footTop = by + bh - 2;
  const groundY = footTop + 52;

glow(ctx, cx, SY + SH / 2, 820, color, 0.5, 0.66);

  ctx.save();
  ctx.shadowColor = `rgba(${color.r},${color.g},${color.b},0.9)`;
  ctx.shadowBlur = 70;
  rr(ctx, bx + 6, by + 6, bw - 12, bh - 12, 14);
  ctx.fillStyle = `rgba(${color.r},${color.g},${color.b},0.55)`;
  ctx.fill();
  ctx.restore();
  desk(ctx, groundY - 1, color);
  softShadow(ctx, cx, groundY + 5, 470, 26, 0.8);

for (const fx of [SX + 130, SX + SW - 130]) {
    const g = ctx.createLinearGradient(fx - 40, 0, fx + 40, 0);
    g.addColorStop(0, '#202026');
    g.addColorStop(0.5, '#5c5c68');
    g.addColorStop(1, '#1b1b20');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(fx - 16, footTop);
    ctx.lineTo(fx + 16, footTop);
    ctx.lineTo(fx + 40, groundY - 7);
    ctx.lineTo(fx - 40, groundY - 7);
    ctx.closePath();
    ctx.fill();
    const base = ctx.createLinearGradient(0, groundY - 8, 0, groundY);
    base.addColorStop(0, '#8a8a96');
    base.addColorStop(1, '#2a2a31');
    ctx.fillStyle = base;
    rr(ctx, fx - 62, groundY - 8, 124, 8, 4);
    ctx.fill();
  }

ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 20;
  rr(ctx, bx, by, bw, bh, 12);
  const body = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
  body.addColorStop(0, '#34343b');
  body.addColorStop(0.5, '#101013');
  body.addColorStop(1, '#08080a');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.restore();
  rr(ctx, bx + 0.75, by + 0.75, bw - 1.5, bh - 1.5, 11.5);
  const rim = ctx.createLinearGradient(0, by, 0, by + bh);
  rim.addColorStop(0, 'rgba(255,255,255,0.34)');
  rim.addColorStop(0.5, 'rgba(255,255,255,0.1)');
  rim.addColorStop(1, 'rgba(255,255,255,0.2)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  rr(ctx, SX - 2, SY - 2, SW + 4, SH + 4, 7);
  ctx.fillStyle = '#000';
  ctx.fill();

ctx.save();
  rr(ctx, SX, SY, SW, SH, 5);
  ctx.clip();
  ctx.drawImage(wall, SX, SY, SW, SH);
  ctx.restore();
  ui(ctx, color, extra);
  innerVignette(ctx, SX, SY, SW, SH, 5, 0.22);
  glare(ctx, SX, SY, SW, SH, 5, 0.9);

brandMark(ctx, cx, SY + SH + CHIN * 0.5 + 0.5, { size: 13, spacing: 4.5, alpha: 0.92 });
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(SX + SW - 20, SY + SH + CHIN * 0.5 + 0.5, 1.8, 0, Math.PI * 2);
  ctx.fill();

reflect(ctx, { x: cx - 420, w: 840, groundY, height: 100, alpha: 0.15 });
}

module.exports = { draw, prepare, screen: { w: SW, h: SH } };
