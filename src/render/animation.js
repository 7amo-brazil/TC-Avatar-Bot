'use strict';
const sharp = require('sharp');
const { createCanvas, ImageData } = require('@napi-rs/canvas');
const config = require('../config');

const MAX_LOAD_FRAMES = 120;
const DEFAULT_DELAY = 100;

function createLimiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || !queue.length) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    fn().then(resolve, reject).finally(() => {
      active--;
      next();
    });
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
}
const limitAnimated = createLimiter(2);

async function loadFrames(buf, w, h) {
  w = Math.round(w);
  h = Math.round(h);
  const meta = await sharp(buf, { animated: true, limitInputPixels: config.maxPixels, failOn: 'none' }).metadata();
  const pages = Math.min(meta.pages || 1, MAX_LOAD_FRAMES);
  const animated = pages > 1;

  const base = sharp(buf, { animated, limitInputPixels: config.maxPixels, failOn: 'none', pages: animated ? pages : 1 }).rotate();
  const { data, info } = await base
    .resize(w, h, { fit: 'cover', position: animated ? 'centre' : sharp.strategy.attention })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const frameBytes = w * h * 4;
  const count = animated ? Math.floor(info.height / h) || pages : 1;
  const frames = [];
  for (let i = 0; i < count; i++) {
    const c = createCanvas(w, h);
    const slice = new Uint8ClampedArray(data.buffer, data.byteOffset + i * frameBytes, frameBytes);
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(slice), w, h), 0, 0);
    frames.push(c);
  }

  let delays = [0];
  if (animated) {
    const src = Array.isArray(meta.delay) ? meta.delay : [];
    delays = Array.from({ length: count }, (_, i) => {
      const d = Number(src[i]);
      return Number.isFinite(d) && d > 0 ? Math.max(20, d) : DEFAULT_DELAY;
    });
  }
  return { frames, delays, animated, duration: delays.reduce((a, b) => a + b, 0) };
}

const staticLayer = (drawable) => ({ frames: [drawable], delays: [0], animated: false, duration: 0 });

function frameAt(layer, t) {
  if (!layer.animated) return layer.frames[0];
  let x = t % layer.duration;
  for (let i = 0; i < layer.frames.length; i++) {
    x -= layer.delays[i];
    if (x < 0) return layer.frames[i];
  }
  return layer.frames[layer.frames.length - 1];
}

function buildTimeline(layers, { maxFrames = 40, maxDuration = 7000, minStep = 60 } = {}) {
  const animatedLayers = layers.filter((l) => l.animated);
  if (!animatedLayers.length) return [{ t: 0, delay: 100 }];
  const period = Math.min(maxDuration, Math.max(...animatedLayers.map((l) => l.duration)));
  const n = Math.max(2, Math.min(maxFrames, Math.floor(period / minStep)));
  const step = period / n;
  const delay = Math.max(40, Math.round(step / 10) * 10);
  return Array.from({ length: n }, (_, i) => ({ t: Math.round(i * step), delay }));
}

function encodeGif(pngFrames, delay, { colours = 256, effort = 4 } = {}) {
  return sharp(pngFrames, { join: { animated: true } })
    .gif({ delay: Array.isArray(delay) ? delay : Array(pngFrames.length).fill(delay), loop: 0, colours, effort, dither: 0.5, interPaletteMaxError: 0, interFrameMaxError: 0 })
    .toBuffer();
}

async function renderGif({ prepare, budget = config.gifBudgetBytes, scales = [0.6, 0.5, 0.42, 0.34] }) {
  let lastErr = null;
  for (const scale of scales) {
    const { timeline, render } = await prepare(scale);
    const frames = [];
    for (let i = 0; i < timeline.length; i++) {
      const canvas = await render(timeline[i].t, i);
      frames.push(canvas.toBuffer('image/png'));
    }
    try {
      const buffer = await encodeGif(frames, timeline.map((f) => f.delay), { effort: scale < 0.5 ? 3 : 4 });
      if (buffer.length <= budget) return { buffer, ext: 'gif', animated: true, scale, frames: frames.length };
      lastErr = new Error(`GIF ${(buffer.length / 1048576).toFixed(1)}MB > ${(budget / 1048576).toFixed(1)}MB`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('تعذر ترميز GIF');
}

module.exports = { loadFrames, staticLayer, frameAt, buildTimeline, encodeGif, renderGif, limitAnimated };
