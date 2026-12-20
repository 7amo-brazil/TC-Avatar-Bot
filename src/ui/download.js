'use strict';
const path = require('node:path');
const { AttachmentBuilder } = require('discord.js');
const { t } = require('../utils/i18n');
const assets = require('../services/assets');
const emojis = require('./emojis');
const { V2, NO_MENTIONS, container, text, separator, file, row, linkButton, safe } = require('./common');

const roleLabel = (role, category) => {
  if (category === 'matching' && role === 'avatar-1') return t('dl.names.boy_avatar');
  if (category === 'matching' && role === 'avatar-2') return t('dl.names.girl_avatar');
  const m = /^(avatar|banner|wallpaper)(?:-(\d+))?$/.exec(role);
  return m ? `${t(`dl.names.${m[1]}`)}${m[2] ? ` ${m[2]}` : ''}` : role;
};

const MESSAGE_BUDGET = 9.5 * 1024 * 1024;

async function buildDownloadMessages(item) {
  const originals = item.files.originals || [];
  const entries = await Promise.all(
    originals.map(async (o) => {
      const ext = path.extname(o.file).slice(1) || 'png';
      return { buffer: await assets.read(item, o.file), name: `${item.kind}-${item.id}-${o.role}.${ext}`, url: assets.url(item, o.file), role: o.role };
    }),
  );

  const chunks = [];
  let cur = [];
  let size = 0;
  for (const e of entries) {
    if (cur.length && size + e.buffer.length > MESSAGE_BUDGET) {
      chunks.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(e);
    size += e.buffer.length;
  }
  if (cur.length) chunks.push(cur);

  return chunks.map((chunk, i) => {
    const part = chunks.length > 1 ? `  ·  ${t('dl.part', { n: i + 1, total: chunks.length })}` : '';
    const c = container()
      .addTextDisplayComponents(text(`### ${emojis.str('download')} ${t('dl.title', { id: item.id })}${part}\n-# ${safe(item.name || item.username)}`))
      .addSeparatorComponents(separator());
    for (const e of chunk) c.addFileComponents(file(e.name));
    c.addTextDisplayComponents(text(`-# ${t('dl.hint')}`));

    const links = chunk.filter((e) => e.url).map((e) => linkButton({ url: e.url, emoji: 'download', label: t('dl.link', { name: roleLabel(e.role, item.category) }) }));
    if (links.length) c.addActionRowComponents(row(...links.slice(0, 5)));
    return {
      components: [c],
      files: chunk.map((e) => new AttachmentBuilder(e.buffer, { name: e.name })),
      flags: V2,
      allowedMentions: NO_MENTIONS,
    };
  });
}

module.exports = { buildDownloadMessages };
