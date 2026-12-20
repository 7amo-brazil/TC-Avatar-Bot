'use strict';
const db = require('../db/database');
const cats = require('../data/categories');
const images = require('../render/images');
const { optimize, fmtBytes } = require('../render/optimize');
const fp = require('../render/fingerprint');
const { renderProfileCard } = require('../render/profileCard');
const { renderMatchingCard } = require('../render/matchingCard');
const { renderWallpaperPreview } = require('../render/wallpaperPreview');
const { sanitizeName } = require('../render/fonts');
const config = require('../config');
const assets = require('./assets');
const { getParts } = require('./parts');
const log = require('../utils/logger');

class UploadError extends Error {
  constructor(key, vars = {}) {
    super(key);
    this.key = key;
    this.vars = vars;
  }
}

async function prepare(input, label, role) {
  let info;
  try {
    info = await images.inspect(input.buffer, { strict: true });
  } catch (e) {
    throw new UploadError('upload.err.file', { name: label, reason: e.code ? `img.err.${e.code}` : 'img.err.INVALID', reasonIsKey: true });
  }
  let opt;
  try {
    opt = await optimize(input.buffer, info, role);
  } catch {
    throw new UploadError('upload.err.file', { name: label, reason: 'img.err.TOO_BIG', reasonIsKey: true });
  }
  return { ...opt, info };
}

function savingsWarning(before, after) {
  if (before - after < 50 * 1024 || after > before * 0.85) return null;
  return { key: 'upload.optimized', vars: { before: fmtBytes(before), after: fmtBytes(after), pct: Math.round((1 - after / before) * 100) } };
}

function metadataWarning(files) {
  return files.some((file) => file && !file.metadataAdded) ? { key: 'upload.metadata_unavailable' } : null;
}

function findDuplicate(kind, hash) {
  if (!hash || fp.isFlat(hash)) return null;
  for (const it of db.allItems()) {
    if (it.kind === kind && it.files?.dh && fp.matches(hash, it.files.dh)) return it;
  }
  return null;
}

async function createProfile({ category, avatar, banner, avatar2, banner2, name, username, creditId, uploaderId, force = false }) {
  const cat = cats.getCategory(category);
  if (!cat || cat.kind !== 'profile') throw new UploadError('upload.err.badcat');
  if (!avatar) throw new UploadError('upload.err.noimage');
  if (cat.key === 'matching') {
    return createMatchingProfile({ avatar, avatar2, banner, banner2, name, username, creditId, uploaderId, force });
  }

  const warnings = [];
  const pairs = [{ avatar, banner, n: 1 }];
  if (avatar2 || banner2) warnings.push({ key: 'upload.ignored' });

  const cleanName = sanitizeName(name, { maxGraphemes: 32 });
  const cleanUser = sanitizeName(username, { maxGraphemes: 32 });
  const shownName = cleanName || cleanUser || 'User';
  const shownUser = cleanUser || cleanName || 'user';

  let autoBanner = false;
  let before = 0;
  let after = 0;
  const prepared = [];
  for (const p of pairs) {
    const av = await prepare(p.avatar, p.avatar.name, 'avatar');
    const bn = p.banner ? await prepare(p.banner, p.banner.name, 'banner') : null;
    const metadata = metadataWarning([av, bn]);
    if (metadata) warnings.push(metadata);
    for (const f of [av, bn]) if (f) (before += f.before), (after += f.after);
    if (!bn) autoBanner = true;

    const card = await renderProfileCard({ avatar: av.buffer, banner: bn ? bn.buffer : null, name: shownName, username: shownUser });
    prepared.push({ n: p.n, av, bn, card });
  }

  const dh = await fp.dhash(prepared[0].av.buffer);
  const dup = force || !config.dupCheck ? null : findDuplicate('profile', dh);
  if (dup) throw new UploadError('upload.err.duplicate', { id: dup.id });
  if (autoBanner) warnings.push({ key: 'upload.nobanner' });
  const saved = savingsWarning(before, after);
  if (saved) warnings.push(saved);

  const id = db.insertItem({ kind: 'profile', category, name: shownName, username: shownUser, creditId, uploaderId });
  let remote = null;
  try {
    const files = { v: config.renderVersion, cards: [], originals: [], parts: [], opt: { before, after }, dh };
    const list = [];
    for (const p of prepared) {
      const cardRel = `card-${p.n}.${p.card.ext}`;
      list.push({ rel: cardRel, buffer: p.card.buffer });
      files.cards.push(cardRel);

      const avRel = `avatar-${p.n}.${p.av.ext}`;
      list.push({ rel: avRel, buffer: p.av.buffer });
      files.originals.push({ role: `avatar-${p.n}`, file: avRel });
      let bnRel = null;
      if (p.bn) {
        bnRel = `banner-${p.n}.${p.bn.ext}`;
        list.push({ rel: bnRel, buffer: p.bn.buffer });
        files.originals.push({ role: `banner-${p.n}`, file: bnRel });
      }
      files.parts.push({ avatar: avRel, banner: bnRel });
    }

    if (prepared.length === 1) files.originals.forEach((o) => (o.role = o.role.replace(/-1$/, '')));
    const stored = await assets.save(id, list);
    remote = stored.remote;
    if (remote) files.remote = remote;
    if (stored.fellBack) warnings.push({ key: 'upload.localfallback' });
    db.setItemFiles(id, files);
  } catch (e) {
    db.deleteItem(id);
    await assets.remove({ id, files: { remote } });
    throw e;
  }
  return { item: db.getItem(id), warnings };
}

