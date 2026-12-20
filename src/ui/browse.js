'use strict';
const path = require('node:path');
const { AttachmentBuilder } = require('discord.js');
const db = require('../db/database');
const cats = require('../data/categories');
const config = require('../config');
const { t, catLabel } = require('../utils/i18n');
const assets = require('../services/assets');
const cardsService = require('../services/cards');
const emojis = require('./emojis');
const direct = require('./direct');
const { V2, NO_MENTIONS, container, text, separator, gallery, row, button, safe, ButtonStyle } = require('./common');

const id = (action, scope, itemId) => `b:${action}:${scope.key}:${itemId}`;

async function buildBrowse(item, scope, viewer, { links = true } = {}) {
  const viewerId = viewer.id;
  const total = db.count(scope);
  const page = Math.max(1, db.rank(scope, item.id));
  const favored = db.isFavorite(String(viewerId), item.id);
  const likes = db.favoriteCount(item.id);

let refs;
  let files = [];
  const urls = links ? direct.urlsFor(item) : null;
  if (item.kind === 'profile' && config.personalizedCards) {
    const cards = await cardsService.profileCardsFor(item, viewer);
    refs = cards.map((c, i) => `i${item.id}_${i + 1}.${c.ext}`);
    files = cards.map((c, i) => new AttachmentBuilder(c.buffer, { name: refs[i] }));
  } else if (urls) {
    refs = urls;
  } else {
    const rels = item.files.cards || [];
    refs = rels.map((rel, i) => `i${item.id}_${i + 1}${path.extname(rel) || '.webp'}`);
    files = await Promise.all(rels.map(async (rel, i) => new AttachmentBuilder(await assets.read(item, rel), { name: refs[i] })));
  }

  const cat = scope.fav ? null : scope.meta;
  const itemCat = cats.getCategory(item.category);
  const titleKey = scope.fav ? 'browse.title.fav' : item.kind === 'wallpaper' ? 'browse.title.wallpaper' : 'browse.title.profile';
  const subIcon = (cat || itemCat)?.icon || 'spark';
  const subLabel = scope.fav ? `${catLabel(scope.meta)}${itemCat ? ` › ${catLabel(itemCat)}` : ''}` : catLabel(cat);

  const header = `### ${emojis.str('spark')} ${t(titleKey)}\n-# ${emojis.str(subIcon)} ${subLabel}`;
  const footer = [
    `**${t('browse.page', { cur: page, total })}**  ·  #${item.id}`,
    `-# ${emojis.str('heart_on')} ${likes}  ·  ${emojis.str('download')} ${item.downloads}  ·  ${t('browse.by', { name: safe(item.name || item.username) })}${
      item.kind === 'wallpaper' && item.width ? `  ·  ${item.width}×${item.height}` : ''
    }`,
  ].join('\n');

  const c = container()
    .addTextDisplayComponents(text(header))
    .addMediaGalleryComponents(gallery(refs))
    .addTextDisplayComponents(text(footer));

  const single = total <= 1;
  const nav = row(
    button({ id: id('p', scope, item.id), emoji: 'prev', disabled: single }),
    button({ id: id('j', scope, item.id), emoji: 'search' }),
    button({ id: id('n', scope, item.id), emoji: 'next', disabled: single }),
    button({ id: id('r', scope, item.id), emoji: 'random', disabled: single }),
  );
  const actions = row(
    button({
      id: id('f', scope, item.id),
      emoji: favored ? 'heart_on' : 'heart_off',
      label: String(likes),
      style: favored ? ButtonStyle.Primary : ButtonStyle.Secondary,
    }),
    button({ id: id('d', scope, item.id), emoji: 'download', label: t('btn.download') }),
    button({ id: id('m', scope, item.id), emoji: 'dm', label: t('btn.dm') }),
  );
  const back = row(button({ id: id('x', scope, item.id), emoji: 'back', label: t('btn.back') }));

  return { components: [c, nav, actions, back], files, attachments: [], flags: V2, allowedMentions: NO_MENTIONS };
}

module.exports = { buildBrowse };
