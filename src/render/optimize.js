'use strict';

const sharp = require('sharp');
const config = require('../config');

const MB = 1024 * 1024;
const COPYRIGHT_EXIF = { IFD0: { Artist: config.copyrightOwner, Copyright: config.copyrightOwner } };
const cap = (n) => Math.min(n, config.maxFileBytes);

function profiles() {
  const q = config.imageQuality;
  return {
    avatar: { maxSide: 1024, q, chroma: '4:4:4', budget: cap(1 * MB), anim: { side: 512, budget: cap(1.5 * MB) } },
    banner: { maxSide: 1920, q: Math.min(q, 88), chroma: '4:4:4', budget: cap(1.8 * MB), anim: { side: 960, budget: cap(3 * MB) } },
    wallpaper: { maxSide: config.wallpaperMaxPx, q, chroma: '4:2:0', budget: cap(6 * MB), anim: { side: 1280, budget: cap(5 * MB) } },
  };
}

class OptimizeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const open = (buf, opts = {}) => sharp(buf, { animated: false, limitInputPixels: config.maxPixels, failOn: 'none', ...opts });
const EXT = { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif' };

async function finish(out, ext, before, extra = {}) {
  const meta = await open(out).metadata();
  return { buffer: out, ext, width: meta.width, height: meta.height, animated: false, changed: true, before, after: out.length, metadataAdded: true, ...extra };
}

async function optimizeStatic(buf, info, P) {
  const meta = await open(buf).metadata();
  const before = buf.length;
  const long = Math.max(info.width, info.height);
  const base = () => open(buf).rotate();

  let opaque = !meta.hasAlpha;
  if (meta.hasAlpha) {
    try {
      opaque = (await base().stats()).isOpaque;
    } catch {
      opaque = false;
    }
  }

  const fitK = Math.min(1, P.maxSide / long);
  const encode = async (k, quality) => {
    const kk = fitK * k;
    let p = base();
    if (kk < 1) p = p.resize({ width: Math.max(16, Math.round(info.width * kk)), height: Math.max(16, Math.round(info.height * kk)), fit: 'fill', kernel: 'lanczos3' });
    if (opaque) {
      return { buf: await p.withExif(COPYRIGHT_EXIF).jpeg({ quality, mozjpeg: true, progressive: true, chromaSubsampling: P.chroma }).toBuffer(), ext: 'jpg' };
    }

    const png = await p.clone().withExif(COPYRIGHT_EXIF).png({ palette: true, quality: Math.min(100, quality + 6), effort: 8, colours: 256, dither: 0.6 }).toBuffer();
    if (png.length <= P.budget) return { buf: png, ext: 'png' };
    return { buf: await p.withExif(COPYRIGHT_EXIF).webp({ quality, alphaQuality: 95, effort: 5, smartSubsample: true }).toBuffer(), ext: 'webp' };
  };

const q = P.q;
  const ladder = [
    [1, q],
    [1, q - 6],
    [1, q - 12],
    [0.85, q - 10],
    [0.7, q - 12],
    [0.6, q - 14],
    [0.5, q - 16],
    [0.4, q - 18],
  ];
  let best = null;
  for (const [k, quality] of ladder) {
    const r = await encode(k, Math.max(55, quality));
    if (!best || r.buf.length < best.buf.length) best = r;
    if (r.buf.length <= P.budget) {
      best = r;
      break;
    }
  }

  if (best.buf.length > P.budget) throw new OptimizeError('TOO_BIG', 'تعذر ضغط الصورة ضمن الحد');
  return finish(best.buf, best.ext, before);
}

async function optimizeAnimated(buf, info, P) {
  const before = buf.length;
  const A = P.anim;
  const meta = await sharp(buf, { animated: true, limitInputPixels: config.maxPixels, failOn: 'none' }).metadata();
  const pages = meta.pages || 1;
  const long = Math.max(info.width, info.height);
  const asGif = info.format === 'gif';
  const hasCopyright = !!meta.exif?.toString('latin1').includes(config.copyrightOwner);

if (before <= A.budget && long <= A.side * 1.5) {
    if (asGif || hasCopyright) {
      return { buffer: buf, ext: asGif ? 'gif' : 'webp', width: info.width, height: info.height, animated: true, changed: false, before, after: before, pages, metadataAdded: hasCopyright };
    }
  }
  if (pages > 240) throw new OptimizeError('TOO_BIG', 'عدد الإطارات كبير جداً');

  const deadline = Date.now() + 60_000;
  const encode = async (k, fmt) => {
    const target = Math.max(32, Math.round(info.width * Math.min(1, A.side / long) * k));
    const p = sharp(buf, { animated: true, limitInputPixels: config.maxPixels, failOn: 'none' }).resize({ width: Math.min(target, info.width) });

    if (fmt === 'gif') return p.gif({ effort: k >= 0.7 ? 4 : 3, colours: k < 0.6 ? 128 : 256, dither: 0.7, interFrameMaxError: 6, interPaletteMaxError: 4 }).toBuffer();
    return p.withExif(COPYRIGHT_EXIF).webp({ quality: k >= 0.85 ? 80 : k >= 0.6 ? 72 : 64, effort: 4, smartSubsample: true }).toBuffer();
  };

const tryFormat = async (fmt) => {
    let k = 1;
    for (let i = 0; i < 5; i++) {
      if (Date.now() > deadline) return null;
      const out = await encode(k, fmt);
      if (out.length <= A.budget) return out;
      k = Math.max(0.25, k * Math.sqrt(A.budget / out.length) * 0.92);
    }
    return null;
  };

  let out = await tryFormat(asGif ? 'gif' : 'webp');
  let ext = asGif ? 'gif' : 'webp';
  if (!out && asGif) {

    out = await tryFormat('webp');
    ext = 'webp';
  }
  if (!out) throw new OptimizeError('TOO_BIG', 'تعذر ضغط الصورة المتحركة ضمن الحد');
  const m = await sharp(out, { animated: true, failOn: 'none' }).metadata();
  return { buffer: out, ext, width: m.width, height: m.pageHeight || m.height, animated: true, changed: true, before, after: out.length, pages: m.pages || pages, converted: asGif && ext !== 'gif', metadataAdded: ext !== 'gif' };
}

async function optimize(buf, info, role) {
  const P = profiles()[role] || profiles().avatar;
  try {
    return info.animated ? await optimizeAnimated(buf, info, P) : await optimizeStatic(buf, info, P);
  } catch (e) {
    if (e instanceof OptimizeError) throw e;

    const limit = info.animated ? P.anim.budget : P.budget;
    if (buf.length <= Math.max(limit, 0) && EXT[info.format]) {
      return { buffer: buf, ext: EXT[info.format], width: info.width, height: info.height, animated: info.animated, changed: false, before: buf.length, after: buf.length, metadataAdded: false };
    }
    throw new OptimizeError('TOO_BIG', `تعذر ضغط الصورة: ${e.message}`);
  }
}

const fmtBytes = (n) => (n >= MB ? `${(n / MB).toFixed(n >= 10 * MB ? 0 : 1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

module.exports = { optimize, OptimizeError, fmtBytes, profiles };