async function createMatchingProfile({ avatar, avatar2, banner, banner2, name, username, creditId, uploaderId, force = false }) {
  const sharedBanner = banner || banner2;
  if (!avatar || !avatar2 || !sharedBanner) throw new UploadError('upload.err.noimage');

  const [boy, girl, bn] = await Promise.all([
    prepare(avatar, avatar.name, 'avatar'),
    prepare(avatar2, avatar2.name, 'avatar'),
    prepare(sharedBanner, sharedBanner.name, 'banner'),
  ]);
  const metadata = metadataWarning([boy, girl, bn]);
  const cleanName = sanitizeName(name, { maxGraphemes: 32 });
  const cleanUser = sanitizeName(username, { maxGraphemes: 32 });
  const shownName = cleanName || cleanUser || 'User';
  const shownUser = cleanUser || cleanName || 'user';
  const card = await renderMatchingCard({ boyAvatar: boy.buffer, girlAvatar: girl.buffer, banner: bn.buffer });
  const dh = await fp.dhash(boy.buffer);
  const duplicate = force || !config.dupCheck ? null : findDuplicate('profile', dh);
  if (duplicate) throw new UploadError('upload.err.duplicate', { id: duplicate.id });

  const before = boy.before + girl.before + bn.before;
  const after = boy.after + girl.after + bn.after;
  const warnings = [];
  if (metadata) warnings.push(metadata);
  const saved = savingsWarning(before, after);
  if (saved) warnings.push(saved);

  const id = db.insertItem({ kind: 'profile', category: 'matching', name: shownName, username: shownUser, creditId, uploaderId });
  const cardRel = `matching-card.${card.ext}`;
  const boyRel = `avatar-1.${boy.ext}`;
  const girlRel = `avatar-2.${girl.ext}`;
  const bannerRel = `banner.${bn.ext}`;
  const files = {
    v: config.renderVersion,
    cards: [cardRel],
    originals: [
      { role: 'avatar-1', file: boyRel },
      { role: 'avatar-2', file: girlRel },
      { role: 'banner', file: bannerRel },
    ],
    parts: [
      { avatar: boyRel, banner: bannerRel },
      { avatar: girlRel, banner: bannerRel },
    ],
    matching: { boyAvatar: boyRel, girlAvatar: girlRel, banner: bannerRel },
    opt: { before, after },
    dh,
  };
  const list = [
    { rel: cardRel, buffer: card.buffer },
    { rel: boyRel, buffer: boy.buffer },
    { rel: girlRel, buffer: girl.buffer },
    { rel: bannerRel, buffer: bn.buffer },
  ];

  let remote = null;
  try {
    const stored = await assets.save(id, list);
    remote = stored.remote;
    if (remote) files.remote = remote;
    if (stored.fellBack) warnings.push({ key: 'upload.localfallback' });
    db.setItemFiles(id, files);
  } catch (e) {
    db.deleteItem(id);
    await assets.remove({ id, files: { remote } });
    throw e;
  }
  return { item: db.getItem(id), warnings };
}

