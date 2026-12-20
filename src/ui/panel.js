'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { AttachmentBuilder } = require('discord.js');
const config = require('../config');
const db = require('../db/database');
const { t } = require('../utils/i18n');
const storage = require('../services/storage');
const emojis = require('./emojis');
const { V2, NO_MENTIONS, container, text, separator, gallery, row, button } = require('./common');

function buildPanel() {
  const rel = db.getSetting('panel.banner', null);
  let bannerPath = storage.panelBannerPath(rel);
  if (!fs.existsSync(bannerPath)) bannerPath = storage.DEFAULT_BANNER;
  const ext = path.extname(bannerPath).slice(1) || 'png';
  const name = `panel-banner.${ext}`;
  const file = new AttachmentBuilder(fs.readFileSync(bannerPath), { name });

  const k = db.kindCounts();
  const stats = t('panel.stats', { profiles: k.profile, wallpapers: k.wallpaper });

  const c = container()
    .addMediaGalleryComponents(gallery([name]))
    .addTextDisplayComponents(
      text(`## ${emojis.str('spark')} ${t('panel.title')}\n${t('panel.desc')}\n-# ${stats}  ·  ${config.brand}`),
    )
    .addSeparatorComponents(separator())
    .addActionRowComponents(
      row(
        button({ id: 'nav:profile', emoji: 'profile', label: t('btn.profiles') }),
        button({ id: 'nav:wall', emoji: 'wall', label: t('btn.wallpapers') }),
        button({ id: 'nav:fav', emoji: 'heart_on', label: t('btn.favorites') }),
      ),
    );

  return { components: [c], files: [file], flags: V2, allowedMentions: NO_MENTIONS };
}

module.exports = { buildPanel };
