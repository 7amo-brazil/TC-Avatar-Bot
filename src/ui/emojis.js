'use strict';
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const log = require('../utils/logger');

const DIR = path.join(config.ASSETS_DIR, 'emojis');

const FALLBACK = {
  tc_profile: '👤',
  tc_wall: '🖼️',
  tc_heart_on: '❤️',
  tc_heart_off: '🤍',
  tc_boys: '👦',
  tc_girls: '👧',
  tc_movies: '🎬',
  tc_celebs: '⭐',
  tc_matching: '💞',
  tc_anime_boys: '🥷',
  tc_anime_girls: '🌸',
  tc_pc: '🖥️',
  tc_mobile: '📱',
  tc_ps: '🎮',
  tc_next: '▶️',
  tc_prev: '◀️',
  tc_search: '🔍',
  tc_random: '🎲',
  tc_download: '⬇️',
  tc_dm: '📩',
  tc_back: '↩️',
  tc_spark: '✨',
};

const map = new Map();

async function syncEmojis(client) {
  if (!fs.existsSync(DIR)) {
    log.warn('مجلد الأيقونات غير موجود: شغّل npm run emojis:build');
    return;
  }
  let existing;
  try {
    existing = await client.application.emojis.fetch();
  } catch (e) {
    log.warn(`تعذر جلب إيموجيات التطبيق (${e.message}). سيتم استخدام الإيموجي العادي.`);
    return;
  }
  const byName = new Map(existing.map((e) => [e.name, e]));
  let created = 0;
  for (const file of fs.readdirSync(DIR)) {
    if (!file.endsWith('.png')) continue;
    const name = path.basename(file, '.png');
    let emoji = byName.get(name);
    if (!emoji) {
      try {
        emoji = await client.application.emojis.create({ attachment: path.join(DIR, file), name });
        created++;
      } catch (e) {
        log.warn(`تعذر رفع الإيموجي ${name}: ${e.message}`);
        continue;
      }
    }
    map.set(name, { id: emoji.id, name: emoji.name });
  }
  log.ok(`الإيموجيات المخصصة جاهزة (${map.size} — جديد: ${created})`);
}

function e(name) {
  const key = name.startsWith('tc_') ? name : `tc_${name}`;
  return map.get(key) || FALLBACK[key] || '▫️';
}

function str(name) {
  const key = name.startsWith('tc_') ? name : `tc_${name}`;
  const m = map.get(key);
  return m ? `<:${m.name}:${m.id}>` : FALLBACK[key] || '▫️';
}

module.exports = { syncEmojis, e, str, FALLBACK };
