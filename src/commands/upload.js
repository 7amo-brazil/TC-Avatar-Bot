'use strict';
const { SlashCommandBuilder, InteractionContextType } = require('discord.js');
const cats = require('../data/categories');
const { t, catLabel, L } = require('../utils/i18n');
const { fetchAttachment } = require('../utils/attachments');
const items = require('../services/items');
const { sanitizeName } = require('../render/fonts');
const publisher = require('../services/publisher');
const panelService = require('../services/panelService');
const emojis = require('../ui/emojis');
const { V2, EPHEMERAL, NO_MENTIONS, container, text, notice, safe } = require('../ui/common');

const categoryChoices = (list) => list.map((c) => ({ name: catLabel(c).slice(0, 100), value: c.key }));
function buildData() {
  return new SlashCommandBuilder()
  .setName('upload')
  .setDescription(L('Upload a new profile or wallpaper (owner only)', 'رفع بروفايل أو خلفية جديدة (للأونر فقط)'))
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((s) =>
    s
      .setName('wallpaper')
      .setDescription(L('Upload one wallpaper', 'رفع خلفية واحدة'))
      .addStringOption((o) => o.setName('category').setDescription(L('Wallpaper category', 'قسم الخلفية')).setRequired(true).addChoices(...categoryChoices(cats.WALLPAPER)))
      .addAttachmentOption((o) => o.setName('image').setDescription(L('Wallpaper image', 'صورة الخلفية')).setRequired(true))
      .addStringOption((o) => o.setName('name').setDescription(L('Required title for the post', 'اسم المنشور (إلزامي)')).setRequired(true).setMaxLength(32)),
  )
  .addSubcommand((s) =>
    s
      .setName('profile')
      .setDescription(L('Upload one profile', 'رفع بروفايل واحد'))
      .addStringOption((o) => o.setName('category').setDescription(L('Profile category', 'قسم البروفايل')).setRequired(true).addChoices(...categoryChoices(cats.PROFILE.filter((c) => c.key !== 'matching'))))
      .addAttachmentOption((o) => o.setName('avatar').setDescription(L('Avatar image', 'صورة الأفاتار')).setRequired(true))
      .addStringOption((o) => o.setName('name').setDescription(L('Required profile name and post title', 'اسم البروفايل والمنشور (إلزامي)')).setRequired(true).setMaxLength(32))
      .addAttachmentOption((o) => o.setName('banner').setDescription(L('Optional banner; generated automatically if omitted', 'بنر اختياري؛ يُنشأ تلقائياً عند عدم إرفاقه'))),
  )
  .addSubcommand((s) =>
    s
      .setName('matching')
      .setDescription(L('Create one matching card from two avatars and one shared banner', 'إنشاء بطاقة ماتشينج واحدة من صورتَي الولد والبنت وبنر مشترك'))
      .addAttachmentOption((o) => o.setName('boy_avatar').setDescription(L("Boy's avatar", 'أفاتار الولد')).setRequired(true))
      .addAttachmentOption((o) => o.setName('girl_avatar').setDescription(L("Girl's avatar", 'أفاتار البنت')).setRequired(true))
      .addAttachmentOption((o) => o.setName('banner').setDescription(L('One shared banner for the matching card', 'بنر واحد مشترك لبطاقة الماتشينج')).setRequired(true))
      .addStringOption((o) => o.setName('name').setDescription(L('Required post title', 'اسم المنشور (إلزامي)')).setRequired(true).setMaxLength(32)),
  );
}

const translateReason = (vars) => (vars && vars.reasonIsKey ? { ...vars, reason: t(vars.reason) } : vars);

async function execute(interaction) {
  await interaction.deferReply({ flags: EPHEMERAL });
  const opt = interaction.options;
  const subcommand = opt.getSubcommand();
  const category = subcommand === 'matching' ? 'matching' : opt.getString('category', true);
  const cat = cats.getCategory(category);
  if (!cat) return interaction.editReply(notice(t('upload.err.badcat')));
  const name = sanitizeName(opt.getString('name', true), { maxGraphemes: 32 });
  if (!name) return interaction.editReply(notice(t('upload.err.name')));

  const warnings = [];
  let result;
  try {
    const username = interaction.user.username;
    const base = { category, name, username, creditId: interaction.user.id, uploaderId: interaction.user.id };

    if (subcommand === 'wallpaper') {
      const image = await fetchAttachment(opt.getAttachment('image'));
      if (!image) throw new items.UploadError('upload.err.noimage');
      result = await items.createWallpaper({ ...base, image });
    } else if (subcommand === 'profile') {
      const [avatar, banner] = await Promise.all([
        fetchAttachment(opt.getAttachment('avatar')),
        fetchAttachment(opt.getAttachment('banner')),
      ]);
      if (!avatar) throw new items.UploadError('upload.err.noimage');
      result = await items.createProfile({ ...base, avatar, banner });
    } else {
      const [avatar, avatar2, banner] = await Promise.all([
        fetchAttachment(opt.getAttachment('boy_avatar')),
        fetchAttachment(opt.getAttachment('girl_avatar')),
        fetchAttachment(opt.getAttachment('banner')),
      ]);
      if (!avatar || !avatar2 || !banner) throw new items.UploadError('upload.err.noimage');
      result = await items.createProfile({ ...base, avatar, avatar2, banner });
    }
  } catch (e) {
    if (e instanceof items.UploadError) return interaction.editReply(notice(t(e.key, translateReason(e.vars))));
    throw e;
  }

  const { item } = result;
  warnings.push(...result.warnings);

  const lines = [t('upload.done', { id: item.id, cat: catLabel(cat) })];
  const pub = await publisher.publishItem(interaction.client, item);
  if (pub.ok) lines.push(t('upload.published', { channel: `<#${pub.channel.id}>` }));
  else if (pub.reason === 'panel_mode') lines.push(t('upload.panel_added'));
  else if (pub.reason === 'not_configured') lines.push(t('upload.notpublished'));
  else if (pub.reason === 'wrong_channel_type') lines.push(t('upload.publish_wrong_type'));
  else lines.push(t('upload.publishfail', { reason: pub.reason }));
  panelService.scheduleRefresh(interaction.client);

  for (const w of warnings) lines.push(`-# ⚠️ ${t(w.key, w.vars)}`);

  const c = container()
    .addTextDisplayComponents(text(`${emojis.str('spark')} ${lines.join('\n')}`))
    .addTextDisplayComponents(text(`-# ${safe(item.name)} · @${safe(item.username)}`));
  return interaction.editReply({ components: [c], flags: V2, allowedMentions: NO_MENTIONS });
}

const command = { ownerOnly: true, execute };
Object.defineProperty(command, 'data', { enumerable: true, get: buildData });
module.exports = command;
