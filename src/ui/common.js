'use strict';
const {
  ContainerBuilder,
  TextDisplayBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  FileBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  escapeMarkdown,
} = require('discord.js');
const config = require('../config');
const emojis = require('./emojis');

const V2 = MessageFlags.IsComponentsV2;
const EPHEMERAL = MessageFlags.Ephemeral;
const NO_MENTIONS = { parse: [] };

const container = () => new ContainerBuilder().setAccentColor(config.accent);
const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3900));
const separator = (large = false) =>
  new SeparatorBuilder().setDivider(true).setSpacing(large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);

const gallery = (refs) =>
  new MediaGalleryBuilder().addItems(...refs.map((n) => new MediaGalleryItemBuilder().setURL(/^https?:\/\//.test(n) ? n : `attachment://${n}`)));
const file = (name) => new FileBuilder().setURL(`attachment://${name}`);
const row = (...components) => new ActionRowBuilder().addComponents(...components);

function button({ id, emoji, label, style = ButtonStyle.Secondary, disabled = false }) {
  const b = new ButtonBuilder().setCustomId(id).setStyle(style).setDisabled(disabled);
  if (emoji) b.setEmoji(emojis.e(emoji));
  if (label) b.setLabel(label);
  return b;
}

function linkButton({ url, label, emoji }) {
  const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url);
  if (emoji) b.setEmoji(emojis.e(emoji));
  if (label) b.setLabel(String(label).slice(0, 80));
  return b;
}

const safe = (s) => escapeMarkdown(String(s ?? '').replace(/[\r\n]+/g, ' ')).slice(0, 80);

function notice(message, emoji = 'spark') {
  return {
    components: [container().addTextDisplayComponents(text(`${emojis.str(emoji)} ${message}`))],
    flags: V2,
    allowedMentions: NO_MENTIONS,
  };
}

module.exports = { V2, EPHEMERAL, NO_MENTIONS, container, text, separator, gallery, file, row, button, linkButton, safe, notice, ButtonStyle };
