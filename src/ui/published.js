'use strict';
const path = require('node:path');
const { AttachmentBuilder, ButtonStyle, ChannelType } = require('discord.js');
const cats = require('../data/categories');
const { t, catLabel } = require('../utils/i18n');
const assets = require('../services/assets');
const direct = require('./direct');
const log = require('../utils/logger');
const { V2, NO_MENTIONS, container, text, gallery, row, button, safe } = require('./common');

async function buildPublished(item, { links = true } = {}) {
  const cat = cats.getCategory(item.category);
  let cards = item.files.cards || [];
  let renderedMatching = null;
  if (item.category === 'matching' && cards.length > 1) {
    renderedMatching = await require('../services/cards').profileCardsFor(item, { name: item.name, username: item.username });
    cards = renderedMatching.map((card, index) => `matching-${item.id}-${index + 1}.${card.ext}`);
  }
  const names = renderedMatching
    ? cards
    : cards.map((rel, i) => `i${item.id}_${i + 1}${path.extname(rel) || '.webp'}`);

  const urls = renderedMatching ? null : links ? direct.urlsFor(item) : null;
  const files = urls
    ? []
    : renderedMatching
      ? renderedMatching.map((card, index) => new AttachmentBuilder(card.buffer, { name: names[index] }))
      : await Promise.all(cards.map(async (rel, i) => new AttachmentBuilder(await assets.read(item, rel), { name: names[i] })));

  const dims = item.kind === 'wallpaper' && item.width ? `  ·  ${item.width}×${item.height}` : '';
  const header = `### 〆﹕↬${cat ? catLabel(cat) : item.category}・#${item.id}\n-# ${t('browse.by', { name: safe(item.name || item.username) })}${dims}`;
  const downloads = (item.files.originals || []).map((original, index) => {
    const match = /^(avatar|banner|wallpaper)(?:-(\d+))?$/.exec(original.role);
    const type = match?.[1] || 'avatar';
    const side = match?.[2] === '1' ? 'boy' : match?.[2] === '2' ? 'girl' : null;
    const key = side ? `download.${side}_${type}` : `download.${type}`;
    return button({ id: `pub:dl:${item.id}:${index}`, label: t(key), style: ButtonStyle.Primary });
  });

  const c = container()
    .addTextDisplayComponents(text(header))
    .addMediaGalleryComponents(gallery(urls || names));
  if (downloads.length) c.addActionRowComponents(row(...downloads));

  return { components: [c], files, flags: V2, allowedMentions: NO_MENTIONS };
}

function postName(item) {
  const name = safe(item.name || item.username || `#${item.id}`);
  return `〆﹕↬${name}・#${item.id}`.slice(0, 100);
}

async function sendTo(channel, item, payload) {
  if (channel.type === ChannelType.GuildForum) {
    return channel.threads.create({ name: postName(item), autoArchiveDuration: 10080, message: payload });
  }
  return channel.send(payload);
}

async function sendPublished(channel, item) {
  try {
    return await sendTo(channel, item, await buildPublished(item));
  } catch (e) {
    if (e?.code === 50035 && direct.enabled()) {
      log.warn(`الروابط المباشرة مرفوضة في النشر (${e.message}) — العودة للمرفقات 10 دقائق`);
      direct.pause();
      return sendTo(channel, item, await buildPublished(item, { links: false }));
    }
    throw e;
  }
}

module.exports = { buildPublished, sendPublished, postName };
