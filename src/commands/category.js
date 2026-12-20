'use strict';
const { SlashCommandBuilder, InteractionContextType } = require('discord.js');
const cats = require('../data/categories');
const db = require('../db/database');
const { t, catLabel, L } = require('../utils/i18n');
const { sanitizeName } = require('../render/fonts');
const { registerCommands } = require('../services/commandRegistration');
const panelService = require('../services/panelService');
const log = require('../utils/logger');
const { EPHEMERAL, notice } = require('../ui/common');

const choices = () => cats.ALL.map((cat) => ({ name: catLabel(cat).slice(0, 100), value: cat.key }));
const cleanLabel = (value) => sanitizeName(value.trim(), { maxGraphemes: 32 }).replace(/[^\p{L}\p{M}\p{N}\s&.'’_-]/gu, '').replace(/\s+/g, ' ').trim();

function buildData() {
  return new SlashCommandBuilder()
    .setName('category')
    .setDescription(L('Manage existing section names (owner only)', 'إدارة أسماء الأقسام الحالية (للأونر فقط)'))
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((subcommand) =>
      subcommand
        .setName('rename')
        .setDescription(L('Rename a section and its publishing room', 'تغيير اسم القسم وروم النشر الخاص به'))
        .addStringOption((option) => option.setName('category').setDescription(L('Section to rename', 'القسم المراد تغيير اسمه')).setRequired(true).addChoices(...choices()))
        .addStringOption((option) => option.setName('name_ar').setDescription(L('New Arabic display name', 'الاسم الجديد بالعربية')).setRequired(true).setMaxLength(32))
        .addStringOption((option) => option.setName('name_en').setDescription(L('New English display name', 'الاسم الجديد بالإنجليزية')).setRequired(true).setMaxLength(32)),
    );
}

async function execute(interaction) {
  await interaction.deferReply({ flags: EPHEMERAL });
  if (interaction.options.getSubcommand() !== 'rename') return interaction.editReply(notice(t('category.err.invalid')));

  const key = interaction.options.getString('category', true);
  const cat = cats.getCategory(key);
  if (!cat) return interaction.editReply(notice(t('category.err.invalid')));

  const ar = cleanLabel(interaction.options.getString('name_ar', true));
  const en = cleanLabel(interaction.options.getString('name_en', true));
  if (!ar || !en) return interaction.editReply(notice(t('category.err.invalid')));

  const renamed = { ...cat, ar, en };
  renamed.room = cats.roomName(renamed);
  const cfg = db.getSetting('publish', null);
  const roomId = cfg?.rooms?.[key];
  if (roomId && ['channels', 'forum'].includes(cfg.mode)) {
    let channel;
    try {
      channel = await interaction.guild.channels.fetch(roomId);
      if (!channel || (channel.guild && channel.guild.id !== interaction.guild.id)) throw new Error('Configured category room is unavailable');
    } catch (e) {
      log.warn(`تعذر جلب روم القسم ${roomId}: ${e.message}`);
      return interaction.editReply(notice(t('category.err.room')));
    }

    const oldName = channel.name;
    const oldTopic = channel.topic;
    let nameChanged = false;
    let topicChanged = false;
    try {
      await channel.setName(renamed.room, 'Updating the bot category name');
      nameChanged = true;
      if (typeof channel.setTopic === 'function') {
        await channel.setTopic(catLabel(renamed), 'Updating the bot category label');
        topicChanged = true;
      }
    } catch (e) {
      log.error(`تعذر تغيير اسم روم القسم ${roomId}:`, e);
      if (nameChanged) {
        try {
          await channel.setName(oldName, 'Rolling back a failed category rename');
        } catch (rollbackError) {
          log.error(`تعذر التراجع عن اسم روم القسم ${roomId}:`, rollbackError);
        }
      }
      if (topicChanged) {
        try {
          await channel.setTopic(oldTopic, 'Rolling back a failed category rename');
        } catch (rollbackError) {
          log.error(`تعذر التراجع عن وصف روم القسم ${roomId}:`, rollbackError);
        }
      }
      return interaction.editReply(notice(t('category.err.room')));
    }
  }

  cats.renameCategory(key, { ar, en });
  const overrides = db.getSetting('categoryNames', {});
  overrides[key] = { ar, en };
  db.setSetting('categoryNames', overrides);
  panelService.scheduleRefresh(interaction.client);

  let syncWarning = '';
  try {
    await registerCommands(interaction.client);
  } catch (e) {
    log.warn(`تعذر تحديث خيارات أوامر السلاش بعد تغيير القسم: ${e.message}`);
    syncWarning = `\n-# ${t('category.warn.sync')}`;
  }

  return interaction.editReply(notice(`${t('category.done', { cat: catLabel(cat) })}${syncWarning}`));
}

const command = { ownerOnly: true, execute };
Object.defineProperty(command, 'data', { enumerable: true, get: buildData });
module.exports = command;
