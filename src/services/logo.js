'use strict';
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { loadImage } = require('@napi-rs/canvas');
const config = require('../config');
const db = require('../db/database');
const log = require('../utils/logger');

const BUNDLED = path.join(config.ASSETS_DIR, 'brand', 'logo.png');
const BRAND_DIR = path.join(config.DATA_DIR, 'brand');
const GUILD_ICON = path.join(BRAND_DIR, 'guild.png');

function currentLogoPath() {
  const manual = db.getSetting('brand.logo', null);
  if (manual) {
    const p = path.join(BRAND_DIR, manual);
    if (fs.existsSync(p)) return p;
  }
  if (fs.existsSync(GUILD_ICON)) return GUILD_ICON;
  return BUNDLED;
}

let cached = { file: null, mtime: 0, image: null };

async function getLogoImage() {
  const file = currentLogoPath();
  let mtime = 0;
  try {
    mtime = fs.statSync(file).mtimeMs;
  } catch {

  }
  if (cached.image && cached.file === file && cached.mtime === mtime) return cached.image;
  let image;
  try {
    image = await loadImage(fs.readFileSync(file));
  } catch (e) {
    log.warn(`تعذر قراءة الشعار ${path.basename(file)} (${e.message}) — سيتم استخدام الافتراضي`);
    image = await loadImage(fs.readFileSync(BUNDLED));
  }
  cached = { file, mtime, image };
  return image;
}

async function refreshGuildIcon(client) {
  if (!client.guilds?.cache) return false;
  try {
    const guild =
      (config.guildId && client.guilds.cache.get(config.guildId)) ||
      client.guilds.cache.find((g) => g.roles.cache.has(config.ownerRoleId)) ||
      client.guilds.cache.first();
    if (!guild) return false;
    const url = guild.iconURL({ extension: 'png', size: 256, forceStatic: true });
    fs.mkdirSync(BRAND_DIR, { recursive: true });
    if (!url) {
      fs.rmSync(GUILD_ICON, { force: true });
      return false;
    }
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await sharp(buf).resize(256, 256, { fit: 'cover' }).png().toFile(GUILD_ICON);
    log.ok(`تم تحديث شعار السيرفر من أيقونة ${guild.name}`);
    return true;
  } catch (e) {
    log.warn(`تعذر جلب أيقونة السيرفر: ${e.message}`);
    return false;
  }
}

async function setManualLogo(buffer) {
  fs.mkdirSync(BRAND_DIR, { recursive: true });
  const rel = `custom-${Date.now()}.png`;
  await sharp(buffer, { animated: false, failOn: 'none' })
    .rotate()
    .resize(256, 256, { fit: 'cover', position: sharp.strategy.attention })
    .png()
    .toFile(path.join(BRAND_DIR, rel));
  clearManualLogo();
  db.setSetting('brand.logo', rel);
  return rel;
}

function clearManualLogo() {
  const old = db.getSetting('brand.logo', null);
  if (old) fs.rmSync(path.join(BRAND_DIR, old), { force: true });
  db.deleteSetting('brand.logo');
}

module.exports = { getLogoImage, refreshGuildIcon, setManualLogo, clearManualLogo, currentLogoPath };
