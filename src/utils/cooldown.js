'use strict';
const last = new Map();

function onCooldown(userId, key, ms) {
  const k = `${userId}:${key}`;
  const now = Date.now();
  if (now - (last.get(k) || 0) < ms) return true;
  last.set(k, now);
  if (last.size > 5000) for (const [kk, v] of last) if (now - v > 60_000) last.delete(kk);
  return false;
}

module.exports = { onCooldown };
