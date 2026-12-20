'use strict';
const { StringSelectMenuBuilder } = require('discord.js');
const db = require('../db/database');
const cats = require('../data/categories');
const { t, catLabel } = require('../utils/i18n');
const emojis = require('./emojis');
const { V2, NO_MENTIONS, container, text, separator, row } = require('./common');

const KINDS = {
  profile: { icon: 'profile', title: 'menu.profile.title', desc: 'menu.profile.desc', ph: 'menu.profile.placeholder' },
  wall: { icon: 'wall', title: 'menu.wall.title', desc: 'menu.wall.desc', ph: 'menu.wall.placeholder' },
  fav: { icon: 'heart_on', title: 'menu.fav.title', desc: 'menu.fav.desc', ph: 'menu.fav.placeholder' },
};

function kindOfScope(scopeKey) {
  if (scopeKey.startsWith('fav-')) return 'fav';
  const c = cats.getCategory(scopeKey);
  return c && c.kind === 'wallpaper' ? 'wall' : 'profile';
}

function buildMenu(kind, userId, { notice } = {}) {
  const meta = KINDS[kind];
  let options;
  if (kind === 'fav') {
    const favs = db.favCountsByCategory(String(userId));
    options = cats.FAV_SCOPES.map((s) => {
      const n = s.cats.reduce((a, k) => a + (favs[k] || 0), 0);
      return { label: catLabel(s), value: s.key, description: t('menu.count', { n }), emoji: emojis.e(s.icon) };
    });
  } else {
    const counts = db.categoryCounts();
    const list = kind === 'profile' ? cats.PROFILE : cats.WALLPAPER;
    options = list.map((c) => ({
      label: catLabel(c),
      value: c.key,
      description: t('menu.count', { n: counts[c.key] || 0 }),
      emoji: emojis.e(c.icon),
    }));
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(`menu:${kind}`)
    .setPlaceholder(t(meta.ph))
    .addOptions(options);

  const c = container().addTextDisplayComponents(
    text(`### ${emojis.str(meta.icon)} ${t(meta.title)}\n-# ${t(meta.desc)}${notice ? `\n\n${notice}` : ''}`),
  );
  c.addSeparatorComponents(separator()).addActionRowComponents(row(select));

  return { components: [c], files: [], attachments: [], flags: V2, allowedMentions: NO_MENTIONS };
}

module.exports = { buildMenu, kindOfScope };
