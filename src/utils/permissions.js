'use strict';
const config = require('../config');

function isOwner(interaction) {
  if (config.ownerUserIds.has(interaction.user.id)) return true;
  const roles = interaction.member?.roles;
  if (!roles) return false;
  if (Array.isArray(roles)) return roles.includes(config.ownerRoleId);
  return !!roles.cache?.has(config.ownerRoleId);
}

module.exports = { isOwner };
