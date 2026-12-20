'use strict';
const { Client, GatewayIntentBits, Events } = require('discord.js');
const config = require('./config');
const log = require('./utils/logger');

const problems = config.validate();
if (problems.length) {
  for (const p of problems) log.error(p);
  log.error('عدّل ملف .env (انسخه من .env.example) ثم أعد التشغيل.');
  process.exit(1);
}

const db = require('./db/database');
const cats = require('./data/categories');
cats.applyNameOverrides(db.getSetting('categoryNames', {}));
const emojis = require('./ui/emojis');
const logo = require('./services/logo');
const migrate = require('./services/migrate');
const { registerCommands } = require('./services/commandRegistration');
const { initFonts } = require('./render/fonts');
const interactionCreate = require('./events/interactionCreate');

initFonts();

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  allowedMentions: { parse: [] },
  rest: { timeout: 30_000 },
});

client.once(Events.ClientReady, async (c) => {
  log.ok(`البوت شغّال: ${c.user.tag}  (${c.guilds.cache.size} سيرفر)`);
  cats.applyNameOverrides(db.getSetting('categoryNames', {}));
  try {
    const registration = await registerCommands(c);
    if (config.guildId) {
      log.ok(`تم تسجيل ${registration.count} أوامر في السيرفر ${registration.guildName}`);
    } else {
      log.ok(`تم تسجيل ${registration.count} أوامر عامة (قد تتأخر دقائق بالظهور). استخدم GUILD_ID للتسجيل الفوري.`);
    }
  } catch (e) {
    log.error(`فشل تسجيل الأوامر: ${e.message}`);
  }
  await emojis.syncEmojis(c);
  await logo.refreshGuildIcon(c);

  migrate.autoStart();
});

client.on(interactionCreate.name, (i) => interactionCreate.execute(i));

client.on(Events.GuildUpdate, (oldG, newG) => {
  if (oldG.icon !== newG.icon) logo.refreshGuildIcon(client);
});
client.on(Events.Error, (e) => log.error('Client error:', e));
client.on(Events.Warn, (m) => log.warn(m));

process.on('unhandledRejection', (e) => log.error('unhandledRejection:', e));
process.on('uncaughtException', (e) => log.error('uncaughtException:', e));
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    log.info('جاري الإيقاف…');
    try {
      await client.destroy();
    } finally {
      db.close();
      process.exit(0);
    }
  });
}

client.login(config.token).catch((e) => {
  log.error(`فشل تسجيل الدخول: ${e.message}`);
  process.exit(1);
});
