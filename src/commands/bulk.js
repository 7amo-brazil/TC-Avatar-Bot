'use strict';
const { SlashCommandBuilder, InteractionContextType } = require('discord.js');
const cats = require('../data/categories');
const { t, catLabel, L } = require('../utils/i18n');
const { fetchAttachment } = require('../utils/attachments');
const items = require('../services/items');
const publisher = require('../services/publisher');
const panelService = require('../services/panelService');
const { fmtBytes } = require('../render/optimize');
const emojis = require('../ui/emojis');
const { V2, EPHEMERAL, NO_MENTIONS, container, text, safe, notice } = require('../ui/common');

const MAX = 10;
const categoryChoices = (list) => list.map((c) => ({ name: catLabel(c).slice(0, 100), value: c.key }));
function buildData() {
  const data = new SlashCommandBuilder()
    .setName('bulk')
    .setDescription(L(`Upload up to ${MAX} images at once (owner only)`, `رفع حتى ${MAX} صورة دفعة واحدة (للأونر فقط)`))
    .setContexts(InteractionContextType.Guild);

  for (const [subcommand, categories] of [
    ['wallpapers', cats.WALLPAPER],
    ['profiles', cats.PROFILE.filter((c) => c.key !== 'matching')],
  ]) {
    data.addSubcommand((s) => {
      s.setName(subcommand)
        .setDescription(L(`Upload up to ${MAX} ${subcommand} at once`, `رفع حتى ${MAX} ${subcommand === 'profiles' ? 'بروفايل' : 'خلفية'} دفعة واحدة`))
        .addStringOption((o) => o.setName('category').setDescription(L('Category', 'القسم')).setRequired(true).addChoices(...categoryChoices(categories)));
      for (let i = 1; i <= MAX; i++) {
        s.addAttachmentOption((o) => o.setName(`image${i}`).setDescription(L(`Image ${i}`, `الصورة ${i}`)).setRequired(i === 1));
      }
      return s;
    });
  }
  return data;
}

const reasonOf = (e) => (e instanceof items.UploadError ? t(e.key, e.vars?.reasonIsKey ? { ...e.vars, reason: t(e.vars.reason) } : e.vars) : e.message || String(e));

async function execute(interaction) {
  await interaction.deferReply({ flags: EPHEMERAL });
  const opt = interaction.options;
  const subcommand = opt.getSubcommand();
  const category = opt.getString('category', true);
  const cat = cats.getCategory(category);
  if (!cat || (subcommand === 'profiles' && cat.kind !== 'profile') || (subcommand === 'wallpapers' && cat.kind !== 'wallpaper')) {
    return interaction.editReply(notice(t('upload.err.badcat')));
  }

  const atts = [];
  for (let i = 1; i <= MAX; i++) {
    const attachment = opt.getAttachment(`image${i}`);
    if (attachment) atts.push(attachment);
  }
  if (!atts.length) return interaction.editReply(notice(t('upload.err.noimage')));

  const member = interaction.member;
  const name = member?.displayName || interaction.user.globalName || interaction.user.username;
  const base = { category, name, username: interaction.user.username, creditId: interaction.user.id, uploaderId: interaction.user.id };
  const done = [];
  const failed = [];
  let before = 0;
  let after = 0;
  let notPublished = 0;
  let lastEdit = 0;

  const prefetch = (index) => fetchAttachment(atts[index]).then((value) => ({ value }), (error) => ({ error }));
  let pendingInput = prefetch(0);
  for (let i = 0; i < atts.length; i++) {
    const currentInput = pendingInput;
    pendingInput = i + 1 < atts.length ? prefetch(i + 1) : null;
    try {
      const downloaded = await currentInput;
      if (downloaded.error) throw downloaded.error;
      const input = downloaded.value;
      const { item } = cat.kind === 'profile'
        ? await items.createProfile({ ...base, avatar: input, banner: null })
        : await items.createWallpaper({ ...base, image: input });
      done.push(item.id);
      before += item.files.opt?.before || 0;
      after += item.files.opt?.after || 0;
      const pub = await publisher.publishItem(interaction.client, item);
      if (!pub.ok && pub.reason !== 'panel_mode') notPublished++;
    } catch (e) {
      failed.push(`${safe(atts[i].name)}: ${reasonOf(e)}`);
    }
    if (Date.now() - lastEdit > 3000 && i < atts.length - 1) {
      lastEdit = Date.now();
      await interaction.editReply(notice(t('bulk.progress', { done: i + 1, total: atts.length }))).catch(() => {});
    }
  }
  panelService.scheduleRefresh(interaction.client);

  const lines = [`${emojis.str('spark')} ${t('bulk.done', { ok: done.length, total: atts.length, cat: catLabel(cat) })}`];
  if (done.length) lines.push(`-# ${done.map((id) => `#${id}`).join(' ')}`);
  if (before - after >= 50 * 1024) lines.push(`-# 💎 ${t('host.saved', { before: fmtBytes(before), after: fmtBytes(after), pct: Math.round((1 - after / before) * 100) })}`);
  if (notPublished) lines.push(`-# ⚠️ ${t('bulk.notpublished', { n: notPublished })}`);
  if (failed.length) lines.push(`${t('bulk.failed', { n: failed.length })}\n${failed.slice(0, 6).map((f) => `- ${f}`).join('\n')}`);
  return interaction.editReply({ components: [container().addTextDisplayComponents(text(lines.join('\n')))], flags: V2, allowedMentions: NO_MENTIONS });
}

const command = { ownerOnly: true, execute };
Object.defineProperty(command, 'data', { enumerable: true, get: buildData });
module.exports = command;
