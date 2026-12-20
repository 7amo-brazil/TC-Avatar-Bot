'use strict';
const config = require('../config');

async function registerCommands(client) {
  const commands = require('../commands');
  const body = commands.list.map((command) => command.data.toJSON());
  if (config.guildId) {
    const guild = await client.guilds.fetch(config.guildId);
    await guild.commands.set(body);
    await client.application.commands.set([]);
    return { count: body.length, guildName: guild.name };
  } else {
    await client.application.commands.set(body);
    return { count: body.length, guildName: null };
  }
}

module.exports = { registerCommands };
