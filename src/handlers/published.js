'use strict';
const db = require('../db/database');
const config = require('../config');
const { t } = require('../utils/i18n');
const { onCooldown } = require('../utils/cooldown');
const { sendDownload, sendDm, sendOriginal } = require('../services/delivery');
const { V2, EPHEMERAL, notice } = require('../ui/common');
const { deferEphemeral } = require('./browse');

async function handlePublished(interaction) {
  const [, action, idStr, indexStr] = interaction.customId.split(':');
  const item = db.getItem(Number(idStr));
  if (!item) return interaction.reply({ ...notice(t('err.gone')), flags: V2 | EPHEMERAL });
  const userId = interaction.user.id;

  if (action === 'dl') {
    const index = Number(indexStr);
    if (!Number.isInteger(index) || index < 0 || index >= item.files.originals.length) {
      return interaction.reply({ ...notice(t('err.gone')), flags: V2 | EPHEMERAL });
    }
    if (onCooldown(userId, 'heavy', config.heavyCooldownMs)) {
      return interaction.reply({ ...notice(t('err.cooldown')), flags: V2 | EPHEMERAL });
    }
    return sendOriginal(interaction, item, index);
  }

  if (action === 'f') {
    const added = db.toggleFavorite(userId, item.id);
    const n = db.favoriteCount(item.id);
    return interaction.reply({
      ...notice(t(added ? 'fav.added' : 'fav.removed', { n }), added ? 'heart_on' : 'heart_off'),
      flags: V2 | EPHEMERAL,
    });
  }

  if (action === 'd' || action === 'm') {
    if (onCooldown(userId, 'heavy', config.heavyCooldownMs)) {
      return interaction.reply({ ...notice(t('err.cooldown')), flags: V2 | EPHEMERAL });
    }
    await deferEphemeral(interaction);
    return action === 'd' ? sendDownload(interaction, item) : sendDm(interaction, item);
  }
  return undefined;
}

module.exports = { handlePublished };