async function createWallpaper({ category, image, name, username, creditId, uploaderId, force = false }) {
  const cat = cats.getCategory(category);
  if (!cat || cat.kind !== 'wallpaper') throw new UploadError('upload.err.badcat');
  if (!image) throw new UploadError('upload.err.noimage');

  const warnings = [];
  const p = await prepare(image, image.name, 'wallpaper');
  const metadata = metadataWarning([p]);
  if (metadata) warnings.push(metadata);
  const dh = await fp.dhash(p.buffer);
  const dup = force || !config.dupCheck ? null : findDuplicate('wallpaper', dh);
  if (dup) throw new UploadError('upload.err.duplicate', { id: dup.id });
  const saved = savingsWarning(p.before, p.after);
  if (saved) warnings.push(saved);
  const preview = await renderWallpaperPreview(p.buffer, cat.device);

  const shownName = sanitizeName(name, { maxGraphemes: 32 }) || sanitizeName(username, { maxGraphemes: 32 }) || 'User';
  const shownUser = sanitizeName(username, { maxGraphemes: 32 }) || shownName;

  const id = db.insertItem({
    kind: 'wallpaper',
    category,
    name: shownName,
    username: shownUser,
    creditId,
    uploaderId,
    width: p.width,
    height: p.height,
  });
  let remote = null;
  try {
    const previewRel = `preview.${preview.ext}`;
    const orig = `wallpaper.${p.ext}`;
    const files = { v: config.renderVersion, cards: [previewRel], originals: [{ role: 'wallpaper', file: orig }], opt: { before: p.before, after: p.after }, dh };
    const stored = await assets.save(id, [
      { rel: previewRel, buffer: preview.buffer },
      { rel: orig, buffer: p.buffer },
    ]);
    remote = stored.remote;
    if (remote) files.remote = remote;
    if (stored.fellBack) warnings.push({ key: 'upload.localfallback' });
    db.setItemFiles(id, files);
  } catch (e) {
    db.deleteItem(id);
    await assets.remove({ id, files: { remote } });
    throw e;
  }
  return { item: db.getItem(id), warnings };
}

async function removeItem(client, id) {
  const item = db.getItem(id);
  if (!item) return null;
  try {
    await require('./publisher').removePosts(client, id);
  } catch (e) {
    log.warn(`تعذر حذف منشورات العنصر #${id}: ${e.message}`);
  }
  db.deleteItem(id);
  await assets.remove(item);
  require('./cards').clearItem(id);
  return item;
}

async function rebuildItem(id) {
  const item = db.getItem(id);
  if (!item) return false;
  const files = { ...item.files, v: config.renderVersion };
  const oldCards = [...(item.files.cards || [])];
  const fresh = [];

  if (item.category === 'matching') {
    const parts = getParts(item);
    const boyAvatar = item.files.matching?.boyAvatar || parts[0]?.avatar;
    const girlAvatar = item.files.matching?.girlAvatar || parts[1]?.avatar;
    const banner = item.files.matching?.banner || parts[0]?.banner || parts[1]?.banner;
    if (!boyAvatar || !girlAvatar || !banner) return false;
    const [boy, girl, sharedBanner] = await Promise.all([
      assets.read(item, boyAvatar),
      assets.read(item, girlAvatar),
      assets.read(item, banner),
    ]);
    const card = await renderMatchingCard({ boyAvatar: boy, girlAvatar: girl, banner: sharedBanner });
    const rel = `matching-card.${card.ext}`;
    fresh.push({ rel, buffer: card.buffer });
    files.matching = { boyAvatar, girlAvatar, banner };
    files.parts = [{ avatar: boyAvatar, banner }, { avatar: girlAvatar, banner }];
  } else if (item.kind === 'profile') {
    const parts = getParts(item);
    if (!parts.length) return false;
    files.parts = parts;
    for (let i = 0; i < parts.length; i++) {
      const avatar = await assets.read(item, parts[i].avatar);
      const banner = parts[i].banner ? await assets.read(item, parts[i].banner) : null;
      const card = await renderProfileCard({ avatar, banner, name: item.name, username: item.username });
      fresh.push({ rel: `card-${i + 1}.${card.ext}`, buffer: card.buffer });
    }
  } else {
    const orig = item.files.originals?.[0];
    if (!orig) return false;
    const cat = cats.getCategory(item.category);
    const preview = await renderWallpaperPreview(await assets.read(item, orig.file), cat.device);
    fresh.push({ rel: `preview.${preview.ext}`, buffer: preview.buffer });
  }
  files.cards = fresh.map((f) => f.rel);
  const remote = await assets.replace(item, { drop: oldCards, add: fresh });
  if (remote) files.remote = remote;
  db.setItemFiles(id, files);
  require('./cards').clearItem(id);
  return true;
}

module.exports = { createProfile, createWallpaper, removeItem, rebuildItem, UploadError };
