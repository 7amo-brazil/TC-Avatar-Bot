'use strict';
const config = require('../config');
const log = require('../utils/logger');
const assets = require('./assets');
const { getParts } = require('./parts');
const { renderProfileCard } = require('../render/profileCard');
const { renderMatchingCard } = require('../render/matchingCard');

const MAX_BYTES = config.cardCacheBytes;
const MAX_ENTRIES = 300;
const cache = new Map();
const inflight = new Map();
let bytes = 0;

function remember(key, value) {
  if (cache.has(key)) bytes -= cache.get(key).buffer.length;
  cache.delete(key);
  cache.set(key, value);
  bytes += value.buffer.length;
  while ((bytes > MAX_BYTES || cache.size > MAX_ENTRIES) && cache.size > 1) {
    const oldest = cache.keys().next().value;
    bytes -= cache.get(oldest).buffer.length;
    cache.delete(oldest);
  }
}

function clearItem(itemId) {
  for (const k of [...cache.keys()]) {
    if (k.startsWith(`${itemId}|`)) {
      bytes -= cache.get(k).buffer.length;
      cache.delete(k);
    }
  }
}
function clearAll() {
  cache.clear();
  bytes = 0;
}

async function profileCardsFor(item, viewer) {
  if (item.category === 'matching') {
    const key = `${item.id}|matching`;
    let hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit);
      return [hit];
    }

    try {
      let value;
      if (item.files.matching && item.files.cards?.length === 1) {
        const rel = item.files.cards[0];
        value = { buffer: await assets.read(item, rel), ext: rel.split('.').pop() };
      } else {
        const parts = getParts(item);
        const boyAvatar = item.files.matching?.boyAvatar || parts[0]?.avatar;
        const girlAvatar = item.files.matching?.girlAvatar || parts[1]?.avatar;
        const banner = item.files.matching?.banner || parts[0]?.banner || parts[1]?.banner;
        if (!boyAvatar || !girlAvatar || !banner) throw new Error('Matching item is missing one of its images');
        const [boy, girl, sharedBanner] = await Promise.all([
          assets.read(item, boyAvatar),
          assets.read(item, girlAvatar),
          assets.read(item, banner),
        ]);
        const rendered = await renderMatchingCard({ boyAvatar: boy, girlAvatar: girl, banner: sharedBanner });
        value = { buffer: rendered.buffer, ext: rendered.ext };
      }
      remember(key, value);
      return [value];
    } catch (e) {
      log.warn(`تعذر رسم بطاقة الماتشينج #${item.id}، سيتم استخدام البطاقة المحفوظة: ${e.message}`);
      const rel = item.files.cards?.[0];
      return rel ? [{ buffer: await assets.read(item, rel), ext: rel.split('.').pop() }] : [];
    }
  }

  const parts = getParts(item);
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const key = `${item.id}|${i}|${viewer.name}|${viewer.username}|${config.profileStatus}|${config.presence}`;
    let hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit);
      out.push(hit);
      continue;
    }
    let pending = inflight.get(key);
    if (!pending) {
      pending = (async () => {
        const [avatar, banner] = await Promise.all([
          assets.read(item, parts[i].avatar),
          parts[i].banner ? assets.read(item, parts[i].banner) : Promise.resolve(null),
        ]);
        const r = await renderProfileCard({ avatar, banner, name: viewer.name, username: viewer.username });
        const value = { buffer: r.buffer, ext: r.ext };
        remember(key, value);
        return value;
      })().finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }
    try {
      out.push(await pending);
    } catch (e) {
      log.warn(`تعذر رسم بطاقة #${item.id} للمتصفح، سيتم استخدام البطاقة المحفوظة: ${e.message}`);
      const rel = item.files.cards?.[i] || item.files.cards?.[0];
      out.push({ buffer: await assets.read(item, rel), ext: rel.split('.').pop() });
    }
  }
  return out;
}

module.exports = { profileCardsFor, clearItem, clearAll };
