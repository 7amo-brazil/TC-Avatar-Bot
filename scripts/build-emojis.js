'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createCanvas } = require('@napi-rs/canvas');

const OUT = path.join(__dirname, '..', 'assets', 'emojis');
const S = 128;
fs.mkdirSync(OUT, { recursive: true });

function make(name, draw) {
  const c = createCanvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(14, 10, 114, 118);
  g.addColorStop(0, '#e2c7ff');
  g.addColorStop(0.5, '#b784f5');
  g.addColorStop(1, '#8b4fe0');
  ctx.strokeStyle = g;
  ctx.fillStyle = g;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  draw(ctx, g);
  fs.writeFileSync(path.join(OUT, `${name}.png`), c.toBuffer('image/png'));
}

const circle = (ctx, x, y, r, fill = false) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fill ? ctx.fill() : ctx.stroke();
};
const line = (ctx, ...pts) => {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
};
const rrect = (ctx, x, y, w, h, r, fill = false) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  fill ? ctx.fill() : ctx.stroke();
};
const heart = (ctx) => {
  ctx.beginPath();
  ctx.moveTo(64, 108);
  ctx.bezierCurveTo(10, 72, 14, 22, 50, 22);
  ctx.bezierCurveTo(58, 22, 62, 26, 64, 34);
  ctx.bezierCurveTo(66, 26, 70, 22, 78, 22);
  ctx.bezierCurveTo(114, 22, 118, 72, 64, 108);
  ctx.closePath();
};
const star4 = (ctx, cx, cy, r) => {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.closePath();
};

const icons = {
  profile(ctx) {
    circle(ctx, 64, 42, 22);
    ctx.beginPath();
    ctx.moveTo(20, 112);
    ctx.bezierCurveTo(20, 78, 40, 74, 64, 74);
    ctx.bezierCurveTo(88, 74, 108, 78, 108, 112);
    ctx.stroke();
  },
  wall(ctx) {
    rrect(ctx, 14, 24, 100, 80, 16);
    circle(ctx, 88, 52, 8, true);
    ctx.beginPath();
    ctx.moveTo(16, 92);
    ctx.lineTo(48, 62);
    ctx.lineTo(70, 82);
    ctx.lineTo(86, 68);
    ctx.lineTo(112, 92);
    ctx.stroke();
  },
  heart_on(ctx) {
    heart(ctx);
    ctx.fill();
  },
  heart_off(ctx) {
    heart(ctx);
    ctx.stroke();
  },
  boys(ctx) {
    circle(ctx, 52, 76, 28);
    line(ctx, 72, 56, 104, 24);
    line(ctx, 80, 24, 104, 24, 104, 48);
  },
  girls(ctx) {
    circle(ctx, 64, 46, 28);
    line(ctx, 64, 74, 64, 114);
    line(ctx, 42, 96, 86, 96);
  },
  movies(ctx) {
    rrect(ctx, 18, 54, 92, 56, 10);
    ctx.beginPath();
    ctx.moveTo(14, 46);
    ctx.lineTo(112, 28);
    ctx.stroke();
    line(ctx, 40, 42, 34, 54);
    line(ctx, 66, 37, 60, 50);
    line(ctx, 92, 32, 86, 45);
    circle(ctx, 64, 84, 8, true);
  },
  celebs(ctx) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 48 : 22;
      const x = 64 + Math.cos(a) * r;
      const y = 68 + Math.sin(a) * r;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  },
  matching(ctx) {
    circle(ctx, 46, 64, 32);
    circle(ctx, 82, 64, 32);
  },
  anime_boys(ctx) {

    circle(ctx, 64, 74, 36);
    ctx.beginPath();
    ctx.moveTo(30, 66);
    ctx.lineTo(34, 30);
    ctx.lineTo(50, 46);
    ctx.lineTo(60, 18);
    ctx.lineTo(72, 44);
    ctx.lineTo(90, 26);
    ctx.lineTo(98, 66);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(50, 78, 5, 8, 0, 0, Math.PI * 2);
    ctx.ellipse(78, 78, 5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  },
  anime_girls(ctx) {

    circle(ctx, 64, 72, 34);
    ctx.beginPath();
    ctx.moveTo(32, 62);
    ctx.quadraticCurveTo(64, 28, 96, 62);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(86, 30);
    ctx.lineTo(108, 18);
    ctx.lineTo(108, 44);
    ctx.closePath();
    ctx.moveTo(86, 30);
    ctx.lineTo(64, 18);
    ctx.lineTo(64, 42);
    ctx.closePath();
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.ellipse(50, 76, 5, 8, 0, 0, Math.PI * 2);
    ctx.ellipse(78, 76, 5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    line(ctx, 30, 82, 22, 112);
    line(ctx, 98, 82, 106, 112);
  },
  pc(ctx) {
    rrect(ctx, 12, 22, 104, 68, 12);
    line(ctx, 64, 90, 64, 106);
    line(ctx, 38, 108, 90, 108);
  },
  mobile(ctx) {
    rrect(ctx, 34, 10, 60, 108, 16);
    line(ctx, 54, 24, 74, 24);
    circle(ctx, 64, 102, 3.5, true);
  },
  ps(ctx) {
    rrect(ctx, 10, 36, 108, 60, 30);
    line(ctx, 38, 56, 38, 78);
    line(ctx, 27, 67, 49, 67);
    circle(ctx, 84, 58, 5, true);
    circle(ctx, 98, 74, 5, true);
  },
  next(ctx) {
    line(ctx, 22, 64, 104, 64);
    line(ctx, 72, 32, 104, 64, 72, 96);
  },
  prev(ctx) {
    line(ctx, 106, 64, 24, 64);
    line(ctx, 56, 32, 24, 64, 56, 96);
  },
  search(ctx) {
    circle(ctx, 54, 54, 32);
    line(ctx, 78, 78, 108, 108);
  },
  random(ctx) {
    rrect(ctx, 20, 20, 88, 88, 20);
    [[44, 44], [84, 44], [64, 64], [44, 84], [84, 84]].forEach(([x, y]) => circle(ctx, x, y, 6, true));
  },
  download(ctx) {
    line(ctx, 64, 16, 64, 78);
    line(ctx, 34, 52, 64, 82, 94, 52);
    ctx.beginPath();
    ctx.moveTo(20, 88);
    ctx.lineTo(20, 108);
    ctx.lineTo(108, 108);
    ctx.lineTo(108, 88);
    ctx.stroke();
  },
  dm(ctx) {
    ctx.beginPath();
    ctx.moveTo(14, 62);
    ctx.lineTo(114, 16);
    ctx.lineTo(90, 112);
    ctx.lineTo(60, 80);
    ctx.closePath();
    ctx.stroke();
    line(ctx, 60, 80, 114, 16);
  },
  back(ctx) {
    line(ctx, 46, 30, 22, 54, 46, 78);
    ctx.beginPath();
    ctx.moveTo(22, 54);
    ctx.lineTo(80, 54);
    ctx.quadraticCurveTo(108, 54, 108, 82);
    ctx.quadraticCurveTo(108, 108, 80, 108);
    ctx.lineTo(50, 108);
    ctx.stroke();
  },
  spark(ctx) {
    star4(ctx, 58, 70, 44);
    ctx.fill();
    star4(ctx, 100, 28, 18);
    ctx.fill();
  },
};

for (const [name, fn] of Object.entries(icons)) make(`tc_${name}`, fn);
console.log(`تم توليد ${Object.keys(icons).length} أيقونة في ${OUT}`);
