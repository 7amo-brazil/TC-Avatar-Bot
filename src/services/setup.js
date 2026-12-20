'use strict';
const { ChannelType, PermissionFlagsBits: P, OverwriteType } = require('discord.js');
const db = require('../db/database');
const cats = require('../data/categories');
const { t, catLabel } = require('../utils/i18n');
const log = require('../utils/logger');
const { sendPanel } = require('./panelService');
const publisher = require('./publisher');

class SetupError extends Error {
  constructor(key) {
    super(key);
    this.key = key;
  }
}

const CATEGORY_NAME = '〆﹕↬𝐓𝐂・𝐀𝐕𝐀𝐓𝐀𝐑𝐒';

function isSetupComplete() {
  const cfg = db.getSetting('publish', null);
  if (!cfg || cfg.setupComplete === false) return false;
  if (!['channels', 'forum', 'panel'].includes(cfg.mode)) return false;
  if (cfg.mode === 'panel') return Boolean(cfg.panelChannelId);
  if (cfg.setupComplete !== true && !cfg.panelChannelId) return false;
  return cats.ALL.every((cat) => Boolean(cfg.rooms?.[cat.key]));
}

async function removePreviousLayout(guild, previous, keepPanelChannelId) {
  const warnings = [];
  let removed = 0;
  const trackedIds = new Set([
    ...Object.values(previous?.rooms || {}),
    ...Object.values(previous?.forums || {}),
  ].filter(Boolean));
  const hasManagedCategory = Boolean(previous?.categoryId);
  if (hasManagedCategory && previous?.panelChannelId) trackedIds.add(previous.panelChannelId);
  if (previous?.mode === 'panel' && previous.panelChannelId) trackedIds.add(previous.panelChannelId);

  const removeChannel = async (id) => {
    try {
      const channel = await guild.channels.fetch(id);
      if (!channel || (channel.guild && channel.guild.id !== guild.id)) return;
      await channel.delete('Replacing the previous bot-managed layout');
      removed++;
    } catch (e) {
      if (e.code === 10003) return;
      warnings.push(id);
      log.warn(`تعذر حذف القناة القديمة ${id}: ${e.message}`);
    }
  };

  for (const id of trackedIds) await removeChannel(id);
  if (hasManagedCategory) await removeChannel(previous.categoryId);

  const panelRecords = db.getSetting('panels', []);
  const keptPanels = [];
  for (const record of panelRecords) {
    if (record.channelId === keepPanelChannelId) {
      keptPanels.push(record);
      continue;
    }
    if (trackedIds.has(record.channelId)) continue;

    try {
      const channel = await guild.channels.fetch(record.channelId);
      if (!channel) continue;
      if (channel.guild && channel.guild.id !== guild.id) {
        keptPanels.push(record);
        continue;
      }
      const message = await channel?.messages.fetch(record.messageId);
      if (message) {
        await message.delete();
        removed++;
      }
    } catch (e) {
      if (e.code !== 10003 && e.code !== 10008) {
        keptPanels.push(record);
        warnings.push(record.messageId);
        log.warn(`تعذر حذف بانل الإعداد السابق ${record.messageId}: ${e.message}`);
      }
    }
  }
  db.setSetting('panels', keptPanels);

  return { warnings, removed };
}

async function runSetup(interaction, { mode }) {
  const { guild } = interaction;
  if (!['channels', 'forum', 'panel'].includes(mode)) throw new SetupError('setup.err.mode');

  const me = await guild.members.fetchMe();
  if (!me.permissions.has(P.ManageChannels)) throw new SetupError('setup.err.perm');

  publisher.cancelRepublish();
  const previous = db.getSetting('publish', null);
  const createdIds = [];
  const overwrites = [
    {
      id: guild.roles.everyone.id,
      type: OverwriteType.Role,
      allow: [P.ViewChannel, P.ReadMessageHistory],
      deny: [P.SendMessages, P.SendMessagesInThreads, P.CreatePublicThreads, P.CreatePrivateThreads, P.AddReactions],
    },
    {
      id: me.id,
      type: OverwriteType.Member,
      allow: [P.ViewChannel, P.SendMessages, P.SendMessagesInThreads, P.EmbedLinks, P.AttachFiles, P.ReadMessageHistory, P.ManageThreads, P.CreatePublicThreads],
    },
  ];

  const create = async (options) => {
    try {
      const channel = await guild.channels.create(options);
      createdIds.push(channel.id);
      return channel;
    } catch (e) {
      if (e.code === 50013 || e.code === 50001) throw new SetupError('setup.err.perm');
      if (mode === 'forum') throw new SetupError('setup.err.forum');
      throw new SetupError('setup.err.create');
    }
  };

  let cfg;
  try {
    const rooms = {};
    let categoryId = null;
    let panelChannelId = null;

    if (mode === 'panel') {
      const panelChannel = await create({
        name: '〆﹕↬𝐏𝐚𝐧𝐞𝐥・التصفح',
        type: ChannelType.GuildText,
        permissionOverwrites: overwrites,
        topic: t('panel.title'),
      });
      panelChannelId = panelChannel.id;
      await sendPanel(panelChannel);
    } else {
      const category = await create({
        name: CATEGORY_NAME,
        type: ChannelType.GuildCategory,
        permissionOverwrites: overwrites,
      });
      categoryId = category.id;
      for (const cat of cats.ALL) {
        const channel = await create({
          name: cat.room,
          type: mode === 'forum' ? ChannelType.GuildForum : ChannelType.GuildText,
          parent: category.id,
          permissionOverwrites: overwrites,
          topic: catLabel(cat),
        });
        rooms[cat.key] = channel.id;
      }
    }

    cfg = {
      mode,
      categoryId,
      panelChannelId,
      rooms,
      forums: {},
      setupComplete: true,
    };
  } catch (e) {
    for (const id of createdIds.reverse()) {
      try {
        const channel = await guild.channels.fetch(id);
        if (channel) await channel.delete('Rolling back an incomplete bot setup');
      } catch (cleanupError) {
        if (cleanupError.code !== 10003) log.warn(`تعذر تنظيف قناة إعداد غير مكتمل ${id}: ${cleanupError.message}`);
      }
    }
    if (e instanceof SetupError) throw e;
    throw new SetupError('setup.err.create');
  }

  db.setSetting('publish', cfg);
  const cleanup = await removePreviousLayout(guild, previous, cfg.panelChannelId);
  db.clearPosts();
  return { cfg, cleanup };
}

module.exports = { runSetup, isSetupComplete, SetupError };
