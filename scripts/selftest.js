'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-selftest-'));
process.env.TC_DATA_DIR = TMP;
process.env.STORAGE_MODE = 'local';
process.env.DUP_CHECK = 'false';
process.env.PERSONALIZED_CARDS = 'false';
process.env.DISCORD_TOKEN = 'test-token';
process.env.OWNER_ROLE_ID = '111111111111111111';
process.env.DEFAULT_LANG = process.env.TEST_LANG || 'ar';

const { MessagePayload, MessageFlags } = require('discord.js');
const samples = require('./lib/samples');

let pass = 0;
let fail = 0;
const failures = [];
function check(name, cond, extra = '') {
  if (cond) pass++;
  else {
    fail++;
    failures.push(`${name} ${extra}`);
    console.log(`  ✗ ${name} ${extra}`);
  }
}
const section = (s) => console.log(`\n▶ ${s}`);

const stubTarget = { client: { options: { allowedMentions: { parse: [] }, enforceNonce: false, jsonTransformer: (x) => x } } };
function countComponents(list) {
  let n = 0;
  const walk = (c) => {
    n++;
    for (const ch of c.components || []) walk(ch);
    if (c.accessory) walk(c.accessory);
  };
  list.forEach(walk);
  return n;
}
function collect(list, out = { ids: [], refs: [], text: 0, buttons: [], selects: [] }) {
  for (const c of list) {
    if (c.custom_id) out.ids.push(c.custom_id);
    if (c.type === 2) out.buttons.push(c);
    if (c.type === 3) out.selects.push(c);
    if (c.type === 10) out.text += (c.content || '').length;
    if (c.type === 12) for (const it of c.items) out.refs.push(it.media.url);
    if (c.type === 13) out.refs.push(c.file.url);
    if (c.components) collect(c.components, out);
  }
  return out;
}

function validate(label, options, { expectV2 = true } = {}) {
  let body;
  try {
    const mp = new MessagePayload(stubTarget, JSON.parse(JSON.stringify({ ...options, files: undefined })) && { ...options, files: options.files ? [...options.files] : undefined });
    body = mp.resolveBody().body;
  } catch (e) {
    check(`${label}: بناء الرسالة`, false, e.message);
    return null;
  }
  const flags = Number(body.flags || 0);
  if (expectV2) check(`${label}: علم V2`, (flags & MessageFlags.IsComponentsV2) !== 0);
  check(`${label}: بدون content/embeds`, !body.content && !(body.embeds && body.embeds.length));
  const comps = body.components || [];
  check(`${label}: عدد المكونات ≤ 40`, countComponents(comps) <= 40, `(${countComponents(comps)})`);
  const info = collect(comps);
  check(`${label}: نص ≤ 4000`, info.text <= 4000, `(${info.text})`);
  check(`${label}: custom_id فريدة`, new Set(info.ids).size === info.ids.length);
  check(`${label}: custom_id ≤ 100`, info.ids.every((i) => i.length <= 100));
  check(`${label}: ملصقات الأزرار ≤ 80`, info.buttons.every((b) => !b.label || b.label.length <= 80));
  const names = new Set((options.files || []).map((f) => f.name));
  for (const r of info.refs) {
    if (r.startsWith('attachment://')) check(`${label}: مرفق ${r.slice(13)} موجود`, names.has(r.slice(13)));
  }
  for (const s of info.selects) check(`${label}: خيارات القائمة ≤ 25`, s.options.length >= 1 && s.options.length <= 25);
  return { body, info };
}

class Fake {
  constructor(over = {}) {
    this.calls = [];
    this.user = { id: over.userId || '900000000000000001', username: 'tester', globalName: 'Tester', send: async (p) => (this.dms.push(p), { id: 'dm' }) };
    this.dms = [];
    this.customId = over.customId;
    this.values = over.values;
    this.commandName = over.commandName;
    this.member = { displayName: 'Tester', roles: { cache: new Map(over.owner ? [[process.env.OWNER_ROLE_ID, true]] : []) } };
    this.member.roles.cache.has = (k) => over.owner && k === process.env.OWNER_ROLE_ID;
    this.client = over.client;
    this.guild = over.guild;
    this.channel = over.channel;
    this.kind = over.kind;
    this.deferred = false;
    this.replied = false;
    this.fields = { getTextInputValue: () => over.modalText };
    this._opts = over.options || {};
    this.options = {
      getString: (k) => this._opts[k] ?? null,
      getBoolean: (k) => this._opts[k] ?? null,
      getInteger: (k) => this._opts[k] ?? null,
      getAttachment: (k) => this._opts[k] ?? null,
      getUser: (k) => this._opts[k] ?? null,
      getMember: () => null,
      getChannel: (k) => this._opts[k] ?? null,
      getSubcommand: () => this._opts.__sub,
    };
  }
  isChatInputCommand() { return this.kind === 'cmd'; }
  isButton() { return this.kind === 'btn'; }
  isStringSelectMenu() { return this.kind === 'sel'; }
  isModalSubmit() { return this.kind === 'modal'; }
  isFromMessage() { return true; }
  isRepliable() { return true; }
  inGuild() { return true; }
  rec(type, o) { this.calls.push({ type, o }); return Promise.resolve({}); }
  reply(o) { this.replied = true; return this.rec('reply', o); }
  update(o) { this.replied = true; return this.rec('update', o); }
  deferUpdate() { this.deferred = true; return this.rec('deferUpdate'); }
  deferReply(o) { this.deferred = true; return this.rec('deferReply', o); }
  editReply(o) { return this.rec('editReply', o); }
  followUp(o) { return this.rec('followUp', o); }
  showModal(m) { return this.rec('showModal', m); }
  last(type) { return [...this.calls].reverse().find((c) => !type || c.type === type); }
  payloads() { return this.calls.filter((c) => ['reply', 'update', 'editReply', 'followUp'].includes(c.type)).map((c) => c.o); }
}

