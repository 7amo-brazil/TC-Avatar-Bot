'use strict';
const { SlashCommandBuilder, InteractionContextType } = require('discord.js');
const { t, L } = require('../utils/i18n');
const items = require('../services/items');
const panelService = require('../services/panelService');
const { EPHEMERAL, notice } = require('../ui/common');

const data = new SlashCommandBuilder()
  .setName('remove')
  .setDescription(L('Delete an uploaded item by its number (owner only)', 'حذف عنصر مرفوع برقمه (للأونر فقط)'))
  .setContexts(InteractionContextType.Guild)
  .addIntegerOption((o) =>
    o.setName('id').setDescription(L('Item number (#id)', 'رقم العنصر (#id)')).setRequired(true).setMinValue(1),
  );

async function execute(interaction) {
  await interaction.deferReply({ flags: EPHEMERAL });
  const id = interaction.options.getInteger('id', true);
  const removed = await items.removeItem(interaction.client, id);
  if (!removed) return interaction.editReply(notice(t('remove.notfound', { id })));
  panelService.scheduleRefresh(interaction.client);
  return interaction.editReply(notice(t('remove.done', { id })));
}

module.exports = { data, ownerOnly: true, execute };
