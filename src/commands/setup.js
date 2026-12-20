'use strict';
const { SlashCommandBuilder, InteractionContextType } = require('discord.js');
const cats = require('../data/categories');
const db = require('../db/database');
const { t, catLabel, L } = require('../utils/i18n');
const { runSetup, SetupError } = require('../services/setup');
const publisher = require('../services/publisher');
const log = require('../utils/logger');
const { V2, EPHEMERAL, NO_MENTIONS, container, text, notice } = require('../ui/common');

async function replySetup(interaction, payload) {
  try {
    return await interaction.editReply(payload);
  } catch (e) {
    if (e.code !== 10008) throw e;
    return interaction.followUp({ ...payload, flags: (payload.flags || V2) | EPHEMERAL });
  }
}

const data = new SlashCommandBuilder()
  .setName('setup')
  .setDescription(L('Create the organized publishing rooms (owner only)', 'إنشاء رومات النشر المنسّقة (للأونر فقط)'))
  .setContexts(InteractionContextType.Guild)
  .addStringOption((o) =>
    o
      .setName('mode')
      .setDescription(L('Layout style', 'شكل التنظيم'))
      .setRequired(true)
      .addChoices(
        { name: L('Text channels — one channel per section', 'قنوات نصية — قناة مستقلة لكل قسم'), value: 'channels' },
        { name: L('Forums — one forum per section', 'منتديات — منتدى مستقل لكل قسم'), value: 'forum' },
        { name: L('Components V2 panel + section channels', 'بانل Components V2 مع قنوات الأقسام'), value: 'panel' },
      ),
  );

async function execute(interaction) {
  await interaction.deferReply({ flags: EPHEMERAL });
  let res;
  try {
    res = await runSetup(interaction, { mode: interaction.options.getString('mode', true) });
  } catch (e) {
    if (e instanceof SetupError) return replySetup(interaction, notice(t(e.key)));
    throw e;
  }
  const rooms = res.cfg.mode === 'panel' ? [] : cats.ALL.map((cat) => `〆﹕↬${catLabel(cat)}・<#${res.cfg.rooms[cat.key]}>`);
  const panel = res.cfg.panelChannelId ? [`${t('setup.panel')} <#${res.cfg.panelChannelId}>`] : [];
  const cleanup = res.cleanup.warnings.length
    ? `\n-# ${t('setup.cleanup_warning', { n: res.cleanup.warnings.length })}`
    : '';
  const republishCount = ['channels', 'forum'].includes(res.cfg.mode) ? db.allItems().length : 0;
  const republish = republishCount ? [`-# ${t('setup.republish_started', { n: republishCount })}`] : [];
  const body = [`### 〆﹕↬${t('setup.title')}`, ...panel, ...rooms, ...(res.cleanup.removed ? [`-# ${t('setup.cleanup_done', { n: res.cleanup.removed })}`] : []), ...republish].join('\n') + cleanup;
  const response = await replySetup(interaction, { components: [container().addTextDisplayComponents(text(body))], flags: V2, allowedMentions: NO_MENTIONS });
  if (republishCount) {
    setImmediate(() => {
      publisher.republishExisting(interaction.client).then(({ published, total, failures, cancelled }) => {
        if (cancelled) return;
        const failed = Object.values(failures).reduce((sum, n) => sum + n, 0);
        log.info(`اكتملت إعادة النشر بعد الإعداد: ${published}/${total}، إخفاقات: ${failed}`);
      }).catch((e) => log.error('تعذرت إعادة نشر المحتوى بعد الإعداد:', e));
    });
  }
  return response;
}

module.exports = { data, ownerOnly: true, execute };
