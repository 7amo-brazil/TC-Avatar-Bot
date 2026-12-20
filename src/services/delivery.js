'use strict';
const path = require('node:path');
const { AttachmentBuilder } = require('discord.js');
const db = require('../db/database');
const log = require('../utils/logger');
const { t } = require('../utils/i18n');
const { buildDownloadMessages } = require('../ui/download');
const assets = require('./assets');
const { V2, EPHEMERAL, NO_MENTIONS, notice } = require('../ui/common');

async function sendOriginal(interaction, item, index) {
  const original = item.files.originals?.[index];
  if (!original) return interaction.reply({ ...notice(t('err.gone')), flags: V2 | EPHEMERAL });

  await interaction.deferReply({ flags: EPHEMERAL });
  const name = path.basename(original.file);
  const buffer = await assets.read(item, original.file);
  await interaction.editReply({
    files: [new AttachmentBuilder(buffer, { name })],
    allowedMentions: NO_MENTIONS,
  });
  db.incDownloads(item.id);
}

async function sendDownload(interaction, item) {
  const messages = await buildDownloadMessages(item);
  if (!messages.length) return interaction.editReply(notice(t('err.gone')));
  await interaction.editReply(messages[0]);
  for (const m of messages.slice(1)) await interaction.followUp({ ...m, flags: V2 | EPHEMERAL, allowedMentions: NO_MENTIONS });
  db.incDownloads(item.id);
}

async function sendDm(interaction, item) {
  const messages = await buildDownloadMessages(item);
  if (!messages.length) return interaction.editReply(notice(t('err.gone')));
  try {
    for (const m of messages) await interaction.user.send(m);
  } catch (e) {
    if (e.code === 50007) return interaction.editReply(notice(t('dm.closed'), 'dm'));
    throw e;
  }
  db.incDownloads(item.id);
  log.debug(`DM #${item.id} → ${interaction.user.id}`);
  return interaction.editReply(notice(t('dm.sent'), 'dm'));
}

module.exports = { sendDownload, sendDm, sendOriginal };
