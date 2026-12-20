'use strict';
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');

const itemDir = (id) => path.join(config.ITEMS_DIR, String(id));
const itemPath = (id, rel) => path.join(itemDir(id), rel);

function ensureItemDir(id) {
  fs.mkdirSync(itemDir(id), { recursive: true });
}
function writeItemFile(id, rel, buffer) {
  fs.writeFileSync(itemPath(id, rel), buffer);
}
function removeItemDir(id) {
  fs.rmSync(itemDir(id), { recursive: true, force: true });
}

const PANEL_DIR = path.join(config.DATA_DIR, 'panel');
const DEFAULT_BANNER = path.join(config.ASSETS_DIR, 'banners', 'default_panel.png');

function panelBannerPath(rel) {
  return rel ? path.join(PANEL_DIR, rel) : DEFAULT_BANNER;
}
function savePanelBanner(buffer, ext) {
  fs.mkdirSync(PANEL_DIR, { recursive: true });
  const rel = `banner-${Date.now()}.${ext}`;
  fs.writeFileSync(path.join(PANEL_DIR, rel), buffer);

  for (const f of fs.readdirSync(PANEL_DIR)) if (f !== rel && f.startsWith('banner-')) fs.rmSync(path.join(PANEL_DIR, f), { force: true });
  return rel;
}
function clearPanelBanner() {
  if (!fs.existsSync(PANEL_DIR)) return;
  for (const f of fs.readdirSync(PANEL_DIR)) if (f.startsWith('banner-')) fs.rmSync(path.join(PANEL_DIR, f), { force: true });
}

module.exports = { itemDir, itemPath, ensureItemDir, writeItemFile, removeItemDir, panelBannerPath, savePanelBanner, clearPanelBanner, DEFAULT_BANNER };
