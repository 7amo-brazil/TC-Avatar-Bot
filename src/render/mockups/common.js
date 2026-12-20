'use strict';
const path = require('node:path');
const sharp = require('sharp');
const { loadImage, createCanvas } = require('@napi-rs/canvas');
const config = require('../../config');
const { font, sanitizeName } = require('../fonts');

const W = 1600;
const H = 900;

let backdropImg = null;

async function getBackdrop() {
  if (backdropImg) return backdropImg;
  const file = path.join(config.ASSETS_DIR, 'backgrounds', 'wall_bg.png');
  const buf = await sharp(file)
    .resize(W, H, { fit: 'cover', kernel: 'lanczos3' })
    .sharpen({ sigma: 0.7 })
    .modulate({ brightness: 1.08, saturation: 1.1 })
    .png()
    .toBuffer();
  backdropImg = await loadImage(buf);
  return backdropImg;
}

const rgba = (c, a) => `rgba(${c.r},${c.g},${c.b},${a})`;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function glow(ctx, cx, cy, radius, color, alpha, scaleY = 1) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.translate(cx, cy);
  ctx.scale(1, scaleY);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.45, rgba(color, alpha * 0.4));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  ctx.restore();
}

function softShadow(ctx, cx, cy, rx, ry, alpha = 0.6) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(0.6, `rgba(0,0,0,${alpha * 0.35})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

function glare(ctx, x, y, w, h, radius, strength = 1) {
  ctx.save();
  rr(ctx, x, y, w, h, radius);
  ctx.clip();

  const g = ctx.createLinearGradient(x, y, x + w * 0.9, y + h);
  g.addColorStop(0, `rgba(255,255,255,${0.16 * strength})`);
  g.addColorStop(0.38, `rgba(255,255,255,${0.035 * strength})`);
  g.addColorStop(0.62, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w * 0.62, y);
  ctx.lineTo(x + w * 0.18, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();

  const top = ctx.createLinearGradient(0, y, 0, y + 26);
  top.addColorStop(0, `rgba(255,255,255,${0.1 * strength})`);
  top.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = top;
  ctx.fillRect(x, y, w, 26);
  ctx.restore();
}

function innerVignette(ctx, x, y, w, h, radius, strength = 0.3) {
  ctx.save();
  rr(ctx, x, y, w, h, radius);
  ctx.clip();
  const g = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.35, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

let markCache;
function markText() {
  if (markCache === undefined) markCache = sanitizeName(config.watermark, { maxGraphemes: 16 });
  return markCache;
}

function brandMark(ctx, x, y, { size = 12, alpha = 0.8, spacing = 3, weight = 700, align = 'center', tone = 'silver' } = {}) {
  const text = markText();
  if (!text) return;
  ctx.save();
  ctx.font = font(weight, size);
  ctx.letterSpacing = `${spacing}px`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align === 'left' ? 'left' : 'center';
  const w = ctx.measureText(text).width;
  const x0 = align === 'left' ? x : x - w / 2;
  const g = ctx.createLinearGradient(x0, y - size / 2, x0, y + size / 2);
  if (tone === 'white') {
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, `rgba(255,255,255,${alpha * 0.8})`);
  } else {
    g.addColorStop(0, `rgba(235,238,248,${alpha})`);
    g.addColorStop(0.55, `rgba(176,181,198,${alpha})`);
    g.addColorStop(1, `rgba(120,125,142,${alpha})`);
  }
  ctx.fillStyle = g;
  ctx.fillText(text, align === 'left' ? x : x + spacing / 2, y + 0.5);
  ctx.restore();
}

function reflect(ctx, { x, w, groundY, height = 120, alpha = 0.17 }) {
  const k = (typeof ctx.getTransform === 'function' ? ctx.getTransform().a : 1) || 1;
  const pw = Math.max(1, Math.round(w * k));
  const ph = Math.max(1, Math.round(height * k));
  const tmp = createCanvas(pw, ph);
  const t = tmp.getContext('2d');
  t.save();
  t.translate(0, ph);
  t.scale(1, -1);
  t.drawImage(ctx.canvas, Math.round(x * k), Math.round((groundY - height) * k), pw, ph, 0, 0, pw, ph);
  t.restore();
  t.globalCompositeOperation = 'destination-in';
  const g = t.createLinearGradient(0, 0, 0, ph);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.25)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  t.fillStyle = g;
  t.fillRect(0, 0, pw, ph);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(tmp, x, groundY, w, height);
  ctx.restore();
}

function desk(ctx, groundY, color) {
  const x0 = 150;
  const x1 = W - 150;
  const g = ctx.createLinearGradient(0, groundY - 2, 0, groundY + 110);
  g.addColorStop(0, 'rgba(255,255,255,0.10)');
  g.addColorStop(0.08, 'rgba(255,255,255,0.045)');
  g.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.save();

  const m = ctx.createLinearGradient(x0, 0, x1, 0);
  m.addColorStop(0, 'rgba(0,0,0,0)');
  m.addColorStop(0.18, 'rgba(0,0,0,1)');
  m.addColorStop(0.82, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  const tmp = createCanvas(Math.round((x1 - x0) * (ctx.getTransform?.().a || 1)), Math.round(112 * (ctx.getTransform?.().a || 1)));
  const k = tmp.width / (x1 - x0);
  const t = tmp.getContext('2d');
  t.scale(k, k);
  t.fillStyle = g;
  t.translate(-x0, -(groundY - 2));
  t.fillRect(x0, groundY - 2, x1 - x0, 112);
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.globalCompositeOperation = 'destination-in';
  const mm = t.createLinearGradient(0, 0, tmp.width, 0);
  mm.addColorStop(0, 'rgba(0,0,0,0)');
  mm.addColorStop(0.18, 'rgba(0,0,0,1)');
  mm.addColorStop(0.82, 'rgba(0,0,0,1)');
  mm.addColorStop(1, 'rgba(0,0,0,0)');
  t.fillStyle = mm;
  t.fillRect(0, 0, tmp.width, tmp.height);
  ctx.drawImage(tmp, x0, groundY - 2, x1 - x0, 112);
  ctx.restore();
  void color;
}

async function paintBackdrop(ctx) {
  const bg = await getBackdrop();
  ctx.drawImage(bg, 0, 0, W, H);
  ctx.fillStyle = 'rgba(8,4,16,0.34)';
  ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

module.exports = { W, H, getBackdrop, paintBackdrop, rgba, rr, glow, softShadow, glare, innerVignette, brandMark, reflect, desk, markText };
