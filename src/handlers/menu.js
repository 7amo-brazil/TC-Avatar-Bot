'use strict';
const db = require('../db/database');
const cats = require('../data/categories');
const { t } = require('../utils/i18n');
const { buildMenu } = require('../ui/menus');
const { buildBrowse } = require('../ui/browse');
const { viewerOf } = require('../utils/viewer');

async function handleMenu(interaction) {
  const kind = interaction.customId.split(':')[1];
  const scope = cats.resolveScope(interaction.values[0], interaction.user.id);
  const valid = scope && ((kind === 'fav' && scope.fav) || (kind === 'profile' && !scope.fav && scope.kind === 'profile') || (kind === 'wall' && !scope.fav && scope.kind === 'wallpaper'));
  if (!valid) return interaction.update(buildMenu(kind === 'fav' || kind === 'wall' ? kind : 'profile', interaction.user.id));

  const item = db.first(scope);
  if (!item) {
    return interaction.update(buildMenu(kind, interaction.user.id, { notice: t(scope.fav ? 'menu.empty.fav' : 'menu.empty') }));
  }
  await interaction.deferUpdate();
  await interaction.editReply(await buildBrowse(item, scope, viewerOf(interaction)));
}

module.exports = { handleMenu };
