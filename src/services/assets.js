'use strict';

const fs = require('node:fs');
const config = require('../config');
const log = require('../utils/logger');
const storage = require('./storage');
const host = require('./host');

const cache = new Map();
let cacheBytes = 0;
const inflight = new Map();

function remember(key, buf) {
  if (buf.length > config.assetCacheBytes / 4) return;
  if (cache.has(key)) cacheBytes -= cache.get(key).length;
  cache.set(key, buf);
  cacheBytes += buf.length;
  while (cacheBytes > config.assetCacheBytes && cache.size > 1) {
    const oldest = cache.keys().next().value;
    cacheBytes -= cache.get(oldest).length;
    cache.delete(oldest);
  }
}

function dropCache(itemId) {
  for (const k of [...cache.keys()]) {
    if (k.startsWith(`${itemId}/`)) {
      cacheBytes -= cache.get(k).length;
      cache.delete(k);
    }
  }
}

const isRemote = (item) => !!item?.files?.remote;

function url(item, rel) {
  return item?.files?.remote?.[rel]?.[0]?.u || null;
}

async function read(item, rel) {
  const key = `${item.id}/${rel}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  let p = inflight.get(key);
  if (!p) {
    p = (async () => {
      const entries = item.files?.remote?.[rel];
      const buf = entries ? await host.download(entries) : await fs.promises.readFile(storage.itemPath(item.id, rel));
      remember(key, buf);
      return buf;
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

async function uploadAll(files) {
  const remote = {};
  const done = [];
  try {
    await Promise.all(
      files.map(async (f) => {
        const entries = await host.upload({ name: f.rel, buffer: f.buffer });
        remote[f.rel] = entries;
        done.push(...entries);
      }),
    );
  } catch (e) {
    await host.remove(done);
    throw e;
  }
  return remote;
}

async function save(id, files) {
  let fellBack = false;

  const warm = () => files.filter((f) => /^(card-|matching-card|preview|avatar|banner)/.test(f.rel)).forEach((f) => remember(`${id}/${f.rel}`, f.buffer));
  if (host.enabled()) {
    try {
      const remote = await uploadAll(files);
      warm();
      return { remote, fellBack: false };
    } catch (e) {
      fellBack = true;
      log.warn(`فشل رفع العنصر #${id} للاستضافة (${e.message}) — حُفظ محلياً وسيُنقل لاحقاً`);
    }
  }
  storage.ensureItemDir(id);
  for (const f of files) storage.writeItemFile(id, f.rel, f.buffer);
  warm();
  return { remote: null, fellBack };
}

async function replace(item, { drop = [], add = [] }) {
  dropCache(item.id);
  if (isRemote(item)) {
    const fresh = await uploadAll(add);
    const next = { ...item.files.remote };
    const stale = [];
    for (const rel of drop) {
      if (!(rel in fresh) && next[rel]) stale.push(...next[rel]);
      delete next[rel];
    }
    for (const rel of Object.keys(fresh)) if (item.files.remote[rel]) stale.push(...item.files.remote[rel]);
    Object.assign(next, fresh);
    host.remove(stale).catch(() => {});
    return next;
  }
  storage.ensureItemDir(item.id);
  for (const f of add) storage.writeItemFile(item.id, f.rel, f.buffer);
  const keep = new Set(add.map((f) => f.rel));
  for (const rel of drop) if (!keep.has(rel)) fs.rmSync(storage.itemPath(item.id, rel), { force: true });
  return null;
}

async function remove(item) {
  dropCache(item.id);
  const remote = item?.files?.remote;
  if (remote) await host.remove(Object.values(remote).flat()).catch(() => {});
  storage.removeItemDir(item.id);
}

const cacheInfo = () => ({ entries: cache.size, bytes: cacheBytes });

module.exports = { read, url, save, replace, remove, uploadAll, dropCache, isRemote, cacheInfo };
