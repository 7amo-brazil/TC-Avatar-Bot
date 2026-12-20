'use strict';

const sharp = require('sharp');
const config = require('../config');

const open = (buf) => sharp(buf, { animated: false, failOn: 'none', limitInputPixels: config.maxPixels }).rotate().flatten({ background: '#808080' });

async function dhash(buf) {
  const { data, info } = await open(buf)
    .greyscale()
    .resize(9, 8, { fit: 'fill', kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const a = data[(y * 9 + x) * ch];
      const b = data[(y * 9 + x + 1) * ch];
      bits = (bits << 1n) | (a > b ? 1n : 0n);
    }
  }

  const rgb = await open(buf).resize(2, 2, { fit: 'fill', kernel: 'lanczos3' }).toColourspace('srgb').removeAlpha().raw().toBuffer();
  return bits.toString(16).padStart(16, '0') + rgb.subarray(0, 12).toString('hex');
}

const popcount = (n) => {
  let c = 0;
  while (n) {
    c += Number(n & 1n);
    n >>= 1n;
  }
  return c;
};

const distance = (a, b) => popcount(BigInt(`0x${a.slice(0, 16)}`) ^ BigInt(`0x${b.slice(0, 16)}`));

function colorDelta(a, b) {
  if (a.length < 40 || b.length < 40) return 0;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Math.abs(parseInt(a.slice(16 + i * 2, 18 + i * 2), 16) - parseInt(b.slice(16 + i * 2, 18 + i * 2), 16));
  return sum / 12;
}

const isFlat = (h) => {
  const n = popcount(BigInt(`0x${h.slice(0, 16)}`));
  return n < 6 || n > 58;
};

module.exports = { dhash, distance, colorDelta, isFlat, matches: (a, b) => distance(a, b) <= config.dupThreshold && colorDelta(a, b) <= 18 };