async function startServer(map) {
  const srv = http.createServer((req, res) => {
    const b = map[req.url];
    if (!b) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'image/png' }).end(b);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

(async () => {
  const t0 = Date.now();
  const db = require('../src/db/database');
  const cats = require('../src/data/categories');
  const items = require('../src/services/items');
  const emojis = require('../src/ui/emojis');
  const { initFonts } = require('../src/render/fonts');
  initFonts();

section('رفع بروفايلات وخلفيات (معالجة + رسم + حفظ)');
  const av = (h) => samples.avatar(h);
  const bn = (h) => samples.banner(h);
  const mk = async (category, name, username, extra = {}) =>
    items.createProfile({ category, avatar: { buffer: await av(extra.h || 280), name: 'a.png' }, banner: extra.nobanner ? null : { buffer: await bn(extra.h || 260), name: 'b.png' }, name, username, creditId: '5', uploaderId: '9', ...extra.more });
  const boys = [];
  const names = [['7amo(🇧🇷🇧🇷 اَلْبِرَازِيلِيّ)', '7am.o'], ['𝓐𝓵𝓮𝔁 ★ ツ', 'alex'], ['محمد الفاخر 👑🇪🇬', 'mo.f'], ['Sara ✿', 'sara']];
  for (let i = 0; i < names.length; i++) boys.push((await mk('boys', names[i][0], names[i][1], { h: 200 + i * 30, nobanner: i === 1 })).item);
  const profileCardMeta = await require('sharp')(path.join(TMP, 'items', String(boys[0].id), boys[0].files.cards[0])).metadata();
  check('أبعاد بطاقة البروفايل تطابق نسبة صورة Discord المرجعية', profileCardMeta.width === 1200 && profileCardMeta.height === 813);
  check('صورة بطاقة البروفايل نفسها تحمل بيانات الملكية', !!profileCardMeta.exif && profileCardMeta.exif.toString('latin1').includes('TC Avatar Bot'));
  const assetStore = require('../src/services/assets');
  const profileParts = boys[0].files.parts[0];
  const avatarBytes = await assetStore.read(boys[0], profileParts.avatar);
  const [bannerBytes, alternativeBanner] = await Promise.all([assetStore.read(boys[0], profileParts.banner), bn(600)]);
  const taggedAvatar = await require('sharp')(avatarBytes).metadata();
  check('ملفات الصور الأصلية تحفظ بيانات حقوق TC Avatar Bot', !!taggedAvatar.exif && taggedAvatar.exif.toString('latin1').includes('TC Avatar Bot'));
  const { renderProfileCard } = require('../src/render/profileCard');
  const colorCards = await Promise.all([
    renderProfileCard({ avatar: avatarBytes, banner: bannerBytes, name: 'Color Test', username: 'test' }),
    renderProfileCard({ avatar: avatarBytes, banner: alternativeBanner, name: 'Color Test', username: 'test' }),
  ]);
  const bgPixels = await Promise.all(colorCards.map((card) => require('sharp')(card.buffer).extract({ left: 1100, top: 780, width: 1, height: 1 }).removeAlpha().raw().toBuffer()));
  check('لون خلفية بطاقة البروفايل مشتق من الأفاتار لا البنر', bgPixels[0].equals(bgPixels[1]));
  await mk('girls', 'Lina', 'lina');
  await mk('anime_boys', 'Zoro', 'zoro');
  const matching = await items.createProfile({
    category: 'matching', avatar: { buffer: await av(300), name: 'a.png' }, banner: { buffer: await bn(300), name: 'b.png' },
    avatar2: { buffer: await av(40), name: 'a2.png' }, name: 'Duo 💞', username: 'duo', creditId: '5', uploaderId: '9',
  });
  check('ماتشينج: بطاقة واحدة تجمع الولد والبنت', matching.item.files.cards.length === 1 && matching.item.files.cards[0].startsWith('matching-card.'));
  const matchingMetadata = await require('sharp')(path.join(TMP, 'items', String(matching.item.id), matching.item.files.cards[0])).metadata();
  check('بطاقة الماتشينج تحمل بيانات الملكية', !!matchingMetadata.exif && matchingMetadata.exif.toString('latin1').includes('TC Avatar Bot'));
  check('ماتشينج: يحفظ صورتَي الأفاتار وبنراً واحداً', matching.item.files.originals.length === 3 && matching.item.files.matching?.boyAvatar && matching.item.files.matching?.girlAvatar && matching.item.files.matching?.banner);
  const ignored = await items.createProfile({ category: 'anime_girls', avatar: { buffer: await av(10), name: 'a.png' }, avatar2: { buffer: await av(20), name: 'a2.png' }, name: 'x', username: 'x', uploaderId: '9' });
  check('بروفايل عادي يتجاهل الصورة الثانية', ignored.item.files.cards.length === 1 && ignored.warnings.some((w) => w.key === 'upload.ignored'));

  const wp = [];
  for (const [cat, w, h, fn] of [['pc', 2560, 1440, () => samples.scenic(2560, 1440, 20)], ['pc', 3840, 2160, () => samples.neon(3840, 2160)], ['mobile', 1290, 2796, () => samples.scenic(1290, 2796, 330)], ['mobile', 1290, 2796, () => samples.neon(1290, 2796)], ['ps', 2560, 1440, () => samples.neon(2560, 1440)]]) {
    const r = await items.createWallpaper({ category: cat, image: { buffer: await fn(), name: 'w.png' }, name: 'Owner', username: 'owner', creditId: '5', uploaderId: '9' });
    wp.push(r.item);
    check(`خلفية ${cat} ${w}×${h}: أبعاد محفوظة`, r.item.width === w && r.item.height === h);
  }
  const wallpaperMetadata = await require('sharp')(path.join(TMP, 'items', String(wp[0].id), wp[0].files.cards[0])).metadata();
  check('معاينة الخلفية المنشورة تحمل بيانات الملكية', !!wallpaperMetadata.exif && wallpaperMetadata.exif.toString('latin1').includes('TC Avatar Bot'));
  check('تصنيف غير صالح يرمي خطأ', await items.createProfile({ category: 'pc', avatar: { buffer: await av(), name: 'a' }, uploaderId: '1' }).then(() => false, (e) => e.key === 'upload.err.badcat'));
  check('ملف ليس صورة يرمي خطأ', await items.createProfile({ category: 'boys', avatar: { buffer: Buffer.from('not an image'), name: 'x.png' }, uploaderId: '1' }).then(() => false, (e) => e.key === 'upload.err.file'));
  const big = await require('sharp')({ create: { width: 2600, height: 2600, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).png().toBuffer();
  const rbig = await items.createWallpaper({ category: 'pc', image: { buffer: big, name: 'big.png' }, name: 'n', username: 'n', uploaderId: '1' });
  check(`ملف ضخم (${(big.length / 1048576).toFixed(0)}MB) يُضغط تحت الحد`, rbig.warnings.some((w) => w.key === 'upload.optimized'));
  const bigStored = fs.statSync(path.join(TMP, 'items', String(rbig.item.id), rbig.item.files.originals[0].file)).size;
  check('الأصل المضغوط ≤ حد الرفع', bigStored <= require('../src/config').maxFileBytes);
  await items.removeItem({ channels: { fetch: async () => null } }, rbig.item.id);
  check('حذف العنصر يمسح الملفات', !fs.existsSync(path.join(TMP, 'items', String(rbig.item.id))));

section('بنّائو واجهات Components V2');
  const { buildPanel } = require('../src/ui/panel');
  const { buildMenu } = require('../src/ui/menus');
  const { buildBrowse } = require('../src/ui/browse');
  const { buildPublished } = require('../src/ui/published');
  const { buildDownloadMessages } = require('../src/ui/download');
  const { buildJumpModal } = require('../src/ui/jumpModal');

  const panel = validate('البانل', buildPanel());
  check('البانل: 3 أزرار فقط', panel?.info.buttons.length === 3);
  const countsBeforeRepair = db.kindCounts();
  db.raw.prepare('UPDATE items SET kind = ? WHERE id = ?').run('wallpaper', boys[0].id);
  db.raw.prepare('UPDATE items SET kind = ? WHERE id = ?').run('profile', wp[0].id);
  const repairedCounts = db.kindCounts();
  check('إحصائيات الأنواع تعتمد على القسم الصحيح عند انعكاس kind', repairedCounts.profile === countsBeforeRepair.profile && repairedCounts.wallpaper === countsBeforeRepair.wallpaper);
  check('قراءة العنصر تصلح نوعه حسب قسمه', db.getItem(boys[0].id).kind === 'profile' && db.getItem(wp[0].id).kind === 'wallpaper');
  db.raw.prepare('UPDATE items SET kind = ? WHERE id = ?').run('profile', boys[0].id);
  db.raw.prepare('UPDATE items SET kind = ? WHERE id = ?').run('wallpaper', wp[0].id);
  const runtimeConfig = require('../src/config');
  const previousLang = runtimeConfig.lang;
  runtimeConfig.lang = 'en';
  const englishPanel = validate('لوحة الإحصائيات بالإنجليزية', buildPanel());
  runtimeConfig.lang = previousLang;
  const counts = db.kindCounts();
  check('English panel labels match the correct counts', JSON.stringify(englishPanel?.body.components).includes(`Profiles: ${counts.profile} • Wallpapers: ${counts.wallpaper}`));
  for (const k of ['profile', 'wall', 'fav']) validate(`قائمة ${k}`, { ...buildMenu(k, '1'), files: undefined });
  const pm = validate('قائمة البروفايلات', buildMenu('profile', '1'));
  check('قائمة البروفايلات: 7 أقسام', pm?.info.selects[0].options.length === 7);
  check('قائمة الخلفيات: 3 أقسام', validate('قائمة الخلفيات', buildMenu('wall', '1'))?.info.selects[0].options.length === 3);
  check('قائمة المفضلة: 4 أقسام', validate('قائمة المفضلة', buildMenu('fav', '1'))?.info.selects[0].options.length === 4);
  for (const [lbl, it, sk] of [['تصفح بروفايل', boys[0], 'boys'], ['تصفح ماتشينج', matching.item, 'matching'], ['تصفح pc', wp[0], 'pc'], ['تصفح جوال', wp[2], 'mobile'], ['تصفح ps', wp[4], 'ps']]) {
    const sc = cats.resolveScope(sk, '1');
    const b = validate(lbl, await buildBrowse(it, sc, { id: '1', name: 'Viewer ✨', username: 'viewer' }));
    check(`${lbl}: 8 أزرار`, b?.info.buttons.length === 8);
  }
  const cardsModule = require('../src/services/cards');
  const originalProfileCardsFor = cardsModule.profileCardsFor;
  let personalizedRenderCalled = false;
  let fastBrowse;
  let fastBrowseError;
  cardsModule.profileCardsFor = async () => {
    personalizedRenderCalled = true;
    throw new Error('Personalized render should be disabled by default');
  };
  try {
    fastBrowse = await buildBrowse(boys[0], cats.resolveScope('boys', '1'), { id: '1', name: 'Viewer', username: 'viewer' });
  } catch (error) {
    fastBrowseError = error;
  } finally {
    cardsModule.profileCardsFor = originalProfileCardsFor;
  }
  check('التصفح الافتراضي يستخدم البطاقة المحفوظة دون إعادة رسم شخصية', !runtimeConfig.personalizedCards && !personalizedRenderCalled && !fastBrowseError && fastBrowse.files.length === 1);
  const published = validate('منشور الروم', await buildPublished(matching.item));
  check('منشور الماتشينج: صورة واحدة وثلاثة أزرار تنزيل', published?.info.refs.length === 1 && published.info.buttons.length === 3 && published.info.buttons.every((button) => button.custom_id.startsWith(`pub:dl:${matching.item.id}:`)));
  const dls = await buildDownloadMessages(matching.item);
  check('تنزيل ماتشينج: صورة الولد والبنت والبنر المشترك', dls.length === 1 && dls[0].files.length === 3);
  check('تنزيل الماتشينج يحتفظ بملفين منفصلين للأفاتارين', dls[0].files.map((file) => file.name).some((name) => name.includes('avatar-1')) && dls[0].files.map((file) => file.name).some((name) => name.includes('avatar-2')));
  dls.forEach((m, i) => validate(`تنزيل ${i + 1}`, m));
  check('نافذة الانتقال صالحة', !!buildJumpModal(cats.resolveScope('boys', '1'), 1).toJSON());

section('بطاقة البروفايل تُرسم باسم ويوزر المتصفح');
  const cardsSvc = require('../src/services/cards');
  const vA = { id: '1', name: 'Alice ✨', username: 'alice' };
  const vB = { id: '2', name: 'بوب 🇪🇬', username: 'bob' };
  const [ca] = await cardsSvc.profileCardsFor(boys[0], vA);
  const [cb] = await cardsSvc.profileCardsFor(boys[0], vB);
  const [ca2] = await cardsSvc.profileCardsFor(boys[0], vA);
  check('متصفحان مختلفان = بطاقتان مختلفتان', !ca.buffer.equals(cb.buffer));
  check('نفس المتصفح يُخدم من الكاش', ca2.buffer === ca.buffer);
  check('البطاقة الثابتة WebP', ca.ext === 'webp');
  const [cm1] = await cardsSvc.profileCardsFor(matching.item, vA);
  check('ماتشينج: بطاقة واحدة محفوظة للعرض', !!cm1 && (await cardsSvc.profileCardsFor(matching.item, vB)).length === 1);
  const matchingBrowse = await buildBrowse(matching.item, cats.resolveScope('matching', '1'), vA);
  check('تصفح الماتشينج يعرض صورة مركبة واحدة فقط', matchingBrowse.files.length === 1 && matchingBrowse.components[0].toJSON().components.some((component) => component.type === 12));
  const { getParts } = require('../src/services/parts');
  const legacy = { ...boys[0], files: { cards: boys[0].files.cards, originals: boys[0].files.originals } };
  check('دعم الصيغة القديمة (بدون parts)', getParts(legacy).length === 1 && !!getParts(legacy)[0].avatar);

  section('GIF: صورة/بنر/خلفية متحركة تتحول لتصميم متحرك');
  const sharpLib = require('sharp');
  const cfg = require('../src/config');
  const gifProfile = await items.createProfile({
    category: 'movies', avatar: { buffer: await samples.animatedAvatar(200), name: 'av.gif' }, banner: { buffer: await samples.animatedBanner(300), name: 'bn.gif' },
    name: 'متحرك 🔥', username: 'anim', creditId: '5', uploaderId: '9',
  });
  check('تنبيه واضح عند تعذر إضافة بيانات الحقوق إلى GIF متحرك', gifProfile.warnings.some((warning) => warning.key === 'upload.metadata_unavailable'));
  check('البطاقة المحفوظة GIF', gifProfile.item.files.cards[0].endsWith('.gif'));
  const gifMeta = await sharpLib(path.join(TMP, 'items', String(gifProfile.item.id), gifProfile.item.files.cards[0]), { animated: true }).metadata();
  check('GIF فيه عدة إطارات', gifMeta.pages > 4, `(${gifMeta.pages})`);
  check('GIF ضمن حد الحجم', fs.statSync(path.join(TMP, 'items', String(gifProfile.item.id), gifProfile.item.files.cards[0])).size <= cfg.maxFileBytes);
  check('الأصول المتحركة محفوظة بصيغة GIF', gifProfile.item.files.originals.every((o) => o.file.endsWith('.gif')));
  const gifBrowse = await buildBrowse(gifProfile.item, cats.resolveScope('movies', '1'), vA);
  check('التصفح يرسل GIF باسم المتصفح', gifBrowse.files[0].name.endsWith('.gif'));
  validate('تصفح GIF', gifBrowse);
  const onlyAvatarGif = await items.createProfile({ category: 'movies', avatar: { buffer: await samples.animatedAvatar(40), name: 'av.gif' }, banner: null, name: 'x', username: 'x', uploaderId: '9' });
  check('صورة GIF بدون بنر تعمل', onlyAvatarGif.item.files.cards[0].endsWith('.gif'));
  const gifWall = await items.createWallpaper({ category: 'pc', image: { buffer: await samples.animatedWallpaper(960, 540), name: 'w.gif' }, name: 'n', username: 'n', uploaderId: '9' });
  check('خلفية GIF → معاينة GIF', gifWall.item.files.cards[0].endsWith('.gif'));
  const wMeta = await sharpLib(path.join(TMP, 'items', String(gifWall.item.id), gifWall.item.files.cards[0]), { animated: true }).metadata();
  check('معاينة الخلفية متحركة', wMeta.pages > 4, `(${wMeta.pages})`);
  check('معاينة الخلفية ضمن الحد', fs.statSync(path.join(TMP, 'items', String(gifWall.item.id), gifWall.item.files.cards[0])).size <= cfg.maxFileBytes);

section('صور غريبة: لا كراش — إمّا نجاح أو رسالة خطأ واضحة');
  const sh = require('sharp');
  const solid = (w, h, c = '#a855f7') => sh({ create: { width: w, height: h, channels: 4, background: c } });
  const weird = {
    'بكسل واحد 1×1': await solid(1, 1).png().toBuffer(),
    'بنر عريض جداً 4000×60': await solid(4000, 60, '#22c55e').png().toBuffer(),
    'صورة طويلة جداً 60×4000': await solid(60, 4000, '#f97316').png().toBuffer(),
    'PNG شفاف': await sh({ create: { width: 400, height: 400, channels: 4, background: { r: 255, g: 0, b: 128, alpha: 0.35 } } }).png().toBuffer(),
    'JPEG بنظام CMYK': await solid(300, 300, '#3b82f6').toColourspace('cmyk').jpeg().toBuffer(),
    'JPEG بتدوير EXIF': await solid(500, 300, '#06b6d4').jpeg().withMetadata({ orientation: 6 }).toBuffer(),
    'رمادي 16-bit': await solid(256, 256, '#888').toColourspace('grey16').png().toBuffer(),
    'WebP متحرك': await sh([await solid(200, 200, '#ef4444').png().toBuffer(), await solid(200, 200, '#eab308').png().toBuffer(), await solid(200, 200, '#10b981').png().toBuffer()], { join: { animated: true } }).webp({ delay: [120, 120, 120], loop: 0 }).toBuffer(),
    'GIF بإطارين': await sh([await solid(120, 120, '#ef4444').png().toBuffer(), await solid(120, 120, '#3b82f6').png().toBuffer()], { join: { animated: true } }).gif({ delay: [100, 100], loop: 0 }).toBuffer(),
    'GIF بـ 150 إطار': await sh(await Promise.all(Array.from({ length: 150 }, (_, i) => solid(64, 64, `hsl(${(i * 7) % 360},80%,50%)`).png().toBuffer())), { join: { animated: true } }).gif({ delay: Array(150).fill(40), loop: 0 }).toBuffer(),
    'GIF بإطار واحد': await solid(200, 200).gif().toBuffer(),
  };

  const [wFrom, wTo] = (process.env.TEST_WEIRD || '').split('-').map(Number);
  const allWeird = Object.entries(weird);
  const weirdList = process.env.TEST_WEIRD ? allWeird.slice(wFrom, wTo) : process.env.TEST_FAST ? allWeird.slice(0, 3) : allWeird;
  for (const [label, buf] of weirdList) {
    let okP = true, errP = '';
    try {
      const r = await items.createProfile({ category: 'girls', avatar: { buffer: buf, name: 'w' }, banner: { buffer: buf, name: 'b' }, name: 'اختبار', username: 'test', uploaderId: '9' });
      const files = r.item.files.cards.map((rel) => fs.statSync(path.join(TMP, 'items', String(r.item.id), rel)).size);
      okP = files.every((n) => n > 100 && n <= cfg.maxFileBytes);
      for (const v of [vA, vB]) await cardsSvc.profileCardsFor(r.item, v);
    } catch (e) {
      okP = e instanceof items.UploadError;
      errP = e.message;
    }
    check(`بروفايل: ${label}`, okP, errP);
    let okW = true, errW = '';
    for (const cat of ['pc', 'mobile', 'ps']) {
      try {
        const r = await items.createWallpaper({ category: cat, image: { buffer: buf, name: 'w' }, name: 'n', username: 'n', uploaderId: '9' });
        const sz = fs.statSync(path.join(TMP, 'items', String(r.item.id), r.item.files.cards[0])).size;
        if (!(sz > 100 && sz <= cfg.maxFileBytes)) okW = false;
      } catch (e) {
        if (!(e instanceof items.UploadError)) {
          okW = false;
          errW = `${cat}: ${e.message}`;
        }
      }
    }
    check(`خلفية (3 أجهزة): ${label}`, okW, errW);
  }
  for (const [label, buf] of [['SVG مرفوض', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>')], ['PNG مقطوع', (await solid(300, 300).png().toBuffer()).subarray(0, 120)], ['ملف فارغ', Buffer.alloc(0)], ['نص عشوائي', Buffer.from('hello world')]]) {
    const e = await items.createProfile({ category: 'girls', avatar: { buffer: buf, name: 'x' }, uploaderId: '9' }).then(() => null, (er) => er);
    check(`${label}: خطأ مفهوم بدون كراش`, e instanceof items.UploadError, e && e.message);
  }

  if (process.env.TEST_WEIRD) {
    console.log(`\n══════════ (شريحة ${process.env.TEST_WEIRD}) النتيجة: ${pass} نجح  /  ${fail} فشل  (${((Date.now() - t0) / 1000).toFixed(1)}s) ══════════`);
    if (fail) console.log('الإخفاقات:\n - ' + failures.join('\n - '));
    process.exit(fail ? 1 : 0);
  }

  section('إطار PS5: البوسترات + شعار السيرفر');
  const ps = require('../src/render/mockups/ps');
  const extra = await ps.prepare();
  check('تحميل 7 بوسترات', extra.tiles.length === 7, `(${extra.tiles.length})`);
  check('تحميل شعار السيرفر', !!extra.logo && extra.logo.width > 32);
  const logoSvc = require('../src/services/logo');
  const logoKind0 = logoSvc.currentLogoPath();
  check('الشعار الافتراضي المدمج يعمل', logoKind0.endsWith(path.join('brand', 'logo.png')));
  await logoSvc.setManualLogo(await samples.avatar(40));
  check('شعار مخصص يتقدّم على الافتراضي', logoSvc.currentLogoPath().includes('custom-'));
  logoSvc.clearManualLogo();
  check('إزالة المخصص ترجع للافتراضي', !logoSvc.currentLogoPath().includes('custom-'));

section('تدفق المستخدم: بانل ← قائمة ← تصفح ← تنقل');
  const { handleNav } = require('../src/handlers/nav');
  const { handleMenu } = require('../src/handlers/menu');
  const { handleBrowse } = require('../src/handlers/browse');
  const { handleModal } = require('../src/handlers/modal');
  const { handlePublished } = require('../src/handlers/published');
  const events = require('../src/events/interactionCreate');
  const U = '900000000000000001';

  check('لا يُعدّ البوت جاهزاً قبل /setup', !require('../src/services/setup').isSetupComplete());
  const earlyCommand = new Fake({ kind: 'cmd', commandName: 'stats', owner: true });
  await events.execute(earlyCommand);
  check('الأوامر محظورة قبل /setup', !!earlyCommand.last('reply') && JSON.stringify(earlyCommand.last('reply').o).includes('/setup'));
  const earlyPanelButton = new Fake({ kind: 'btn', customId: 'nav:profile' });
  await events.execute(earlyPanelButton);
  check('أزرار البانل محظورة قبل /setup', !!earlyPanelButton.last('reply') && JSON.stringify(earlyPanelButton.last('reply').o).includes('/setup'));
  const earlyMenu = new Fake({ kind: 'sel', customId: 'menu:profile', values: ['boys'] });
  await events.execute(earlyMenu);
  check('قوائم الاختيار محظورة قبل /setup', !!earlyMenu.last('reply') && JSON.stringify(earlyMenu.last('reply').o).includes('/setup'));
  const earlyModal = new Fake({ kind: 'modal', customId: 'bm:boys:1' });
  await events.execute(earlyModal);
  check('النوافذ المنبثقة محظورة قبل /setup', !!earlyModal.last('reply') && JSON.stringify(earlyModal.last('reply').o).includes('/setup'));
  const incompleteSetup = { mode: 'channels', panelChannelId: '555', rooms: { boys: '777' } };
  db.setSetting('publish', incompleteSetup);
  check('الإعداد الجزئي لا يفتح الأوامر', !require('../src/services/setup').isSetupComplete());
  db.setSetting('publish', { mode: 'channels', panelChannelId: '555', rooms: Object.fromEntries(cats.ALL.map((c) => [c.key, '777'])), setupComplete: false });
  check('فشل إكمال خطوة الإعداد يبقي الأوامر محظورة', !require('../src/services/setup').isSetupComplete());

  db.setSetting('publish', {
    mode: 'channels',
    categoryId: 'test-category',
    panelChannelId: null,
    rooms: Object.fromEntries(cats.ALL.map((cat) => [cat.key, 'test-room'])),
    setupComplete: true,
  });
  check('الإعداد المكتمل بلا بانل يفتح الأوامر', require('../src/services/setup').isSetupComplete());

  const nav = new Fake({ kind: 'btn', customId: 'nav:profile' });
  await events.execute(nav);
  check('نقر "بروفايلات": رد مخفي بقائمة', nav.last('reply') && (nav.last('reply').o.flags & MessageFlags.Ephemeral) !== 0);
  validate('رد nav', nav.last('reply').o);

  const sel = new Fake({ kind: 'sel', customId: 'menu:profile', values: ['boys'] });
  await events.execute(sel);
  check('اختيار قسم: deferUpdate ثم editReply', sel.calls[0].type === 'deferUpdate' && !!sel.last('editReply'));
  const first = validate('أول عنصر', sel.last('editReply').o);
  check('أول عنصر هو الأحدث (4/4 → صفحة 1)', JSON.stringify(first.body).includes('(1/4)'));

  const cur = boys[3].id;
  const step = async (action, id, scope = 'boys') => {
    const f = new Fake({ kind: 'btn', customId: `b:${action}:${scope}:${id}` });
    await events.execute(f);
    return f;
  };
  let f = await step('n', cur);
  let r = validate('التالي', f.last('editReply').o);
  check('التالي ينقل للصفحة 2', JSON.stringify(r.body).includes('(2/4)'));
  f = await step('n', boys[0].id);
  check('التالي من الأخير يدور للأول', JSON.stringify(f.last('editReply').o.components).includes('(1/4)'));
  f = await step('p', cur);
  check('السابق من الأول يدور للأخير', JSON.stringify(f.last('editReply').o.components).includes('(4/4)'));
  f = await step('r', cur);
  check('عشوائي يعرض عنصراً مختلفاً', !JSON.stringify(f.last('editReply').o.components).includes(`b:n:boys:${cur}`));
  f = await step('x', cur);
  check('رجوع للأقسام (update بقائمة)', f.last('update') && f.last('update').o.components[0].toJSON().components.some((c) => c.type === 1));
  f = await step('j', cur);
  check('زر البحث يفتح مودال', !!f.last('showModal'));

  section('الانتقال المباشر (مودال)');
  const jump = async (text, scope = 'boys') => {
    const m = new Fake({ kind: 'modal', customId: `bm:j:${scope}:${cur}`, modalText: text });
    await events.execute(m);
    return m;
  };
  let m = await jump('2');
  check('رقم صفحة 2', JSON.stringify(m.last('editReply').o.components).includes('(2/4)'));
  m = await jump('999');
  check('رقم أكبر من الإجمالي يُقيَّد لآخر صفحة', JSON.stringify(m.last('editReply').o.components).includes('(4/4)'));
  m = await jump(`#${boys[1].id}`);
  check('#id ينتقل للعنصر', JSON.stringify(m.last('editReply').o.components).includes(`#${boys[1].id}`));
  m = await jump('sara');
  check('بحث بالاسم', JSON.stringify(m.last('editReply').o.components).includes(`#${boys[3].id}`));
  m = await jump('محمد');
  check('بحث بالعربي', JSON.stringify(m.last('editReply').o.components).includes(`#${boys[2].id}`));
  m = await jump('zzzzzz');
  check('بحث بدون نتيجة: رسالة مخفية', m.last('reply') && (m.last('reply').o.flags & MessageFlags.Ephemeral) !== 0);
  m = await jump('100%_\\');
  check('بحث برموز LIKE الخاصة لا يكسر', !!m.last());

  section('المفضلة');
  f = await step('f', cur);
  check('الضغط على القلب يضيف', db.isFavorite(U, cur));
  check('زر القلب يصبح Primary بعد الإضافة', JSON.stringify(f.last('editReply').o.components).includes('"style":1') || JSON.stringify(f.last('editReply').o.components.map((c) => c.toJSON())).includes('"style":1'));
  await step('f', boys[1].id);
  const fm = new Fake({ kind: 'sel', customId: 'menu:fav', values: ['fav-profile'] });
  await events.execute(fm);
  const favView = validate('مفضلة', fm.last('editReply').o);
  check('المفضلة تعرض 2 عنصر', JSON.stringify(favView.body).includes('(1/2)'));
  f = await step('f', cur, 'fav-profile');
  check('الإزالة من المفضلة تنتقل للتالي', !db.isFavorite(U, cur) && JSON.stringify(f.last('editReply').o.components).includes('(1/1)'));
  f = await step('f', boys[1].id, 'fav-profile');
  check('إزالة آخر مفضلة ترجع للقائمة برسالة فارغة', JSON.stringify(f.last('editReply').o.components.map((c) => c.toJSON())).includes('menu:fav'));
  const empty = new Fake({ kind: 'sel', customId: 'menu:fav', values: ['fav-ps'] });
  await events.execute(empty);
  check('قسم مفضلة فارغ يرد برسالة', !!empty.last('update'));
  const hasEmptyCat = new Fake({ kind: 'sel', customId: 'menu:profile', values: ['celebs'] });
  await events.execute(hasEmptyCat);
  check('قسم فارغ يرد برسالة (بدون كراش)', !!hasEmptyCat.last('update'));

  section('التحميل والإرسال للخاص');
  f = await step('d', matching.item.id, 'matching');
  check('تحميل: deferReply مخفي', f.calls[0].type === 'deferReply' && (f.calls[0].o.flags & MessageFlags.Ephemeral) !== 0);
  validate('رد التحميل', f.last('editReply').o);
  check('عداد التنزيلات زاد', db.getItem(matching.item.id).downloads === 1);
  await new Promise((r) => setTimeout(r, 2600));
  f = await step('m', boys[0].id);
  check('DM: أُرسلت رسالة للخاص', f.dms.length === 1);
  validate('رسالة الخاص', f.dms[0]);
  await new Promise((r) => setTimeout(r, 2600));
  f = await step('d', wp[0].id, 'pc');
  check('تحميل خلفية يعمل', !!f.last('editReply'));
  f = await step('d', wp[0].id, 'pc');
  check('كولداون يمنع التكرار السريع', !!f.last('reply'));
  await new Promise((r) => setTimeout(r, 2600));
  const closed = new Fake({ kind: 'btn', customId: `b:m:boys:${boys[0].id}` });
  closed.user.send = async () => { const e = new Error('closed'); e.code = 50007; throw e; };
  await events.execute(closed);
  check('DM مقفول: رسالة لطيفة بدل الكراش', JSON.stringify(closed.last('editReply').o).includes('components'));

  section('أزرار الرسائل المنشورة في الرومات');
  let pf = new Fake({ kind: 'btn', customId: `pub:f:${wp[0].id}` });
  await events.execute(pf);
  check('منشور: مفضلة تعمل برد مخفي', db.isFavorite(U, wp[0].id) && !!pf.last('reply'));
  await new Promise((r) => setTimeout(r, 2600));
  pf = new Fake({ kind: 'btn', customId: `pub:d:${wp[0].id}` });
  await events.execute(pf);
  check('منشور: تنزيل يعمل', !!pf.last('editReply'));
  await new Promise((r) => setTimeout(r, 2600));
  pf = new Fake({ kind: 'btn', customId: `pub:dl:${matching.item.id}:2` });
  await events.execute(pf);
  const originalDownload = pf.last('editReply')?.o.files?.length;
  const matchingDownloads = db.getItem(matching.item.id).downloads;
  check('زر المنشور ينزّل الملف الأصلي المحدد', originalDownload === 1 && matchingDownloads === 2, `files=${originalDownload} downloads=${matchingDownloads}`);
  pf = new Fake({ kind: 'btn', customId: 'pub:f:99999' });
  await events.execute(pf);
  check('منشور لعنصر محذوف: رسالة بدل كراش', !!pf.last('reply'));
  const gone = new Fake({ kind: 'btn', customId: 'b:n:boys:99999' });
  await events.execute(gone);
  check('تصفح من عنصر محذوف يكمل بدون كراش', !!gone.last('editReply'));

section('أوامر الأونر');
  const png = await samples.avatar(120);
  const png2 = await samples.avatar(130);
  const bannerPng = await samples.banner(120);
  const wallPng = await samples.scenic(1920, 1080, 60);
  const { srv, base } = await startServer({ '/a.png': png, '/a2.png': png2, '/b.png': bannerPng, '/w.png': wallPng });
  const att = (p, name) => ({ url: `${base}${p}`, name, size: 1000, contentType: 'image/png' });

const sent = [];
  const managedChannels = new Map();
  const fakeChannel = (id) => ({
    id,
    isTextBased: () => true,
    isThread: () => false,
    send: async (p) => {
      const messageId = `m${sent.length + 1}`;
      sent.push({ id, messageId, p });
      return { id: messageId, channel: { id } };
    },
    messages: {
      fetch: async (mid) => ({
        id: mid,
        edit: async (p) => {
          const message = sent.find((entry) => entry.id === id && entry.messageId === mid);
          if (message) message.p = p;
          return {};
        },
        delete: async () => ({}),
      }),
    },
    permissionsFor: () => ({ has: () => true }),
  });
  const client = {
    channels: { fetch: async (id) => managedChannels.get(id) || fakeChannel(id) },
    ws: { ping: 42 },
    guilds: { fetch: async () => ({ name: 'Test Guild', commands: { set: async (body) => (client.guildCommands = body) } }) },
    application: { commands: { set: async (body) => (client.globalCommands = body) } },
  };
  const deletedChannels = [];
  const createdChannels = [];
  let channelSequence = 1000;
  const guild = {
    id: 'managed-guild',
    roles: { everyone: { id: 'everyone' } },
    members: { fetchMe: async () => ({ id: 'bot', permissions: { has: () => true } }) },
    channels: {
      fetch: async (id) => managedChannels.get(id) || null,
      create: async (options) => {
        const id = String(channelSequence++);
        const channel = {
          ...options,
          id,
          guild,
          topic: options.topic || null,
          parentId: options.parent || null,
          isTextBased: () => options.type !== require('discord.js').ChannelType.GuildCategory,
          isThread: () => false,
          setName: async (name) => (channel.name = name, channel),
          setTopic: async (topic) => (channel.topic = topic, channel),
          send: async (payload) => {
            const messageId = `m${sent.length + 1}`;
            sent.push({ id, messageId, p: payload });
            return { id: messageId, channel: { id } };
          },
          messages: {
            fetch: async (mid) => ({
              id: mid,
              edit: async (payload) => {
                const message = sent.find((entry) => entry.id === id && entry.messageId === mid);
                if (message) message.p = payload;
                return {};
              },
              delete: async () => ({}),
            }),
          },
          delete: async () => {
            deletedChannels.push(id);
            managedChannels.delete(id);
          },
        };
        managedChannels.set(id, channel);
        createdChannels.push(channel);
        return channel;
      },
    },
  };
  const ownerOpts = (o) => ({ kind: 'cmd', owner: true, client, guild, channel: fakeChannel('555'), options: o });
  const setup = new Fake({ ...ownerOpts({ mode: 'channels' }), commandName: 'setup' });
  setup.editReply = async () => {
    const error = new Error('Unknown Message');
    error.code = 10008;
    throw error;
  };
  await events.execute(setup);
  check('/setup يتجاوز حذف الرد الأصلي ويستخدم follow-up', !!setup.last('followUp'));
  check('/setup ينشئ قناة لكل قسم بلا بانل', cats.ALL.every((cat) => managedChannels.get(db.getSetting('publish').rooms[cat.key])?.name === cat.room) && !db.getSetting('publish').panelChannelId);
  check('/setup يستخدم أسماء زخرفية بلا إيموجي في القنوات', createdChannels.filter((channel) => channel.parentId).every((channel) => channel.name.startsWith('〆﹕↬') && !/[\u{1F300}-\u{1FAFF}]/u.test(channel.name)));
  const firstLayoutIds = createdChannels.map((channel) => channel.id);

  const forumSetup = new Fake({ ...ownerOpts({ mode: 'forum' }), commandName: 'setup' });
  await events.execute(forumSetup);
  const activeSetup = db.getSetting('publish');
  check('/setup forums ينشئ منتدى مستقلاً لكل قسم', cats.ALL.every((cat) => managedChannels.get(activeSetup.rooms[cat.key])?.type === require('discord.js').ChannelType.GuildForum));
  check('إعادة /setup تحذف تخطيط القنوات السابق', firstLayoutIds.every((id) => deletedChannels.includes(id)));
  check('إعداد المنتديات يفتح البوت بعد تجهيز كل الأقسام', require('../src/services/setup').isSetupComplete());
  check('/setup لا يرسل بانلاً في روم المستخدم', !sent.some((message) => message.id === '555'));
  validate('رد /setup forum', forumSetup.last('editReply').o);
  const renameCategory = new Fake({ ...ownerOpts({ __sub: 'rename', category: 'celebs', name_ar: 'مشاهير مميزون', name_en: 'Featured Stars' }), commandName: 'category' });
  await events.execute(renameCategory);
  const renamedCategory = cats.getCategory('celebs');
  check('/category rename يحدّث اسم القسم والروم المسجل', renamedCategory.ar === 'مشاهير مميزون' && managedChannels.get(activeSetup.rooms.celebs)?.name === renamedCategory.room);
  const updatedCommands = client.guildCommands || client.globalCommands;
  check('تغيير اسم القسم يحدّث خيارات أوامر الرفع', updatedCommands.find((command) => command.name === 'upload').options.find((option) => option.name === 'profile').options.find((option) => option.name === 'category').choices.find((choice) => choice.value === 'celebs').name === 'مشاهير مميزون');
  check('اسم القسم محفوظ لاستعادته عند إعادة التشغيل', db.getSetting('categoryNames', {}).celebs?.en === 'Featured Stars');
  const setupChoices = require('../src/commands/setup').data.toJSON().options.find((o) => o.name === 'mode').choices;
  check('/setup يقدم القنوات والمنتديات والبانل', setupChoices.map((o) => o.value).join(',') === 'channels,forum,panel');
  check('أمر تعديل بانر البانل متاح', require('../src/commands').map.has('edit'));

  const forumLayoutIds = createdChannels.map((channel) => channel.id).filter((id) => !deletedChannels.includes(id));
  const beforePanelChannels = createdChannels.length;
  const panelSetup = new Fake({ ...ownerOpts({ mode: 'panel' }), commandName: 'setup' });
  await events.execute(panelSetup);
  const panelCfg = db.getSetting('publish');
  const panelChannel = managedChannels.get(panelCfg.panelChannelId);
  const postedPanel = sent.find((message) => message.id === panelCfg.panelChannelId);
  check('/setup panel يبقي قناة البانل وحدها بلا فئة أو رومات أقسام', panelCfg.mode === 'panel' && panelChannel?.name === '〆﹕↬𝐏𝐚𝐧𝐞𝐥・التصفح' && createdChannels.length === beforePanelChannels + 1 && managedChannels.size === 1 && !panelCfg.categoryId && Object.keys(panelCfg.rooms).length === 0);
  check('/setup panel لا يعرض معرفات رومات غير موجودة', !JSON.stringify(panelSetup.last('editReply').o).includes('undefined'));
  check('بانل الإعداد يستخدم Components V2 وأزرار التصفح', !!postedPanel && validate('بانل /setup', postedPanel.p)?.info.buttons.length === 3);
  check('إعادة الإعداد تنظف الهيكل السابق قبل إنشاء بانل جديد', forumLayoutIds.every((id) => deletedChannels.includes(id)));
  check('بانل الإعداد مسجل للتحديث بعد رفع محتوى', db.getSetting('panels', []).some((record) => record.channelId === panelCfg.panelChannelId));
  check('وضع البانل يكتمل دون رومات أقسام', require('../src/services/setup').isSetupComplete());

const np = new Fake({ kind: 'cmd', commandName: 'upload', client, guild, owner: false });
  await events.execute(np);
  check('/upload بدون رتبة الأونر مرفوض', !!np.last('reply') && JSON.stringify(np.last('reply').o).includes('components'));

  let up = new Fake({ ...ownerOpts({ __sub: 'profile', category: 'boys', name: 'Test Profile', avatar: att('/a.png', 'a.png'), banner: att('/b.png', 'b.png') }), commandName: 'upload' });
  await events.execute(up);
  const upMsg = up.last('editReply');
  check('/upload بروفايل ينجح', !!upMsg && JSON.stringify(upMsg.o.components.map((c) => c.toJSON())).includes('✨') || JSON.stringify(upMsg?.o.components.map((c) => c.toJSON()) || []).includes('#'));
  check('/upload لا يعرض صورة المعاينة في الرد الخاص', !upMsg.o.files && !upMsg.o.components[0].toJSON().components.some((component) => component.type === 12));
  validate('رد /upload', upMsg.o);
  const newest = db.first(cats.resolveScope('boys', '1'));
  check('الاسم الإلزامي محفوظ كاسم للبروفايل', newest.name === 'Test Profile' && newest.username === 'tester');
  check('/upload في وضع البانل يضيف للمكتبة دون رومات أقسام', !db.getSetting('publish').rooms.boys && db.getPosts(newest.id).length === 0 && (JSON.stringify(upMsg.o.components.map((c) => c.toJSON())).includes('Added to the library') || JSON.stringify(upMsg.o.components.map((c) => c.toJSON())).includes('تمت الإضافة إلى المكتبة')));
  const { refreshPanels } = require('../src/services/panelService');
  await refreshPanels(client);
  const refreshedPanel = validate('بانل بعد إضافة بروفايل', sent.find((message) => message.id === panelCfg.panelChannelId).p);
  const profileCount = db.kindCounts().profile;
  const refreshedPanelJson = JSON.stringify(refreshedPanel?.body.components);
  check('إضافة بروفايل تحدّث إحصائية البانل', refreshedPanelJson.includes(`البروفايلات: ${profileCount}`) || refreshedPanelJson.includes(`Profiles: ${profileCount}`));

  up = new Fake({ ...ownerOpts({ __sub: 'profile', category: 'celebs', name: 'Famous Person', avatar: att('/a2.png', 'a2.png'), banner: att('/b.png', 'b.png') }), commandName: 'upload' });
  await events.execute(up);
  const titledItem = db.first(cats.resolveScope('celebs', '1'));
  check('/upload يحفظ الاسم المخصص للبروفايل', titledItem.name === 'Famous Person');
  check('عنوان منشور المنتدى يستخدم الاسم المخصص', require('../src/ui/published').postName(titledItem).includes('Famous Person'));

  up = new Fake({ ...ownerOpts({ __sub: 'matching', boy_avatar: att('/a.png', 'boy.png'), girl_avatar: att('/b.png', 'girl.png'), banner: att('/w.png', 'shared-banner.png'), name: 'Matching Duo' }), commandName: 'upload' });
  await events.execute(up);
  const uploadedMatching = db.first(cats.resolveScope('matching', '1'));
  check('/upload matching يطلب الولد والبنت وبنراً واحداً وينشئ بطاقة واحدة', uploadedMatching.files.cards.length === 1 && uploadedMatching.files.originals.length === 3);
  validate('رد /upload matching', up.last('editReply').o);

  up = new Fake({ ...ownerOpts({ __sub: 'wallpaper', category: 'pc', image: att('/w.png', 'w.png'), name: 'Wallpaper Title' }), commandName: 'upload' });
  await events.execute(up);
  check('/upload خلفية في وضع البانل لا يحتاج روم قسم', !!up.last('editReply') && !db.getSetting('publish').rooms.pc);

  up = new Fake({ ...ownerOpts({ __sub: 'wallpaper', category: 'pc', image: { url: `${base}/missing.png`, name: 'x.png', size: 10, contentType: 'image/png' }, name: 'Broken Image' }), commandName: 'upload' });
  await events.execute(up);
  check('/upload بمرفق معطوب يرد برسالة (بدون كراش)', !!up.last('editReply'));
  const uploadOptions = require('../src/commands/upload').data.toJSON().options;
  const uploadBySubcommand = Object.fromEntries(uploadOptions.map((option) => [option.name, option.options]));
  check('/upload يعرض حقولاً منفصلة لكل نوع', uploadBySubcommand.wallpaper.map((o) => o.name).join(',') === 'category,image,name' &&
    uploadBySubcommand.profile.map((o) => o.name).join(',') === 'category,avatar,name,banner' &&
    uploadBySubcommand.matching.map((o) => o.name).join(',') === 'boy_avatar,girl_avatar,banner,name');
  check('/upload يفرض الاسم في كل الأنواع', ['wallpaper', 'profile', 'matching'].every((subcommand) => uploadBySubcommand[subcommand].find((option) => option.name === 'name')?.required));
  up = new Fake({ ...ownerOpts({ __sub: 'profile', category: 'boys', name: '   ', avatar: att('/a2.png', 'a2.png') }), commandName: 'upload' });
  await events.execute(up);
  check('/upload يرفض الاسم الفارغ بعد تنظيف المسافات', JSON.stringify(up.last('editReply')?.o).includes('اكتب اسماً صالحاً'));

const st = new Fake({ ...ownerOpts({}), commandName: 'stats' });
  await events.execute(st);
  validate('رد /stats', st.last('editReply').o);
  const rm = new Fake({ ...ownerOpts({ id: newest.id }), commandName: 'remove' });
  await events.execute(rm);
  check('/remove يحذف العنصر', !db.getItem(newest.id));
  const rm2 = new Fake({ ...ownerOpts({ id: 424242 }), commandName: 'remove' });
  await events.execute(rm2);
  check('/remove لعنصر غير موجود يرد برسالة', !!rm2.last('editReply'));

  srv.close();

section('الأسماء الصعبة (عربي/زخارف/إيموجي/أعلام)');
  const { sanitizeName } = require('../src/render/fonts');
  const tests = [
    ['اَلْبِرَازِيلِيّ', (s) => s.includes('ا') && s.length > 5],
    ['\u202Eevil\u202C name', (s) => !/[\u202A-\u202E]/.test(s)],
    ['a\u200Bb\u200Fc', (s) => s === 'abc'],
    ['Z̷̧̛͓̱͎̯̳̣͎̖̲͈̺̲̃̈́̈́͋͘a̸̧̢l̶g̷o', (s) => (s.match(/\p{M}/gu) || []).length <= 12],
    ['x'.repeat(100), (s) => s.length === 32],
    ['🇪🇬🇸🇦👑🔥', (s) => s.includes('🇪🇬') && s.includes('👑')],
    ['\u0000\u0007bell', (s) => s === 'bell'],
    ['', (s) => s === ''],
  ];
  for (const [input, ok] of tests) check(`تنظيف: ${JSON.stringify(input).slice(0, 30)}`, ok(sanitizeName(input)), `→ ${JSON.stringify(sanitizeName(input))}`);

  console.log(`\n══════════ النتيجة: ${pass} نجح  /  ${fail} فشل  (${((Date.now() - t0) / 1000).toFixed(1)}s) ══════════`);
  if (fail) {
    console.log('الإخفاقات:\n - ' + failures.join('\n - '));
  }
  db.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('كراش في الاختبار:', e);
  process.exit(2);
});
