'use strict';
const db = require('../db/database');
const cats = require('../data/categories');
const { t } = require('../utils/i18n');
const { buildBrowse } = require('../ui/browse');
const { viewerOf } = require('../utils/viewer');
const { V2, EPHEMERAL, notice } = require('../ui/common');

async function handleModal(interaction) {
  const [, , scopeKey] = interaction.customId.split(':');
  const scope = cats.resolveScope(scopeKey, interaction.user.id);
  if (!scope) return interaction.reply({ ...notice(t('err.gone')), flags: V2 | EPHEMERAL });

  const q = interaction.fields.getTextInputValue('q').trim();
  let target = null;
  if (/^#\s*\d+$/.test(q)) {
    const n = Number(q.replace(/\D/g, ''));
    if (db.inScope(scope, n)) target = db.getItem(n);
  } else if (/^\d+$/.test(q)) {
    const total = db.count(scope);
    if (total > 0) target = db.atPage(scope, Math.min(Math.max(Number(q), 1), total));
  } else {
    target = db.search(scope, q);
  }

  if (!target) return interaction.reply({ ...notice(t('jump.notfound'), 'search'), flags: V2 | EPHEMERAL });

  if (interaction.isFromMessage()) {
    await interaction.deferUpdate();
    return interaction.editReply(await buildBrowse(target, scope, viewerOf(interaction)));
  }
  return interaction.reply({ ...(await buildBrowse(target, scope, viewerOf(interaction))), flags: V2 | EPHEMERAL });
}

module.exports = { handleModal };
