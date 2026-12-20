'use strict';
const { buildMenu } = require('../ui/menus');
const { V2, EPHEMERAL } = require('../ui/common');

async function handleNav(interaction) {
  const kind = interaction.customId.split(':')[1];
  if (!['profile', 'wall', 'fav'].includes(kind)) return;
  const { files, attachments, ...payload } = buildMenu(kind, interaction.user.id);
  await interaction.reply({ ...payload, flags: V2 | EPHEMERAL });
}

module.exports = { handleNav };
