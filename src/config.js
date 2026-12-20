'use strict';
const path = require('node:path');
const fs = require('node:fs');
require('dotenv').config({ quiet: true });

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.TC_DATA_DIR ? path.resolve(process.env.TC_DATA_DIR) : path.join(ROOT, 'data');
const ASSETS_DIR = path.join(ROOT, 'assets');

function parseColor(v, fallback) {
  if (!v) return fallback;
  const m = String(v).trim().match(/^#?([0-9a-f]{6})$/i);
  return m ? parseInt(m[1], 16) : fallback;
}

function parseList(v) {
  return String(v || '')
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d{15,25}$/.test(s));
}

const lang = String(process.env.DEFAULT_LANG || 'ar').toLowerCase().startsWith('en') ? 'en' : 'ar';
const maxMb = Math.min(Math.max(Number(process.env.MAX_FILE_MB) || 8, 1), 24);
const num = (v, d, lo, hi) => Math.min(Math.max(Number(v) || d, lo), hi);
const flag = (v, d) => (v === undefined || v === '' ? d : !/^(0|false|no|off)$/i.test(String(v).trim()));
const MB = 1024 * 1024;

const config = {
  ROOT,
  DATA_DIR,
  ASSETS_DIR,
  ITEMS_DIR: path.join(DATA_DIR, 'items'),
  DB_PATH: path.join(DATA_DIR, 'bot.db'),
  token: (process.env.DISCORD_TOKEN || '').trim(),
  guildId: (process.env.GUILD_ID || '').trim() || null,
  ownerRoleId: (process.env.OWNER_ROLE_ID || '').trim(),
  ownerUserIds: new Set(parseList(process.env.OWNER_USER_IDS)),
  lang,
  brand: (process.env.BRAND_NAME || 'ThailandCodes').trim().slice(0, 40),
  accent: parseColor(process.env.ACCENT_COLOR, 0x8b5cc8),

  renderVersion: 2,
  maxFileBytes: Math.floor(maxMb * 1024 * 1024),

  profileStatus: (process.env.PROFILE_STATUS ?? '.gg/ThailandCodes').trim().slice(0, 40),

  presence: ['online', 'idle', 'dnd', 'offline'].includes((process.env.PROFILE_PRESENCE || '').toLowerCase()) ? process.env.PROFILE_PRESENCE.toLowerCase() : 'dnd',

  watermark: (process.env.WATERMARK ?? '7amo').trim().slice(0, 16),
  copyrightOwner: 'TC Avatar Bot',

  maxInputBytes: 40 * 1024 * 1024,
  maxPixels: 120_000_000,

  heavyCooldownMs: 2500,

storageMode: (process.env.STORAGE_MODE || '').toLowerCase() === 'local' ? 'local' : 'auto',

  hostProviders: (() => {
    const key = (process.env.IMGBB_API_KEY || '').trim();
    const fallback = key ? 'imgbb,catbox' : 'catbox';
    const list = (process.env.HOST_PROVIDERS || fallback)
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((p) => ['imgbb', 'catbox'].includes(p) && (p !== 'imgbb' || key));
    return [...new Set(list)];
  })(),
  imgbbKey: (process.env.IMGBB_API_KEY || '').trim(),

  catboxUserhash: (process.env.CATBOX_USERHASH || '').trim(),

  hostMirror: flag(process.env.HOST_MIRROR, false),
  hostTimeoutMs: Math.floor(num(process.env.HOST_TIMEOUT_SEC, 45, 10, 180) * 1000),

  catboxApi: process.env.CATBOX_API_URL || 'https://catbox.moe/user/api.php',
  imgbbApi: process.env.IMGBB_API_URL || 'https://api.imgbb.com/1/upload',

  directLinks: flag(process.env.DIRECT_LINKS ?? process.env.CDN_LINKS, true),

  personalizedCards: flag(process.env.PERSONALIZED_CARDS, false),

  dupCheck: flag(process.env.DUP_CHECK, true),
  dupThreshold: Math.floor(num(process.env.DUP_THRESHOLD, 8, 0, 16)),

  assetCacheBytes: Math.floor(num(process.env.ASSET_CACHE_MB, 32, 4, 512) * MB),
  cardCacheBytes: Math.floor(num(process.env.CARD_CACHE_MB, 40, 4, 512) * MB),

  imageQuality: num(process.env.IMAGE_QUALITY, 90, 60, 98),
  wallpaperMaxPx: Math.floor(num(process.env.WALLPAPER_MAX_PX, 3840, 1280, 7680)),

  gifBudgetBytes: Math.floor(Math.min(num(process.env.GIF_MAX_MB, 4, 1, 24), maxMb * 0.92) * MB),
  validate() {
    const errors = [];
    if (!this.token) errors.push('DISCORD_TOKEN غير موجود في ملف .env');
    if (!/^\d{15,25}$/.test(this.ownerRoleId)) errors.push('OWNER_ROLE_ID غير صحيح أو غير موجود في ملف .env');
    return errors;
  },
};

for (const dir of [DATA_DIR, config.ITEMS_DIR]) fs.mkdirSync(dir, { recursive: true });

module.exports = config;
