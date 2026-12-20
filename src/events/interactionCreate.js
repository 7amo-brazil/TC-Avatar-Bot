'use strict';
const { Events } = require('discord.js');
const log = require('../utils/logger');
const { t } = require('../utils/i18n');
const { isOwner } = require('../utils/permissions');
const commands = require('../commands');
const { handleNav } = require('../handlers/nav');
const { handleMenu } = require('../handlers/menu');
const { handleBrowse } = require('../handlers/browse');
const { handleModal } = require('../handlers/modal');
const { handlePublished } = require('../handlers/published');
const { isSetupComplete } = require('../services/setup');
const { HostError } = require('../services/host');
const { V2, EPHEMERAL, notice } = require('../ui/common');

function setupRequired(interaction) {
  return interaction.reply({ ...notice(t('err.setup_required')), flags: V2 | EPHEMERAL });
}

async function route(interaction) {
  if (interaction.isChatInputCommand()) {
    const cmd = commands.map.get(interaction.commandName);
    if (!cmd) return;
    if (!interaction.inGuild()) return interaction.reply({ ...notice(t('err.guild')), flags: V2 | EPHEMERAL });
    if (interaction.commandName !== 'setup' && !isSetupComplete()) return setupRequired(interaction);
    if (cmd.ownerOnly && !isOwner(interaction)) return interaction.reply({ ...notice(t('err.noperm')), flags: V2 | EPHEMERAL });
    return cmd.execute(interaction);
  }

  if (interaction.isButton()) {
    const id = interaction.customId;
    if ((id.startsWith('nav:') || id.startsWith('b:') || id.startsWith('pub:')) && !isSetupComplete()) return setupRequired(interaction);
    if (id.startsWith('nav:')) return handleNav(interaction);
    if (id.startsWith('b:')) return handleBrowse(interaction);
    if (id.startsWith('pub:')) return handlePublished(interaction);
    return undefined;
  }

  if (interaction.isStringSelectMenu()) {
    if (interaction.customId.startsWith('menu:') && !isSetupComplete()) return setupRequired(interaction);
    if (interaction.customId.startsWith('menu:')) return handleMenu(interaction);
    return undefined;
  }

  if (interaction.isModalSubmit()) {
    if (interaction.customId.startsWith('bm:') && !isSetupComplete()) return setupRequired(interaction);
    if (interaction.customId.startsWith('bm:')) return handleModal(interaction);
    return undefined;
  }
  return undefined;
}

async function handleError(interaction, err) {

  if ([10008, 10062, 40060].includes(err?.code)) return log.warn(`رسالة تفاعل محذوفة أو تفاعل منتهي/مكرر: ${err.message}`);

  const dead = err instanceof HostError && err.code === 'DEAD';
  if (dead) log.warn(`رابط صورة ميت في ${interaction.customId || interaction.commandName}: ${err.message}`);
  else log.error(`خطأ في التفاعل ${interaction.customId || interaction.commandName}:`, err);
  if (!interaction.isRepliable()) return undefined;
  const msg = notice(t(dead ? 'err.dead' : 'err.generic'));
  const payload = { ...msg, flags: V2 | EPHEMERAL };
  try {
    if (interaction._deferredReply || (interaction.isChatInputCommand() && interaction.deferred && !interaction.replied)) {
      return await interaction.editReply({ ...msg, files: [], attachments: [] });
    }
    if (interaction.deferred || interaction.replied) return await interaction.followUp(payload);
    return await interaction.reply(payload);
  } catch (e) {
    return log.warn(`تعذر إرسال رسالة الخطأ: ${e.message}`);
  }
}

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    try {
      await route(interaction);
    } catch (err) {
      await handleError(interaction, err);
    }
  },
};
