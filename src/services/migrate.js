'use strict';

const fs = require('node:fs');
const path = require('node:path');
const db = require('../db/database');
const config = require('../config');
const log = require('../utils/logger');
const images = require('../render/images');
const { optimize } = require('../render/optimize');
const storage = require('./storage');
const assets = require('./assets');
const host = require('./host');
const fp = require('../render/fingerprint');

let running = false;
const isRunning = () => running;

const pending = () => db.allItems().filter((i) => !i.files?.remote && fs.existsSync(storage.itemDir(i.id)));

const roleOf = (role) => (role.startsWith('banner') ? 'banner' : role.startsWith('wallpaper') ? 'wallpaper' : 'avatar');

async function migrateItem(item) {
  const files = JSON.parse(JSON.stringify(item.files || {}));
  const list = [];
  const rename = new Map();
  let before = 0;
  let after = 0;

  for (const o of files.originals || []) {
    const raw = fs.readFileSync(storage.itemPath(item.id, o.file));
    before += raw.length;
    let out = { buffer: raw, ext: path.extname(o.file).slice(1) };
    try {
      const info = await images.inspect(raw);
      const opt = await optimize(raw, info, roleOf(o.role));
      out = { buffer: opt.buffer, ext: opt.ext };
    } catch (e) {
      log.debug(`ترحيل #${item.id}: إبقاء ${o.file} كما هو (${e.message})`);
    }
    after += out.buffer.length;
    const base = o.file.replace(/\.[^.]+$/, '');
    const next = `${base}.${out.ext}`;
    if (next !== o.file) rename.set(o.file, next);
    o.file = next;
    list.push({ rel: next, buffer: out.buffer });
  }
  for (const rel of files.cards || []) list.push({ rel, buffer: fs.readFileSync(storage.itemPath(item.id, rel)) });
  for (const p of files.parts || []) {
    if (p.avatar && rename.has(p.avatar)) p.avatar = rename.get(p.avatar);
    if (p.banner && rename.has(p.banner)) p.banner = rename.get(p.banner);
  }
  if (files.matching) {
    for (const key of ['boyAvatar', 'girlAvatar', 'banner']) {
      if (files.matching[key] && rename.has(files.matching[key])) files.matching[key] = rename.get(files.matching[key]);
    }
  }
  files.opt = { before, after };

  if (!files.dh && files.originals?.[0]) {
    const first = list.find((f) => f.rel === files.originals[0].file);
    if (first) files.dh = await fp.dhash(first.buffer).catch(() => undefined);
  }
  files.remote = await assets.uploadAll(list);
  db.setItemFiles(item.id, files);
  storage.removeItemDir(item.id);
  assets.dropCache(item.id);
  require('./cards').clearItem(item.id);
  return { ok: true, before, after };
}

async function migrateAll({ onProgress, limit = Infinity, pauseMs = 600, deadline = Infinity } = {}) {
  if (!host.enabled()) return { ok: 0, failed: 0, total: 0, reason: 'no_host' };
  if (running) return { ok: 0, failed: 0, total: 0, reason: 'busy' };
  running = true;
  const todo = pending();
  const total = Math.min(todo.length, limit);
  let ok = 0;
  let failed = 0;
  let before = 0;
  let after = 0;
  try {
    for (let i = 0; i < total; i++) {
      if (Date.now() > deadline) break;
      try {
        const r = await migrateItem(todo[i]);
        ok++;
        before += r.before;
        after += r.after;
      } catch (e) {
        failed++;
        log.warn(`فشل ترحيل #${todo[i].id}: ${e.message}`);
      }
      onProgress?.({ done: i + 1, total, ok, failed });
      if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
    }
  } finally {
    running = false;
  }
  return { ok, failed, total, before, after, remaining: pending().length };
}

function autoStart() {
  if (!host.enabled()) return;
  const n = pending().length;
  if (!n) return;
  log.info(`وُجد ${n} عنصر محفوظ محلياً — بدء نقلها لاستضافة الصور بالخلفية…`);
  migrateAll({ pauseMs: 800 })
    .then((r) => log.ok(`انتهى الترحيل: نجح ${r.ok}، فشل ${r.failed}، متبقي ${r.remaining ?? 0}`))
    .catch((e) => log.warn(`توقف الترحيل: ${e.message}`));
}

module.exports = { migrateAll, migrateItem, pending, autoStart, isRunning };
