'use strict';
const { ModalBuilder, LabelBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { t } = require('../utils/i18n');

function buildJumpModal(scope, itemId) {
  const input = new TextInputBuilder()
    .setCustomId('q')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder(t('jump.placeholder').slice(0, 100))
    .setRequired(true)
    .setMinLength(1)
    .setMaxLength(40);
  return new ModalBuilder()
    .setCustomId(`bm:j:${scope.key}:${itemId}`)
    .setTitle(t('jump.title').slice(0, 45))
    .addLabelComponents(new LabelBuilder().setLabel(t('jump.label').slice(0, 45)).setTextInputComponent(input));
}

module.exports = { buildJumpModal };
