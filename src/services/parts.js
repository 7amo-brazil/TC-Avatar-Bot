'use strict';

function getParts(item) {
  if (Array.isArray(item.files?.parts) && item.files.parts.length) return item.files.parts;
  const map = new Map();
  for (const o of item.files?.originals || []) {
    const m = /^(avatar|banner)(?:-(\d+))?$/.exec(o.role);
    if (!m) continue;
    const n = Number(m[2] || 1);
    const part = map.get(n) || { avatar: null, banner: null };
    part[m[1]] = o.file;
    map.set(n, part);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p).filter((p) => p.avatar);
}

module.exports = { getParts };
