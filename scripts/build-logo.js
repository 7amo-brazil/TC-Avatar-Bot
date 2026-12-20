'use strict';

const path = require('node:path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'assets', 'banners', 'default_panel.png');
const OUT = path.join(ROOT, 'assets', 'brand', 'logo.png');
const SIZE = 512;

(async () => {

  const crop = { left: 1231, top: 6, width: 45, height: 65 };
  const emblem = await sharp(SRC).extract(crop).toBuffer();

  const { data, info } = await sharp(emblem).raw().toBuffer({ resolveWithObject: true });
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (x > 2 && x < info.width - 3 && y > 2 && y < info.height - 3) continue;
      const i = (y * info.width + x) * info.channels;
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
  }
  const bg = `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;

  const up = await sharp(emblem).resize({ height: 300, kernel: 'lanczos3' }).sharpen({ sigma: 1.1 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bgR = r / n, bgG = g / n, bgB = b / n;
  const rgba = Buffer.alloc(up.info.width * up.info.height * 4);
  for (let i = 0, j = 0; i < up.data.length; i += up.info.channels, j += 4) {
    const dr = up.data[i] - bgR, dg = up.data[i + 1] - bgG, db = up.data[i + 2] - bgB;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    const a = Math.max(0, Math.min(1, (dist - 28) / 46));
    rgba[j] = up.data[i];
    rgba[j + 1] = up.data[i + 1];
    rgba[j + 2] = up.data[i + 2];
    rgba[j + 3] = Math.round(a * 255);
  }
  const em = await sharp(rgba, { raw: { width: up.info.width, height: up.info.height, channels: 4 } }).png().toBuffer();
  const emMeta = { width: up.info.width, height: up.info.height };
  const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><defs><radialGradient id="g" cx="0.5" cy="0.4" r="0.75"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#241238"/></radialGradient><clipPath id="c"><circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${SIZE / 2}"/></clipPath></defs><rect width="100%" height="100%" fill="url(#g)" clip-path="url(#c)"/></svg>`);
  await sharp(base)
    .composite([{ input: em, left: Math.round((SIZE - emMeta.width) / 2), top: Math.round((SIZE - emMeta.height) / 2) }])
    .png()
    .toFile(OUT);
  console.log('logo →', OUT);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
