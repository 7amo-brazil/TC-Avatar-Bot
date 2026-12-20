'use strict';
const db = require('../db/database');
const log = require('../utils/logger');
const { ChannelType } = require('discord.js');
const { sendPublished } = require('../ui/published');

let republishGeneration = 0;

async function fetchChannel(client, id) {
  try {
    return await client.channels.fetch(id);
  } catch {
    return null;
  }
}

async function publishItem(client, item, cfg = db.getSetting('publish', null)) {
  if (cfg?.mode === 'panel') return { ok: false, reason: 'panel_mode' };
  if (cfg?.mode !== 'channels' && cfg?.mode !== 'forum') return { ok: false, reason: 'not_configured' };
  const roomId = cfg?.rooms?.[item.category];
  if (!roomId) return { ok: false, reason: 'not_configured' };

  const channel = await fetchChannel(client, roomId);
  if (!channel || !channel.isTextBased()) return { ok: false, reason: 'channel_missing' };
  if ((cfg.mode === 'forum') !== (channel.type === ChannelType.GuildForum)) {
    return { ok: false, reason: 'wrong_channel_type' };
  }

  if (channel.isThread?.() && channel.archived) {
    try {
      await channel.setArchived(false);
    } catch {

    }
  }

  try {
    const msg = await sendPublished(channel, item);
    const postChannel = msg.isThread?.() ? msg : channel;
    db.addPost(item.id, postChannel.id, msg.id);
    return { ok: true, channel: postChannel, message: msg };
  } catch (e) {
    log.warn(`فشل النشر في ${roomId}: ${e.message}`);
    return { ok: false, reason: e.code === 50013 || e.code === 50001 ? 'no_permission' : 'send_failed' };
  }
}

async function removePosts(client, itemId) {
  for (const p of db.getPosts(itemId)) {
    const channel = await fetchChannel(client, p.channelId);
    if (!channel?.isTextBased()) continue;
    try {
      if (channel.isThread?.()) {
        await channel.delete();
        continue;
      }
      const msg = await channel.messages.fetch(p.messageId);
      await msg.delete();
    } catch (e) {
      if (e.code !== 10003 && e.code !== 10008) log.warn(`تعذر حذف منشور العنصر #${itemId}: ${e.message}`);
    }
  }
}

function cancelRepublish() {
  republishGeneration++;
}

async function republishExisting(client) {
  const generation = ++republishGeneration;
  const cfg = db.getSetting('publish', null);
  const all = db.allItems();
  let published = 0;
  const failures = {};

  for (let i = 0; i < all.length; i++) {
    if (generation !== republishGeneration) return { total: all.length, published, failures, cancelled: true };
    const result = await publishItem(client, all[i], cfg);
    if (result.ok) published++;
    else failures[result.reason] = (failures[result.reason] || 0) + 1;
    if (i + 1 < all.length) await new Promise((resolve) => setTimeout(resolve, 300));
  }

  if (Object.keys(failures).length) log.warn(`اكتملت إعادة النشر مع تعذر نشر بعض العناصر: ${JSON.stringify(failures)}`);
  return { total: all.length, published, failures, cancelled: false };
}

module.exports = { publishItem, removePosts, cancelRepublish, republishExisting };
