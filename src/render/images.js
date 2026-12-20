'use strict';
const sharp = require('sharp');
const config = require('../config');

sharp.cache({ files: 0, memory: 48, items: 32 });
sharp.concurrency(Math.min(2, Math.max(1, require('node:os').cpus().length)));

const FORMAT_EXT = { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', avif: 'avif', heif: 'avif', tiff: 'tiff' };
const COPYRIGHT_EXIF = { IFD0: { Artist: config.copyrightOwner, Copyright: config.copyrightOwner } };

class ImageError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const open = (buf, opts = {}) =>
  sharp(buf, { animated: false, limitInputPixels: config.maxPixels, failOn: 'none', ...opts });

async function inspect(buf, { strict = false } = {}) {
  if (!buf || !buf.length) throw new ImageError('EMPTY', 'الملف فارغ');
  if (buf.length > config.maxInputBytes) throw new ImageError('TOO_BIG', 'الملف كبير جداً');
  let meta;
  try {
    meta = await open(buf).metadata();
  } catch (e) {
    throw new ImageError('INVALID', 'الملف ليس صورة صالحة');
  }
  const ext = FORMAT_EXT[meta.format];
  if (!ext) throw new ImageError('FORMAT', `صيغة غير مدعومة (${meta.format || 'unknown'})`);
  if (!meta.width || !meta.height) throw new ImageError('INVALID', 'تعذر قراءة أبعاد الصورة');

if (strict) {
    try {
      await sharp(buf, { animated: false, failOn: 'truncated', limitInputPixels: config.maxPixels }).resize(16, 16, { fit: 'fill' }).raw().toBuffer();
    } catch {
      throw new ImageError('INVALID', 'الملف تالف أو مقطوع');
    }
  }
  const swap = meta.orientation && meta.orientation >= 5;
  return {
    ext,
    format: meta.format,
    width: swap ? meta.height : meta.width,
    height: swap ? meta.width : meta.height,
    animated: (meta.pages || 1) > 1,
  };
}

const prepare = (buf) => open(buf).rotate();

const withCopyright = (buf, quality = 90) =>
  sharp(buf).withExif(COPYRIGHT_EXIF).webp({ quality, effort: 4 }).toBuffer();

async function cover(buf, w, h, { smart = true } = {}) {
  return prepare(buf)
    .resize(Math.round(w), Math.round(h), {
      fit: 'cover',
      position: smart ? sharp.strategy.attention : 'centre',
      kernel: 'lanczos3',
    })
    .png({ compressionLevel: 3 })
    .toBuffer();
}

const square = (buf, size) => cover(buf, size, size, { smart: true });

async function autoBanner(avatarBuf, w, h) {

  const tiny = await prepare(avatarBuf).resize(18, 18, { fit: 'cover', position: 'centre' }).png().toBuffer();
  const base = await sharp(tiny)
    .resize(w, h, { fit: 'fill', kernel: 'cubic' })
    .blur(24)
    .modulate({ saturation: 1.5, brightness: 0.95 })
    .png()
    .toBuffer();

  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0.5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.38"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  );
  return sharp(base).composite([{ input: overlay }]).png().toBuffer();
}

async function dominantColor(buf) {
  const { data, info } = await prepare(buf).resize(32, 32, { fit: 'cover' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let r = 0,
    g = 0,
    b = 0,
    wsum = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const R = data[i],
      G = data[i + 1],
      B = data[i + 2];
    const mx = Math.max(R, G, B),
      mn = Math.min(R, G, B);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const wgt = 0.15 + sat * 1.6 + (mx / 255) * 0.4;
    r += R * wgt;
    g += G * wgt;
    b += B * wgt;
    wsum += wgt;
  }
  r /= wsum;
  g /= wsum;
  b /= wsum;

  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum < 70) {
    const k = 70 / Math.max(lum, 8);
    r = Math.min(255, r * k);
    g = Math.min(255, g * k);
    b = Math.min(255, b * k);
  }
  return { r: Math.round(r), g: Math.round(g), b: Math.round(b) };
}

async function fitUnderBudget(buf, ext, budget = config.maxFileBytes) {
  if (buf.length <= budget) return { buffer: buf, ext, recompressed: false };
  const animated = ext === 'gif' || ext === 'webp';
  const attempt = async (scale, q, fmt) => {
    let p = open(buf, { animated }).rotate();
    if (scale < 1) {
      const meta = await open(buf).metadata();
      p = p.resize({ width: Math.max(64, Math.round(meta.width * scale)) });
    }
    return fmt === 'webp' ? p.webp({ quality: q, effort: 4 }).toBuffer() : p.jpeg({ quality: q, mozjpeg: true }).toBuffer();
  };
  for (const scale of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) {
    for (const q of scale === 1 ? [93, 88, 82, 76, 70] : [82, 74]) {
      for (const fmt of animated ? ['webp'] : ['webp', 'jpeg']) {
        try {
          const out = await attempt(scale, q, fmt);
          if (out.length <= budget) return { buffer: out, ext: fmt === 'webp' ? 'webp' : 'jpg', recompressed: true };
        } catch {

        }
      }
    }
  }
  throw new ImageError('TOO_BIG', 'تعذر ضغط الملف ليناسب حد الرفع');
}

module.exports = { ImageError, inspect, prepare, withCopyright, cover, square, autoBanner, dominantColor, fitUnderBudget, open, FORMAT_EXT };
