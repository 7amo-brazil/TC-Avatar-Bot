'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { SlashCommandBuilder, InteractionContextType, AttachmentBuilder } = require('discord.js');
const db = require('../db/database');
const { t, L } = require('../utils/i18n');
const { fetchAttachment } = require('../utils/attachments');
const images = require('../render/images');
const { optimize } = require('../render/optimize');
const storage = require('../services/storage');
const panelService = require('../services/panelService');
const { UploadError } = require('../services/items');
const emojis = require('../ui/emojis');
const { V2, EPHEMERAL, NO_MENTIONS, container, text, gallery, notice } = require('../ui/common');

const data = new SlashCommandBuilder()
  .setName('edit')
  .setDescription(L('Change the main panel banner (owner only)', 'تغيير بنر البانل الرئيسي (للأونر فقط)'))
  .setContexts(InteractionContextType.Guild)
  .addAttachmentOption((o) =>
    o.setName('banner').setDescription(L('New banner image', 'صورة البنر الجديدة')),
  )
  .addBooleanOption((o) =>
    o
      .setName('reset')
      .setDescription(L('Restore the default banner', 'إرجاع البنر الافتراضي')),
  );

async function normalizeBanner(input) {
  let info;
  try {
    info = await images.inspect(input.buffer);
  } catch (e) {
    throw new UploadError('upload.err.file', { name: input.name, reason: `img.err.${e.code || 'INVALID'}`, reasonIsKey: true });
  }
  try {
    const out = await optimize(input.buffer, info, 'banner');
    return { buffer: out.buffer, ext: out.ext };
  } catch {
    throw new UploadError('upload.err.file', { name: input.name, reason: 'img.err.TOO_BIG', reasonIsKey: true });
  }
}

async function execute(interaction) {
  await interaction.deferReply({ flags: EPHEMERAL });
  const reset = interaction.options.getBoolean('reset') ?? false;
  const att = interaction.options.getAttachment('banner');
  if (!reset && !att) return interaction.editReply(notice(t('edit.none')));

  try {
    if (reset) {
      db.deleteSetting('panel.banner');
      storage.clearPanelBanner();
    } else {
      const input = await fetchAttachment(att);
      const { buffer, ext } = await normalizeBanner(input);
      db.setSetting('panel.banner', storage.savePanelBanner(buffer, ext));
    }
  } catch (e) {
    if (e instanceof UploadError) {
      const vars = e.vars?.reasonIsKey ? { ...e.vars, reason: t(e.vars.reason) } : e.vars;
      return interaction.editReply(notice(t(e.key, vars)));
    }
    throw e;
  }

  const n = await panelService.refreshPanels(interaction.client);

  const rel = db.getSetting('panel.banner', null);
  const bannerPath = storage.panelBannerPath(rel);
  const name = `banner-preview${path.extname(bannerPath)}`;
  const c = container()
    .addTextDisplayComponents(text(`${emojis.str('spark')} ${t(reset ? 'edit.reset' : 'edit.done', { n })}`))
    .addMediaGalleryComponents(gallery([name]));
  return interaction.editReply({
    components: [c],
    files: [new AttachmentBuilder(fs.readFileSync(bannerPath), { name })],
    flags: V2,
    allowedMentions: NO_MENTIONS,
  });
}

module.exports = { data, ownerOnly: true, execute };
