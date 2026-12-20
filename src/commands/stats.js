'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { SlashCommandBuilder, InteractionContextType } = require('discord.js');
const db = require('../db/database');
const config = require('../config');
const cats = require('../data/categories');
const { t, catLabel, L } = require('../utils/i18n');
const emojis = require('../ui/emojis');
const host = require('../services/host');
const { V2, EPHEMERAL, NO_MENTIONS, container, text, separator } = require('../ui/common');

const data = new SlashCommandBuilder()
  .setName('stats')
  .setDescription(L('Bot statistics (owner only)', 'إحصائيات البوت (للأونر فقط)'))
  .setContexts(InteractionContextType.Guild);

function dirSize(dir) {
  let total = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return total;
}

const rss = () => `${Math.round(process.memoryUsage().rss / 1048576)}MB`;
const fmtBytes = (b) => (b > 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);
const fmtUptime = (s) => `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h ${Math.floor((s % 3600) / 60)}m`;

async function execute(interaction) {
  await interaction.deferReply({ flags: EPHEMERAL });
  const counts = db.categoryCounts();
  const totals = db.totals();
  const lines = cats.ALL.map((c) => `${emojis.str(c.icon)} ${catLabel(c)}: **${counts[c.key] || 0}**`);
  const body = [
    `### ${emojis.str('spark')} ${t('stats.title')}`,
    lines.join('\n'),
  ].join('\n');
  const foot = [
    `${emojis.str('profile')} **${totals.items}**  ·  ${emojis.str('heart_on')} **${totals.favorites}** (${totals.users})  ·  ${emojis.str('download')} **${totals.downloads}**`,
    `-# 💾 ${fmtBytes(dirSize(config.DATA_DIR))}  ·  ☁️ ${host.enabled() ? host.providerNames().join('+') : 'local'}  ·  🧠 ${rss()}  ·  ⏱️ ${fmtUptime(process.uptime())}  ·  🏓 ${Math.round(interaction.client.ws.ping)}ms`,
  ].join('\n');
  const c = container().addTextDisplayComponents(text(body)).addSeparatorComponents(separator()).addTextDisplayComponents(text(foot));
  return interaction.editReply({ components: [c], flags: V2, allowedMentions: NO_MENTIONS });
}

module.exports = { data, ownerOnly: true, execute };
