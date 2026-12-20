'use strict';
const db = require('../db/database');
const cats = require('../data/categories');
const config = require('../config');
const { t } = require('../utils/i18n');
const { onCooldown } = require('../utils/cooldown');
const { buildMenu, kindOfScope } = require('../ui/menus');
const { buildBrowse } = require('../ui/browse');
const direct = require('../ui/direct');
const { HostError } = require('../services/host');
const log = require('../utils/logger');
const { buildJumpModal } = require('../ui/jumpModal');
const { sendDownload, sendDm } = require('../services/delivery');
const { viewerOf } = require('../utils/viewer');
const { V2, EPHEMERAL, notice } = require('../ui/common');

async function deferEphemeral(interaction) {
  interaction._deferredReply = true;
  await interaction.deferReply({ flags: EPHEMERAL });
}

async function show(interaction, item, scope) {
  if (!item) {
    const kind = kindOfScope(scope.key);
    return interaction.editReply(buildMenu(kind, interaction.user.id, { notice: t(scope.fav ? 'menu.empty.fav' : 'menu.empty') }));
  }
  const viewer = viewerOf(interaction);
  try {
    return await interaction.editReply(await buildBrowse(item, scope, viewer));
  } catch (e) {

    if (e?.code === 50035 && direct.enabled()) {
      log.warn(`الروابط المباشرة مرفوضة (${e.message}) — العودة لرفع الملفات 10 دقائق`);
      direct.pause();
      return interaction.editReply(await buildBrowse(item, scope, viewer, { links: false }));
    }

    if (e instanceof HostError && e.code === 'DEAD') {
      log.warn(`عنصر #${item.id} روابطه ميتة: ${e.message}`);
      return interaction.editReply(buildMenu(kindOfScope(scope.key), interaction.user.id, { notice: t('err.broken', { id: item.id }) }));
    }
    throw e;
  }
}

async function handleBrowse(interaction) {
  const [, action, scopeKey, idStr] = interaction.customId.split(':');
  const scope = cats.resolveScope(scopeKey, interaction.user.id);
  const itemId = Number(idStr);
  if (!scope || !Number.isFinite(itemId)) {
    return interaction.reply({ ...notice(t('err.gone')), flags: V2 | EPHEMERAL });
  }
  const userId = interaction.user.id;

  switch (action) {
    case 'j':
      return interaction.showModal(buildJumpModal(scope, itemId));

    case 'x':
      return interaction.update(buildMenu(kindOfScope(scope.key), userId));

    case 'n':
    case 'p':
    case 'r':
    case 'f': {
      await interaction.deferUpdate();
      const current = db.getItem(itemId);
      if (action === 'n') return show(interaction, current ? db.next(scope, itemId) : db.first(scope), scope);
      if (action === 'p') return show(interaction, current ? db.prev(scope, itemId) : db.last(scope), scope);
      if (action === 'r') return show(interaction, db.random(scope, current ? itemId : null), scope);

      if (!current) return show(interaction, db.first(scope), scope);
      const nowFav = db.toggleFavorite(userId, itemId);
      if (scope.fav && !nowFav) return show(interaction, db.next(scope, itemId), scope);
      return show(interaction, current, scope);
    }

    case 'd':
    case 'm': {
      if (onCooldown(userId, 'heavy', config.heavyCooldownMs)) {
        return interaction.reply({ ...notice(t('err.cooldown')), flags: V2 | EPHEMERAL });
      }
      await deferEphemeral(interaction);
      const item = db.getItem(itemId);
      if (!item) return interaction.editReply(notice(t('err.gone')));
      return action === 'd' ? sendDownload(interaction, item) : sendDm(interaction, item);
    }

    default:
      return undefined;
  }
}

module.exports = { handleBrowse, deferEphemeral };
