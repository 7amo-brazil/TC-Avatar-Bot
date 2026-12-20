'use strict';
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const images = require('./images');
const anim = require('./animation');
const { initFonts } = require('./fonts');
const { W, H, paintBackdrop } = require('./mockups/common');

const DEVICES = {
  pc: require('./mockups/pc'),
  mobile: require('./mockups/phone'),
  ps: require('./mockups/ps'),
};

async function renderWallpaperPreview(wallpaper, device) {
  initFonts();
  const mock = DEVICES[device];
  if (!mock) throw new Error(`جهاز غير معروف: ${device}`);

  const [info, color, extra] = await Promise.all([
    images.inspect(wallpaper),
    images.dominantColor(wallpaper),
    mock.prepare ? mock.prepare() : Promise.resolve({}),
  ]);

  if (!info.animated) {
    const wall = await loadImage(await images.cover(wallpaper, mock.screen.w, mock.screen.h, { smart: true }));
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    ctx.lang = 'en';
    await paintBackdrop(ctx);
    mock.draw(ctx, wall, color, extra);
    return { buffer: await images.withCopyright(await canvas.encode('png'), 90), ext: 'webp', animated: false };
  }

  return anim.limitAnimated(() =>
    anim.renderGif({
      scales: [0.7, 0.58, 0.48, 0.4],
      prepare: async (S) => {
        const layer = await anim.loadFrames(wallpaper, mock.screen.w * S, mock.screen.h * S);
        const maxFrames = S >= 0.7 ? 24 : S >= 0.58 ? 20 : S >= 0.48 ? 16 : 12;
        const timeline = anim.buildTimeline([layer], { maxFrames, minStep: 70 });
        return {
          timeline,
          render: async (t) => {
            const canvas = createCanvas(Math.round(W * S), Math.round(H * S));
            const ctx = canvas.getContext('2d');
            ctx.scale(S, S);
            ctx.lang = 'en';
            await paintBackdrop(ctx);
            mock.draw(ctx, anim.frameAt(layer, t), color, extra);
            return canvas;
          },
        };
      },
    }),
  );
}

module.exports = { renderWallpaperPreview };
