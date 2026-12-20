'use strict';
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const config = require('../config');
const { t } = require('../utils/i18n');
const images = require('./images');
const anim = require('./animation');
const { initFonts, font } = require('./fonts');

const WIDTH = 1200;
const HEIGHT = 800;
const BANNER = { x: 80, y: 64, w: 1040, h: 400, r: 34 };
const AVATAR_RADIUS = 138;
const AVATAR_Y = 556;
const AVATARS = [{ x: 380, label: 'matching.boy' }, { x: 820, label: 'matching.girl' }];

function roundedRect(ctx, x, y, w, h, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
}

function drawAvatar(ctx, image, x, accent) {
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#090a0d';
  ctx.beginPath();
  ctx.arc(x, AVATAR_Y, AVATAR_RADIUS + 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, AVATAR_Y, AVATAR_RADIUS, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(image, x - AVATAR_RADIUS, AVATAR_Y - AVATAR_RADIUS, AVATAR_RADIUS * 2, AVATAR_RADIUS * 2);
  ctx.restore();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(x, AVATAR_Y, AVATAR_RADIUS + 3, 0, Math.PI * 2);
  ctx.stroke();
}

function drawCard(ctx, { banner, boyAvatar, girlAvatar, color }) {
  const accent = `rgb(${color.r},${color.g},${color.b})`;
  const glow = `rgba(${color.r},${color.g},${color.b},0.18)`;

  const background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  background.addColorStop(0, '#090a10');
  background.addColorStop(0.52, '#11131a');
  background.addColorStop(1, '#08090d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  for (const x of [180, 1020]) {
    const halo = ctx.createRadialGradient(x, 530, 20, x, 530, 360);
    halo.addColorStop(0, glow);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(x - 360, 170, 720, 600);
  }

  ctx.save();
  ctx.shadowColor = glow;
  ctx.shadowBlur = 38;
  ctx.fillStyle = '#11131a';
  roundedRect(ctx, BANNER.x - 3, BANNER.y - 3, BANNER.w + 6, BANNER.h + 6, BANNER.r + 3);
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRect(ctx, BANNER.x, BANNER.y, BANNER.w, BANNER.h, BANNER.r);
  ctx.clip();
  ctx.drawImage(banner, BANNER.x, BANNER.y, BANNER.w, BANNER.h);
  const overlay = ctx.createLinearGradient(0, BANNER.y, 0, BANNER.y + BANNER.h);
  overlay.addColorStop(0, 'rgba(4,5,8,0.12)');
  overlay.addColorStop(0.58, 'rgba(4,5,8,0.08)');
  overlay.addColorStop(1, 'rgba(4,5,8,0.7)');
  ctx.fillStyle = overlay;
  ctx.fillRect(BANNER.x, BANNER.y, BANNER.w, BANNER.h);

  ctx.font = font(700, 22);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(t('matching.title'), WIDTH / 2, BANNER.y + 72);
  ctx.fillStyle = accent;
  roundedRect(ctx, WIDTH / 2 - 34, BANNER.y + 106, 68, 4, 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = `rgba(${color.r},${color.g},${color.b},0.55)`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(AVATARS[0].x + AVATAR_RADIUS + 16, AVATAR_Y);
  ctx.lineTo(WIDTH / 2 - 34, AVATAR_Y);
  ctx.moveTo(WIDTH / 2 + 34, AVATAR_Y);
  ctx.lineTo(AVATARS[1].x - AVATAR_RADIUS - 16, AVATAR_Y);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(WIDTH / 2, AVATAR_Y, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0b0c10';
  ctx.beginPath();
  ctx.arc(WIDTH / 2, AVATAR_Y, 16, 0, Math.PI * 2);
  ctx.fill();

  drawAvatar(ctx, boyAvatar, AVATARS[0].x, accent);
  drawAvatar(ctx, girlAvatar, AVATARS[1].x, accent);

  ctx.font = font(700, 20);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = config.lang === 'ar' ? 'rtl' : 'ltr';
  ctx.fillStyle = '#e9e9ee';
  for (const avatar of AVATARS) {
    roundedRect(ctx, avatar.x - 88, 725, 176, 46, 23);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.fillStyle = '#e9e9ee';
    ctx.fillText(t(avatar.label), avatar.x, 748);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  roundedRect(ctx, 1, 1, WIDTH - 2, HEIGHT - 2, 28);
  ctx.stroke();
}

async function loadLayer(buffer, width, height, animated) {
  if (animated) return anim.loadFrames(buffer, width, height);
  const prepared = width === height ? await images.square(buffer, width) : await images.cover(buffer, width, height);
  return anim.staticLayer(await loadImage(prepared));
}

async function renderMatchingCard({ boyAvatar, girlAvatar, banner }) {
  initFonts();
  const [boyInfo, girlInfo, bannerInfo, color] = await Promise.all([
    images.inspect(boyAvatar),
    images.inspect(girlAvatar),
    images.inspect(banner),
    images.dominantColor(banner),
  ]);
  const animated = boyInfo.animated || girlInfo.animated || bannerInfo.animated;

  if (!animated) {
    const [bannerLayer, boyLayer, girlLayer] = await Promise.all([
      loadLayer(banner, BANNER.w, BANNER.h, false),
      loadLayer(boyAvatar, AVATAR_RADIUS * 2, AVATAR_RADIUS * 2, false),
      loadLayer(girlAvatar, AVATAR_RADIUS * 2, AVATAR_RADIUS * 2, false),
    ]);
    const canvas = createCanvas(WIDTH, HEIGHT);
    drawCard(canvas.getContext('2d'), {
      banner: bannerLayer.frames[0],
      boyAvatar: boyLayer.frames[0],
      girlAvatar: girlLayer.frames[0],
      color,
    });
    return { buffer: await images.withCopyright(await canvas.encode('png'), 92), ext: 'webp', animated: false };
  }

  return anim.limitAnimated(async () => {
    const result = await anim.renderGif({
      prepare: async (scale) => {
        const [bannerLayer, boyLayer, girlLayer] = await Promise.all([
          loadLayer(banner, Math.round(BANNER.w * scale), Math.round(BANNER.h * scale), bannerInfo.animated),
          loadLayer(boyAvatar, Math.round(AVATAR_RADIUS * 2 * scale), Math.round(AVATAR_RADIUS * 2 * scale), boyInfo.animated),
          loadLayer(girlAvatar, Math.round(AVATAR_RADIUS * 2 * scale), Math.round(AVATAR_RADIUS * 2 * scale), girlInfo.animated),
        ]);
        const timeline = anim.buildTimeline([bannerLayer, boyLayer, girlLayer], { maxFrames: scale >= 0.6 ? 36 : 24 });
        return {
          timeline,
          render: (time) => {
            const canvas = createCanvas(Math.round(WIDTH * scale), Math.round(HEIGHT * scale));
            const ctx = canvas.getContext('2d');
            ctx.scale(scale, scale);
            drawCard(ctx, {
              banner: anim.frameAt(bannerLayer, time),
              boyAvatar: anim.frameAt(boyLayer, time),
              girlAvatar: anim.frameAt(girlLayer, time),
              color,
            });
            return canvas;
          },
        };
      },
    });
    return { buffer: result.buffer, ext: 'gif', animated: true };
  });
}

module.exports = { renderMatchingCard, WIDTH, HEIGHT };
