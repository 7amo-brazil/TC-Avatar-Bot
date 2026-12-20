'use strict';
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const config = require('../config');
const images = require('./images');
const anim = require('./animation');
const { initFonts, font, sanitizeName, graphemes } = require('./fonts');

const W = 1200;
const H = 813;
const BANNER_H = 406;
const AVATAR = 300;
const RING = 18;
const PAD = 50;
const CX = PAD + AVATAR / 2;
const CY = BANNER_H + 14;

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
const hsl = (h, s, l) => `hsl(${Math.round(h)},${Math.round(s * 100)}%,${Math.round(l * 100)}%)`;

function themeFrom(color) {
  const { h, s } = rgbToHsl(color);
  const sat = Math.min(0.4, Math.max(0.1, s * 0.5));
  return { body: hsl(h, sat, 0.17), bubble: hsl(h, sat * 0.9, 0.095), edge: hsl(h, sat, 0.26) };
}

const roundedRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};

function fitText(ctx, text, { maxWidth, size, minSize, weight }) {
  let s = size;
  ctx.font = font(weight, s);
  while (ctx.measureText(text).width > maxWidth && s > minSize) {
    s -= 2;
    ctx.font = font(weight, s);
  }
  if (ctx.measureText(text).width <= maxWidth) return { text, size: s };
  const g = graphemes(text);
  let lo = 1;
  let hi = g.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(g.slice(0, mid).join('') + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return { text: g.slice(0, lo).join('').trimEnd() + '…', size: s };
}

function drawPresence(ctx, x, y, kind, body) {
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, 46, 0, Math.PI * 2);
  ctx.fill();
  const circle = (r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  if (kind === 'online') circle(33, '#23a55a');
  else if (kind === 'idle') {
    circle(33, '#f0b232');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x - 13, y - 13, 18, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'offline') {
    circle(33, '#80848e');
    circle(15, body);
  } else {
    circle(33, '#f23f43');
    ctx.fillStyle = body;
    roundedRect(ctx, x - 19, y - 6.5, 38, 13, 6.5);
    ctx.fill();
  }
}

function drawBubble(ctx, text, theme) {
  if (!text) return;
  const bx = CX + AVATAR / 2 + 70;
  const bh = 92;
  const by = CY + 36;
  const padX = 36;
  const maxW = W - bx - 44;
  const fit = fitText(ctx, text, { maxWidth: maxW - padX * 2, size: 38, minSize: 24, weight: 600 });
  ctx.font = font(600, fit.size);
  const bw = ctx.measureText(fit.text).width + padX * 2;

  ctx.fillStyle = theme.bubble;
  roundedRect(ctx, bx, by, bw, bh, bh / 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(bx + 8, by - 36, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(bx + 62, by - 12, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#dcdee1';
  ctx.textBaseline = 'middle';
  ctx.fillText(fit.text, bx + padX, by + bh / 2 + 2);
  ctx.textBaseline = 'alphabetic';
}

function drawCard(ctx, { banner, avatar, theme, name, user, status, presence }) {
  ctx.lang = 'en';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  roundedRect(ctx, 0, 0, W, H, 44);
  ctx.save();
  ctx.clip();

  ctx.fillStyle = theme.body;
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(banner, 0, 0, W, BANNER_H);

ctx.fillStyle = theme.body;
  ctx.beginPath();
  ctx.arc(CX, CY, AVATAR / 2 + RING, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(CX, CY, AVATAR / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#1e1f24';
  ctx.fillRect(CX - AVATAR / 2, CY - AVATAR / 2, AVATAR, AVATAR);
  ctx.drawImage(avatar, CX - AVATAR / 2, CY - AVATAR / 2, AVATAR, AVATAR);
  ctx.restore();

  drawPresence(ctx, CX + (AVATAR / 2) * 0.72 + 8, CY + (AVATAR / 2) * 0.72 + 8, presence, theme.body);
  drawBubble(ctx, status, theme);

const maxW = W - PAD * 2;
  const nameFit = fitText(ctx, name, { maxWidth: maxW, size: 84, minSize: 40, weight: 700 });
  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, nameFit.size);
  ctx.fillText(nameFit.text, PAD, 678);

  const userFit = fitText(ctx, user, { maxWidth: maxW, size: 46, minSize: 26, weight: 400 });
  ctx.fillStyle = '#c7ccd3';
  ctx.font = font(400, userFit.size);
  ctx.fillText(userFit.text, PAD, 740);

  ctx.restore();

  roundedRect(ctx, 1, 1, W - 2, H - 2, 43);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

async function renderProfileCard({ avatar, banner, name, username, status, presence }) {
  initFonts();
  const cleanName = sanitizeName(name, { maxGraphemes: 32 });
  const cleanUser = sanitizeName(username, { maxGraphemes: 32 });
  const shown = {
    name: cleanName || cleanUser || 'User',
    user: cleanUser || cleanName || 'user',
    status: sanitizeName(status ?? config.profileStatus, { maxGraphemes: 40 }),
    presence: presence || config.presence,
  };

  const [avInfo, bnInfo] = await Promise.all([images.inspect(avatar), banner ? images.inspect(banner) : null]);
  const animated = avInfo.animated || !!bnInfo?.animated;
  const theme = themeFrom(await images.dominantColor(avatar));

  if (!animated) {
    const [avBuf, bnBuf] = await Promise.all([
      images.square(avatar, AVATAR * 2),
      banner ? images.cover(banner, W, BANNER_H) : images.autoBanner(avatar, W, BANNER_H),
    ]);
    const [avImg, bnImg] = await Promise.all([loadImage(avBuf), loadImage(bnBuf)]);
    const canvas = createCanvas(W, H);
    drawCard(canvas.getContext('2d'), { banner: bnImg, avatar: avImg, theme, ...shown });
    return { buffer: await images.withCopyright(await canvas.encode('png'), 92), ext: 'webp', animated: false };
  }

  return anim.limitAnimated(async () => {
    const out = await anim.renderGif({
      prepare: async (S) => {
        const avSize = Math.round(AVATAR * S);
        const bw = Math.round(W * S);
        const bh = Math.round(BANNER_H * S);
        const avLayer = avInfo.animated
          ? await anim.loadFrames(avatar, avSize, avSize)
          : anim.staticLayer(await loadImage(await images.square(avatar, avSize * 2)));
        const bnLayer = bnInfo?.animated
          ? await anim.loadFrames(banner, bw, bh)
          : anim.staticLayer(await loadImage(banner ? await images.cover(banner, bw, bh) : await images.autoBanner(avatar, bw, bh)));
        const maxFrames = S >= 0.6 ? 36 : S >= 0.5 ? 30 : S >= 0.42 ? 24 : 18;
        const timeline = anim.buildTimeline([avLayer, bnLayer], { maxFrames });
        return {
          timeline,
          render: (t) => {
            const canvas = createCanvas(Math.round(W * S), Math.round(H * S));
            const ctx = canvas.getContext('2d');
            ctx.scale(S, S);
            drawCard(ctx, { banner: anim.frameAt(bnLayer, t), avatar: anim.frameAt(avLayer, t), theme, ...shown });
            return canvas;
          },
        };
      },
    });
    return { buffer: out.buffer, ext: 'gif', animated: true };
  });
}

module.exports = { renderProfileCard, drawCard, themeFrom, WIDTH: W, HEIGHT: H };
