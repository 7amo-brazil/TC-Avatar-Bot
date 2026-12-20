'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const SRC = path.join(__dirname, '..', 'assets', 'ps5', 'source');
const OUT = path.join(__dirname, '..', 'assets', 'ps5', 'tiles');
const SIZE = 420;

const COVERS = [
  { src: 'gta6.jpg', focusY: 0.5 },
  { src: 'spiderman2.jpg', trim: true, inset: 6, focusY: 0.4 },
  { src: 'god-of-war.jpg', focusY: 0.42 },
  { src: 'rdr2.jpg', focusY: 0.3 },
  { src: 'fc27.jpg', focusY: 0.5 },
  { src: 'minecraft.jpg', focusY: 0.5 },
  { src: 'forza5.jpg', cutTop: 46, focusY: 0.62 },
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (let i = 0; i < COVERS.length; i++) {
    const c = COVERS[i];
    let buf = fs.readFileSync(path.join(SRC, c.src));
    if (c.trim) buf = await sharp(buf).trim({ threshold: 25 }).toBuffer();
    let meta = await sharp(buf).metadata();
    if (c.inset) {

      buf = await sharp(buf).extract({ left: c.inset, top: c.inset, width: meta.width - c.inset * 2, height: meta.height - c.inset * 2 }).toBuffer();
      meta = await sharp(buf).metadata();
    }
    if (c.cutTop) {
      buf = await sharp(buf).extract({ left: 0, top: c.cutTop, width: meta.width, height: meta.height - c.cutTop }).toBuffer();
      meta = await sharp(buf).metadata();
    }
    const side = Math.min(meta.width, meta.height);
    const left = Math.max(0, Math.min(meta.width - side, Math.round(meta.width / 2 - side / 2)));
    const top = Math.max(0, Math.min(meta.height - side, Math.round(c.focusY * meta.height - side / 2)));
    await sharp(buf)
      .extract({ left, top, width: side, height: side })
      .resize(SIZE, SIZE, { kernel: 'lanczos3' })
      .sharpen({ sigma: 0.6 })
      .jpeg({ quality: 90, mozjpeg: true })
      .toFile(path.join(OUT, `${i + 1}.jpg`));
    console.log(`${i + 1}.jpg  ←  ${c.src}`.padEnd(28), `${meta.width}×${meta.height} crop@y=${top}`);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
