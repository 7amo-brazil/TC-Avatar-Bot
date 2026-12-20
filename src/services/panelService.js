'use strict';
const db = require('../db/database');
const log = require('../utils/logger');
const { buildPanel } = require('../ui/panel');

const KEY = 'panels';
const records = () => db.getSetting(KEY, []);

async function sendPanel(channel) {
  const msg = await channel.send(buildPanel());
  const list = records().filter((r) => r.messageId !== msg.id);
  list.push({ channelId: channel.id, messageId: msg.id });
  db.setSetting(KEY, list);
  return msg;
}

async function refreshPanels(client) {
  const list = records();
  const alive = [];
  let updated = 0;
  for (const r of list) {
    try {
      const channel = await client.channels.fetch(r.channelId);
      const msg = await channel.messages.fetch(r.messageId);
      await msg.edit({ ...buildPanel(), attachments: [] });
      alive.push(r);
      updated++;
    } catch (e) {

      if (e.code === 10003 || e.code === 10008 || e.code === 50001) log.warn(`تم تجاهل بانل محذوف (${r.messageId})`);
      else {
        alive.push(r);
        log.warn(`تعذر تحديث البانل ${r.messageId}: ${e.message}`);
      }
    }
  }
  if (alive.length !== list.length) db.setSetting(KEY, alive);
  return updated;
}

let timer = null;

function scheduleRefresh(client, delayMs = 2_000) {
  if (timer || !records().length) return;
  timer = setTimeout(async () => {
    timer = null;
    try {
      await refreshPanels(client);
    } catch (e) {
      log.warn(`فشل تحديث البانل المؤجل: ${e.message}`);
    }
  }, delayMs);
  timer.unref?.();
}

module.exports = { sendPanel, refreshPanels, scheduleRefresh };
