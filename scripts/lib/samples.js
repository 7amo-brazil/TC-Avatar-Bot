'use strict';

const sharp = require('sharp');

const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const png = (b) => sharp(b).png().toBuffer();

async function avatar(hue = 280) {
  const s = 800;
  return png(
    svg(s, s, `
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},80%,62%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},70%,22%)"/></linearGradient>
      <radialGradient id="r" cx="0.5" cy="0.38" r="0.6"><stop offset="0" stop-color="#fff" stop-opacity="0.45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${s}" height="${s}" fill="url(#g)"/><rect width="${s}" height="${s}" fill="url(#r)"/>
    <circle cx="400" cy="320" r="150" fill="#14121c"/>
    <path d="M110 800 C110 560 260 500 400 500 C540 500 690 560 690 800 Z" fill="#14121c"/>
    <circle cx="340" cy="310" r="16" fill="hsl(${hue},90%,75%)"/><circle cx="460" cy="310" r="16" fill="hsl(${hue},90%,75%)"/>`),
  );
}

async function banner(hue = 260) {
  const w = 1600, h = 600;
  let shapes = '';
  for (let i = 0; i < 14; i++) {
    const x = (i * 137) % w, y = (i * 89) % h, r = 40 + ((i * 53) % 120);
    shapes += `<circle cx="${x}" cy="${y}" r="${r}" fill="hsl(${(hue + i * 14) % 360},80%,60%)" opacity="0.18"/>`;
  }
  return png(svg(w, h, `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},75%,30%)"/><stop offset="1" stop-color="hsl(${(hue + 70) % 360},80%,50%)"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>${shapes}`));
}

async function scenic(w, h, hue = 20) {
  const m = (k, y, c, o) => {
    let d = `M0 ${h}`;
    for (let i = 0; i <= 12; i++) d += ` L${(w / 12) * i} ${y + Math.sin(i * k) * h * 0.06 + Math.cos(i * k * 1.7) * h * 0.04}`;
    return `${d} L${w} ${h} Z`.replace(/^/, `<path fill="${c}" opacity="${o}" d="`).concat('"/>');
  };
  return png(
    svg(w, h, `
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${(hue + 240) % 360},60%,18%)"/><stop offset="0.55" stop-color="hsl(${(hue + 320) % 360},70%,45%)"/><stop offset="1" stop-color="hsl(${hue},95%,62%)"/></linearGradient>
      <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff6d0"/><stop offset="0.45" stop-color="#ffd27a"/><stop offset="1" stop-color="#ff9a4a" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <circle cx="${w * 0.5}" cy="${h * 0.58}" r="${Math.min(w, h) * 0.22}" fill="url(#sun)"/>
    ${m(0.9, h * 0.66, '#3b1d4f', 0.9)}${m(1.3, h * 0.74, '#25123a', 0.95)}${m(1.7, h * 0.84, '#120a20', 1)}`),
  );
}

async function neon(w, h) {
  let lines = '';
  for (let i = 0; i < 18; i++) lines += `<rect x="${(i * w) / 18}" y="0" width="${w / 90}" height="${h}" fill="hsl(${200 + i * 8},100%,60%)" opacity="0.12" transform="skewX(-14)"/>`;
  return png(
    svg(w, h, `
    <defs><radialGradient id="a" cx="0.3" cy="0.4" r="0.8"><stop offset="0" stop-color="#2a63ff"/><stop offset="0.5" stop-color="#1b1363"/><stop offset="1" stop-color="#05030f"/></radialGradient>
    <radialGradient id="b" cx="0.8" cy="0.7" r="0.5"><stop offset="0" stop-color="#ff3da5" stop-opacity="0.65"/><stop offset="1" stop-color="#ff3da5" stop-opacity="0"/></radialGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#a)"/><rect width="${w}" height="${h}" fill="url(#b)"/>${lines}`),
  );
}

module.exports = { avatar, banner, scenic, neon };

const { createCanvas } = require('@napi-rs/canvas');

async function animatedGif(w, h, frames, drawFrame, delay = 80) {
  const bufs = [];
  for (let i = 0; i < frames; i++) {
    const c = createCanvas(w, h);
    drawFrame(c.getContext('2d'), i / frames, w, h);
    bufs.push(c.toBuffer('image/png'));
  }
  return sharp(bufs, { join: { animated: true } }).gif({ delay: Array(frames).fill(delay), loop: 0 }).toBuffer();
}

const animatedAvatar = (hue = 300, frames = 16) =>
  animatedGif(256, 256, frames, (x, p, w, h) => {
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, `hsl(${(hue + p * 360) % 360},80%,55%)`);
    g.addColorStop(1, `hsl(${(hue + 80 + p * 360) % 360},75%,25%)`);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    x.fillStyle = '#14121c';
    x.beginPath();
    x.arc(128, 100, 48, 0, 7);
    x.fill();
    x.fillRect(48, 160, 160, 120);
    x.fillStyle = '#fff';
    x.beginPath();
    x.arc(128 + Math.cos(p * 6.283) * 90, 128 + Math.sin(p * 6.283) * 90, 14, 0, 7);
    x.fill();
  });

const animatedBanner = (hue = 260, frames = 20) =>
  animatedGif(600, 200, frames, (x, p, w, h) => {
    const g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, `hsl(${hue},70%,28%)`);
    g.addColorStop(1, `hsl(${hue + 70},80%,45%)`);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    for (let k = 0; k < 4; k++) {
      x.beginPath();
      x.moveTo(0, h);
      for (let px = 0; px <= w; px += 20) x.lineTo(px, h * 0.55 + Math.sin(px / 70 + p * 6.283 + k) * 22 + k * 14);
      x.lineTo(w, h);
      x.closePath();
      x.fillStyle = `hsla(${hue + k * 30},90%,65%,0.25)`;
      x.fill();
    }
  });

module.exports.animatedAvatar = animatedAvatar;
module.exports.animatedBanner = animatedBanner;

module.exports.animatedWallpaper = (w = 640, h = 360, frames = 14) =>
  animatedGif(w, h, frames, (x, p, W, H) => {
    const g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, `hsl(${(200 + p * 120) % 360},80%,35%)`);
    g.addColorStop(1, `hsl(${(280 + p * 120) % 360},85%,18%)`);
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    const r = x.createRadialGradient(W * (0.2 + p * 0.6), H * 0.5, 0, W * (0.2 + p * 0.6), H * 0.5, H * 0.6);
    r.addColorStop(0, 'rgba(255,230,160,0.95)');
    r.addColorStop(1, 'rgba(255,200,100,0)');
    x.fillStyle = r;
    x.fillRect(0, 0, W, H);
  }, 90);
