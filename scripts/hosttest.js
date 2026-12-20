'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-hosttest-'));
process.env.TC_DATA_DIR = TMP;
process.env.DISCORD_TOKEN = 'test-token';
process.env.OWNER_ROLE_ID = '111111111111111111';
process.env.DEFAULT_LANG = 'ar';
process.env.PERSONALIZED_CARDS = 'false';

const sharp = require('sharp');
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

const files = new Map();
const log = { catboxUploads: 0, imgbbUploads: 0, deletes: [], catboxDeletes: [] };
const behave = { catboxFail: 0, catbox400: false, imgbbFail: 0 };
let seq = 0;
let base = '';

async function readForm(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return new Response(Buffer.concat(chunks), { headers: { 'content-type': req.headers['content-type'] || '' } }).formData();
}
const extOf = (name) => (name.includes('.') ? name.split('.').pop() : 'bin');

const srv = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {

    if (req.method === 'POST' && url.pathname === '/user/api.php') {
      const form = await readForm(req);
      if (form.get('reqtype') === 'deletefiles') {
        log.catboxDeletes.push({ user: form.get('userhash'), files: form.get('files') });
        for (const f of String(form.get('files')).split(' ')) files.delete(f.split('.')[0]);
        return res.writeHead(200).end('Files successfully deleted.');
      }
      if (behave.catbox400) return res.writeHead(200).end('Unsupported file type');
      if (behave.catboxFail > 0) {
        behave.catboxFail--;
        return res.writeHead(503).end('busy');
      }
      const f = form.get('fileToUpload');
      const id = `c${++seq}`;
      files.set(id, { buf: Buffer.from(await f.arrayBuffer()), type: f.type });
      log.catboxUploads++;
      return res.writeHead(200).end(`${base}/files/${id}.${extOf(f.name)}`);
    }

    if (req.method === 'POST' && url.pathname === '/1/upload') {
      if (url.searchParams.get('key') !== 'testkey') return res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ status_code: 400, error: { message: 'Invalid API v1 key.' } }));
      if (behave.imgbbFail > 0) {
        behave.imgbbFail--;
        return res.writeHead(502).end('bad gateway');
      }
      const form = await readForm(req);
      const f = form.get('image');
      const id = `i${++seq}`;
      files.set(id, { buf: Buffer.from(await f.arrayBuffer()), type: f.type });
      log.imgbbUploads++;
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: { id, url: `${base}/files/${id}.${extOf(f.name)}`, delete_url: `${base}/del/${id}` }, success: true, status: 200 }));
    }
    if (req.method === 'DELETE' && url.pathname.startsWith('/del/')) {
      const id = url.pathname.split('/')[2];
      log.deletes.push(id);
      files.delete(id);
      return res.writeHead(200).end('{}');
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/files/')) {
      const id = url.pathname.split('/')[2].split('.')[0];
      const f = files.get(id);
      if (!f || f.dead) return res.writeHead(404).end();
      res.writeHead(200, { 'content-type': f.type || 'application/octet-stream', 'content-length': f.buf.length });
      return req.method === 'HEAD' ? res.end() : res.end(f.buf);
    }
    return res.writeHead(404).end();
  } catch (e) {
    return res.writeHead(500).end(String(e));
  }
});
class Fake {
  constructor(over = {}) {
    this.calls = [];
    this.user = { id: '900000000000000001', username: 'tester', globalName: 'Tester', send: async () => ({}) };
    this.customId = over.customId;
    this.commandName = over.commandName;
    this.kind = over.kind;
    this.member = { displayName: 'Tester', roles: { cache: { has: (k) => over.owner && k === process.env.OWNER_ROLE_ID } } };
    this.client = over.client;
    this._opts = over.options || {};
    this.failFirstEdit = over.failFirstEdit;
    this.options = {
      getString: (k) => this._opts[k] ?? null,
      getBoolean: (k) => this._opts[k] ?? null,
      getInteger: (k) => this._opts[k] ?? null,
      getAttachment: (k) => this._opts[k] ?? null,
      getUser: (k) => this._opts[k] ?? null,
      getMember: () => null,
      getSubcommand: () => this._opts.__sub,
    };
  }
  isChatInputCommand() { return this.kind === 'cmd'; }
  isButton() { return this.kind === 'btn'; }
  isStringSelectMenu() { return false; }
  isModalSubmit() { return false; }
  isRepliable() { return true; }
  inGuild() { return true; }
  rec(type, o) { this.calls.push({ type, o }); return Promise.resolve({}); }
  reply(o) { return this.rec('reply', o); }
  update(o) { return this.rec('update', o); }
  deferUpdate() { return this.rec('deferUpdate'); }
  deferReply(o) { this.deferred = true; return this.rec('deferReply', o); }
  editReply(o) {
    if (this.failFirstEdit && !this._failed) {
      this._failed = true;
      const e = new Error('Invalid Form Body');
      e.code = 50035;
      return Promise.reject(e);
    }
    return this.rec('editReply', o);
  }
  followUp(o) { return this.rec('followUp', o); }
  last(type) { return [...this.calls].reverse().find((c) => !type || c.type === type); }
}

const jsonOf = (payload) => JSON.stringify(payload.components.map((c) => c.toJSON()));
const hostUrls = (payload) => jsonOf(payload).match(/http:\/\/127\.0\.0\.1:\d+\/files\/[^"]+/g) || [];

(async () => {
  const t0 = Date.now();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${srv.address().port}`;
  process.env.CATBOX_API_URL = `${base}/user/api.php`;
  process.env.IMGBB_API_URL = `${base}/1/upload`;
  process.env.IMGBB_API_KEY = 'testkey';
  process.env.HOST_PROVIDERS = 'catbox';

  const config = require('../src/config');
  const db = require('../src/db/database');
  const cats = require('../src/data/categories');
  db.setSetting('publish', {
    mode: 'channels',
    categoryId: 'test-category',
    panelChannelId: null,
    rooms: Object.fromEntries(cats.ALL.map((cat) => [cat.key, 'test-room'])),
    forums: {},
    setupComplete: true,
  });
  const items = require('../src/services/items');
  const host = require('../src/services/host');
  const assets = require('../src/services/assets');
  const storage = require('../src/services/storage');
  const images = require('../src/render/images');
  const fp = require('../src/render/fingerprint');
  const { optimize } = require('../src/render/optimize');
  const { initFonts } = require('../src/render/fonts');
  initFonts();

  const noise = (w, h) => sharp({ create: { width: w, height: h, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 60 } } });
  const mkProfile = async (cat, name, h = 200, extra = {}) =>
    items.createProfile({ category: cat, avatar: { buffer: await samples.avatar(h), name: 'a.png' }, banner: extra.nobanner ? null : { buffer: await samples.banner(h), name: 'b.png' }, name, username: name.toLowerCase(), creditId: '5', uploaderId: '9', force: !!extra.force });
  const mkWall = async (cat, w, h, fn = 'scenic', seed = 30) =>
    items.createWallpaper({ category: cat, image: { buffer: await samples[fn](w, h, seed), name: 'w.png' }, name: 'Owner', username: 'owner', creditId: '5', uploaderId: '9' });

  section('الضاغط الذكي: أي صيغة تدخل وتخرج أصغر وبجودة');
  const run = async (buf, role) => optimize(buf, await images.inspect(buf), role);
  let r = await run(await samples.scenic(3840, 2160, 20), 'wallpaper');
  check('خلفية 4K PNG → JPEG أصغر بكثير', r.ext === 'jpg' && r.after < r.before * 0.5 && r.width === 3840);
  r = await run(await samples.neon(7680, 4320), 'wallpaper');
  check('خلفية 8K تُصغَّر إلى 3840', Math.max(r.width, r.height) === config.wallpaperMaxPx);
  r = await run(await noise(2600, 2600).png().toBuffer(), 'wallpaper');
  check('أسوأ حالة (ضوضاء 19MB) تدخل الحد', r.after <= config.maxFileBytes && r.after < 6 * 1048576 && r.changed);
  r = await run(await noise(2000, 2000).png().toBuffer(), 'avatar');
  check('صورة شخصية ضخمة → ≤ 1024 و ≤ 1MB', Math.max(r.width, r.height) <= 1024 && r.after <= 1048576);
  r = await run(await sharp({ create: { width: 500, height: 500, channels: 4, background: { r: 255, g: 0, b: 128, alpha: 0.4 } } }).png().toBuffer(), 'avatar');
  check('PNG شفاف يبقى شفافاً', ['png', 'webp'].includes(r.ext) && (await sharp(r.buffer).metadata()).hasAlpha);
  const small = await sharp(await samples.avatar(40)).jpeg({ quality: 70 }).toBuffer();
  r = await run(small, 'avatar');
  const smallMeta = await sharp(r.buffer).metadata();
  check('الصورة الصغيرة تحافظ على أبعادها وبيانات الحقوق', r.metadataAdded && smallMeta.width === 800 && smallMeta.height === 800);
  for (const [label, buf, ok] of [
    ['WebP', await sharp(await samples.avatar(10)).webp({ quality: 95 }).toBuffer(), (x) => x.after > 0],
    ['AVIF', await sharp(await samples.avatar(90)).avif({ quality: 60, effort: 1 }).toBuffer(), (x) => x.after > 0],
    ['TIFF', await sharp(await samples.avatar(150)).tiff().toBuffer(), (x) => x.ext === 'jpg' && x.changed],
    ['CMYK JPEG', await sharp({ create: { width: 300, height: 300, channels: 3, background: '#3b82f6' } }).toColourspace('cmyk').jpeg().toBuffer(), (x) => x.ext === 'jpg'],
  ]) {
    let res = null;
    try {
      res = await run(buf, 'avatar');
    } catch {
    }
    check(`صيغة ${label} مقبولة`, !!res && ok(res));
  }
  r = await run(await sharp({ create: { width: 500, height: 300, channels: 3, background: '#06b6d4' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer(), 'avatar');
  check('اتجاه EXIF يُطبَّق (300×500)', r.width === 300 && r.height === 500);
  const gifSmall = await samples.animatedAvatar(200);
  r = await run(gifSmall, 'avatar');
  check('GIF صغير يبقى GIF متحركاً بدون تغيير', r.ext === 'gif' && r.animated && r.buffer.equals(gifSmall));
  const heavyFrames = await Promise.all(Array.from({ length: 10 }, (_, i) => sharp({ create: { width: 600, height: 600, channels: 3, noise: { type: 'gaussian', mean: 70 + i * 6, sigma: 50 } } }).png().toBuffer()));
  const heavyGif = await sharp(heavyFrames, { join: { animated: true } }).gif({ delay: Array(10).fill(70), loop: 0, effort: 1 }).toBuffer();
  r = await run(heavyGif, 'avatar');
  const hm = await sharp(r.buffer, { animated: true }).metadata();
  check(`GIF ثقيل (${(heavyGif.length / 1048576).toFixed(1)}MB) يُصغَّر ويبقى متحركاً`, r.after <= 1.5 * 1048576 && r.animated && (hm.pages || 1) === 10);

  section('مزوّدو الاستضافة: رفع، إعادة محاولة، تبديل، نسخة ثانية، حذف');
  const png = await samples.avatar(60);
  let up = await host.upload({ name: 'x.png', buffer: png });
  check('Catbox: رابط مباشر والملف يصل كما هو', up.length === 1 && up[0].p === 'catbox' && up[0].u.startsWith(base) && (await host.download(up)).equals(png));
  check('Catbox: نوع الملف يُرسل صحيحاً', files.get(up[0].u.split('/').pop().split('.')[0]).type === 'image/png');
  check('الرفع المجهول لا يملك مرجع حذف', up[0].d === undefined);

  config.hostProviders = ['imgbb', 'catbox'];
  up = await host.upload({ name: 'y.png', buffer: png });
  check('ImgBB: يرجع رابطاً ورابط حذف', up[0].p === 'imgbb' && up[0].u.includes('/files/i') && up[0].d.includes('/del/'));

  behave.imgbbFail = 2;
  const before502 = log.imgbbUploads;
  up = await host.upload({ name: 'z.png', buffer: png });
  check('خطأ مؤقت (502) → إعادة محاولة ونجاح على نفس المزوّد', up[0].p === 'imgbb' && log.imgbbUploads === before502 + 1);

  const savedKey = config.imgbbKey;
  config.imgbbKey = 'wrong-key';
  const catBefore = log.catboxUploads;
  up = await host.upload({ name: 'w.png', buffer: png });
  check('رفض دائم من الأول → يكمل على المزوّد الثاني', up[0].p === 'catbox' && log.catboxUploads === catBefore + 1);
  config.imgbbKey = savedKey;

  behave.catbox400 = true;
  config.hostProviders = ['catbox'];
  const allFail = await host.upload({ name: 'q.png', buffer: png }).then(() => null, (e) => e);
  check('فشل كل المزوّدين → HostError(UPLOAD_FAILED)', allFail instanceof host.HostError && allFail.code === 'UPLOAD_FAILED');
  behave.catbox400 = false;

  config.hostProviders = ['imgbb', 'catbox'];
  config.hostMirror = true;
  up = await host.upload({ name: 'm.png', buffer: png });
  check('HOST_MIRROR: نسختان على مزوّدين مختلفين', up.length === 2 && up[0].p !== up[1].p);
  files.get(up[0].u.split('/').pop().split('.')[0]).dead = true;
  check('الرابط الأول ميت → التحميل من النسخة الثانية', (await host.download(up)).equals(png));
  files.get(up[1].u.split('/').pop().split('.')[0]).dead = true;
  const dead = await host.download(up).then(() => null, (e) => e);
  check('كل الروابط ميتة → HostError(DEAD)', dead instanceof host.HostError && dead.code === 'DEAD');
  config.hostMirror = false;
  check('alive: true / false / null', (await host.alive((await host.upload({ name: 'a.png', buffer: png }))[0].u)) === true && (await host.alive(up[0].u)) === false && (await host.alive('http://127.0.0.1:1/x')) === null);

  const ibb = await host.upload({ name: 'd.png', buffer: png });
  await host.remove(ibb);
  check('حذف ImgBB عبر رابط الحذف', log.deletes.includes(ibb[0].d.split('/').pop()));
  config.hostProviders = ['catbox'];
  config.catboxUserhash = 'abc123hash';
  const owned = await host.upload({ name: 'o.png', buffer: png });
  check('Catbox مع userhash: يحفظ مرجع الحذف', owned[0].d === owned[0].u.split('/').pop());
  await host.remove(owned);
  check('حذف Catbox يرسل userhash واسم الملف', log.catboxDeletes.some((d) => d.user === 'abc123hash' && d.files === owned[0].d));
  config.catboxUserhash = '';

  section('رفع جديد: يُحفظ كروابط وليس على القرص');
  const p1 = await mkProfile('girls', 'Lina', 300);
  const w1 = await mkWall('mobile', 1290, 2796);
  const w2 = await mkWall('ps', 2560, 1440, 'neon', 77);
  const matching = await items.createProfile({
    category: 'matching', avatar: { buffer: await samples.avatar(200), name: 'a.png' }, banner: { buffer: await samples.banner(200), name: 'b.png' },
    avatar2: { buffer: await samples.avatar(40), name: 'a2.png' }, banner2: null, name: 'Duo', username: 'duo', uploaderId: '9',
  });
  for (const [label, it] of [['بروفايل', p1.item], ['خلفية جوال', w1.item], ['خلفية PS', w2.item], ['ماتشينج', matching.item]]) {
    const rels = [...(it.files.cards || []), ...it.files.originals.map((o) => o.file)];
    check(`${label}: كل ملفاته روابط بدون مجلد محلي`, !!it.files.remote && rels.every((rel) => it.files.remote[rel]?.[0]?.u?.startsWith(base)) && !fs.existsSync(storage.itemDir(it.id)));
  }
  check('بصمة التكرار محفوظة', /^[0-9a-f]{40}$/.test(p1.item.files.dh) && /^[0-9a-f]{40}$/.test(w1.item.files.dh));
  check('أبعاد الخلفية المخزّنة', w1.item.width === 1290 && w1.item.height === 2796);
  check('مجلد items على القرص فارغ تماماً', fs.readdirSync(config.ITEMS_DIR).length === 0);
  check('الملفات تُقرأ من الرابط', (await assets.read(p1.item, p1.item.files.parts[0].avatar)).length > 1000);
  check('تحذير التوفير يُرجع بيانات صحيحة', [p1, w1, w2].every((x) => x.warnings.every((w) => !w.vars || Object.keys(w.vars).length)));

  section('كشف التكرار ببصمة الصورة');
  const dupPlain = await mkWall('mobile', 1290, 2796).then(() => null, (e) => e);
  check('نفس الخلفية مرة ثانية → مرفوضة مع رقم الأصل', dupPlain instanceof items.UploadError && dupPlain.key === 'upload.err.duplicate' && dupPlain.vars.id === w1.item.id);
  const resized = await sharp(await samples.scenic(1290, 2796, 30)).resize(500).jpeg({ quality: 60 }).toBuffer();
  const dupResized = await items.createWallpaper({ category: 'mobile', image: { buffer: resized, name: 'small.jpg' }, name: 'x', username: 'x', uploaderId: '9' }).then(() => null, (e) => e);
  check('نفس الصورة بحجم/صيغة/جودة أخرى → تُكتشف', dupResized instanceof items.UploadError && dupResized.vars.id === w1.item.id);
  const different = await mkWall('mobile', 1290, 2796, 'scenic', 200).then((x) => x, (e) => e);
  check('صورة مختلفة تُرفع بشكل طبيعي', !!different.item);
  const forced = await items.createWallpaper({ category: 'mobile', image: { buffer: await samples.scenic(1290, 2796, 30), name: 'w.png' }, name: 'x', username: 'x', uploaderId: '9', force: true });
  check('force يتجاوز التكرار', !!forced.item && forced.item.id !== w1.item.id);
  const dupProfile = await mkProfile('girls', 'Lina2', 300).then(() => null, (e) => e);
  check('نفس البروفايل مرة ثانية → مرفوض', dupProfile instanceof items.UploadError && dupProfile.vars.id === p1.item.id);
  const flatA = await sharp({ create: { width: 800, height: 800, channels: 3, background: '#112233' } }).png().toBuffer();
  const flatB = await sharp({ create: { width: 800, height: 800, channels: 3, background: '#ccddee' } }).png().toBuffer();
  const fa = await items.createWallpaper({ category: 'pc', image: { buffer: flatA, name: 'a.png' }, name: 'x', username: 'x', uploaderId: '9' });
  const fb = await items.createWallpaper({ category: 'pc', image: { buffer: flatB, name: 'b.png' }, name: 'x', username: 'x', uploaderId: '9' }).then((x) => x, (e) => e);
  check('صور سادة (لون واحد) لا تُعتبر تكراراً لبعضها', !!fa.item && !!fb.item);
  check('مسافة البصمة: نفس الصورة 0 ومختلفة كبيرة', fp.distance(p1.item.files.dh, p1.item.files.dh) === 0 && fp.distance(p1.item.files.dh, w1.item.files.dh) > 10);

  section('العرض بالرابط المباشر (بدون رفع) + أزرار التنزيل والخاص');
  const { buildBrowse } = require('../src/ui/browse');
  const { buildPublished, sendPublished } = require('../src/ui/published');
  const { buildDownloadMessages } = require('../src/ui/download');
  const direct = require('../src/ui/direct');
  const viewer = { id: '1', name: 'Viewer ✨', username: 'viewer' };
  const wb = await buildBrowse(w1.item, cats.resolveScope('mobile', '1'), viewer);
  check('خلفية: لا مرفقات والصورة برابط الاستضافة', wb.files.length === 0 && hostUrls(wb).length === 1);
  check('الأزرار موجودة: تحميل + للخاص + مفضلة', ['b:d:', 'b:m:', 'b:f:'].every((k) => jsonOf(wb).includes(k)));
  const wbOff = await buildBrowse(w1.item, cats.resolveScope('mobile', '1'), viewer, { links: false });
  check('links:false → المعاينة تُرفع كمرفق', wbOff.files.length === 1 && hostUrls(wbOff).length === 0);
  config.personalizedCards = true;
  const pb = await buildBrowse(p1.item, cats.resolveScope('girls', '1'), viewer);
  check('بروفايل: بطاقة باسم المتصفح تُرسم وتُرفع كمرفق', pb.files.length === 1 && hostUrls(pb).length === 0);
  config.personalizedCards = false;
  const pbUrl = await buildBrowse(p1.item, cats.resolveScope('girls', '1'), viewer);
  check('PERSONALIZED_CARDS=false → البطاقة المحفوظة برابطها', pbUrl.files.length === 0 && hostUrls(pbUrl).length === 1);
  config.personalizedCards = true;

  const pub = await buildPublished(p1.item);
  check('المنشور في الروم: الصورة برابطها بدون مرفق', pub.files.length === 0 && hostUrls(pub).length === 1);
  check('المنشور: زر مستقل لكل ملف أصلي', ['pub:dl:', 'تنزيل الأفاتار', 'تنزيل البنر'].every((k) => jsonOf(pub).includes(k)));
  const dl = await buildDownloadMessages(matching.item);
  const dlJson = jsonOf(dl[0]);
  check('التنزيل: ملفات الأصل كاملة كمرفقات', dl.length === 1 && dl[0].files.length === 3);
  check('التنزيل: أزرار روابط مباشرة لكل ملف', (dlJson.match(/"style":5/g) || []).length === 3 && hostUrls(dl[0]).length === 3);
  check('روابط تنزيل الماتشينج تميّز الولد والبنت والبنر المشترك', dlJson.includes('رابط أفاتار الولد') && dlJson.includes('رابط أفاتار البنت') && dlJson.includes('رابط البنر'));
  const matchingPublished = await buildPublished(matching.item);
  check('منشور الماتشينج يعرض صورة مركبة واحدة', matchingPublished.files.length === 0 && hostUrls(matchingPublished).length === 1);
  check('أزرار المنشور تسمي صور الولد والبنت والبنر', ['تنزيل أفاتار الولد', 'تنزيل أفاتار البنت', 'تنزيل البنر'].every((label) => jsonOf(matchingPublished).includes(label)));

  const sent = [];
  const chan = (failFirst) => {
    let n = 0;
    return { send: async (p) => { if (failFirst && n++ === 0) throw Object.assign(new Error('Invalid Form Body'), { code: 50035 }); sent.push(p); return { id: 'm1' }; } };
  };
  await sendPublished(chan(false), w2.item);
  check('sendPublished: برابط مباشر', sent[0].files.length === 0);
  await sendPublished(chan(true), w2.item);
  check('رفض ديسكورد للروابط → إعادة الإرسال بالمرفقات تلقائياً', sent[1].files.length === 1 && !direct.enabled());
  direct.pause(0);
  let forumPost;
  const forum = {
    type: require('discord.js').ChannelType.GuildForum,
    threads: { create: async (options) => (forumPost = options, { id: 'forum-post', isThread: () => true }) },
  };
  await sendPublished(forum, p1.item);
  check('وضع المنتديات ينشر كل عنصر كمنشور مستقل', forumPost.name.startsWith('〆﹕↬') && forumPost.message.components.length === 1 && JSON.stringify(forumPost.message.components.map((component) => component.toJSON())).includes('pub:dl:'));
  const { publishItem, removePosts } = require('../src/services/publisher');
  const oldPublish = db.getSetting('publish', null);
  let forumThreadDeleted = false;
  const textRoom = {
    id: 'publisher-text-room',
    type: require('discord.js').ChannelType.GuildText,
    isTextBased: () => true,
    send: async (payload) => (forumPost = payload, { id: 'text-message', isThread: () => false }),
  };
  db.setSetting('publish', { mode: 'channels', rooms: { girls: 'publisher-text-room' } });
  const textPublished = await publishItem({ channels: { fetch: async () => textRoom } }, p1.item);
  check('وضع الرومات ينشر العنصر في روم قسمه فقط', textPublished.ok && textPublished.channel.id === 'publisher-text-room', JSON.stringify(textPublished));
  const publisherForum = {
    ...forum,
    isTextBased: () => true,
    threads: { create: async (options) => (forumPost = options, { id: 'publisher-forum-thread', isThread: () => true }) },
  };
  db.setSetting('publish', { mode: 'forum', rooms: { girls: 'publisher-forum' } });
  const publishedPost = await publishItem({ channels: { fetch: async () => publisherForum } }, p1.item);
  check('النشر يوجه العنصر إلى منتدى قسمه', publishedPost.ok && publishedPost.channel.id === 'publisher-forum-thread');
  await removePosts({ channels: { fetch: async () => ({ isTextBased: () => true, isThread: () => true, delete: async () => { forumThreadDeleted = true; } }) } }, p1.item.id);
  check('حذف العنصر يحذف منشور المنتدى', forumThreadDeleted);
  db.setSetting('publish', oldPublish);

  const events = require('../src/events/interactionCreate');
  const failing = new Fake({ kind: 'btn', customId: `b:n:mobile:${w1.item.id}`, failFirstEdit: true });
  await events.execute(failing);
  check('التصفح: رفض الروابط → رجوع تلقائي لرفع الملف', !!failing.last('editReply') && failing.last('editReply').o.files?.length >= 1 && !direct.enabled());
  direct.pause(0);
  config.directLinks = false;
  check('DIRECT_LINKS=false → كله مرفقات', (await buildPublished(w2.item)).files.length === 1);
  config.directLinks = true;

  section('رابط ميت على الاستضافة');
  const victim = (await mkWall('pc', 1600, 900, 'scenic', 123)).item;
  const vFile = victim.files.originals[0].file;
  const vPrev = victim.files.cards[0];
  for (const rel of [vFile, vPrev]) files.get(victim.files.remote[rel][0].u.split('/').pop().split('.')[0]).dead = true;
  assets.dropCache(victim.id);
  const gone = await assets.read(victim, vFile).then(() => null, (e) => e);
  check('تحميل ملف ميت يرمي HostError(DEAD)', gone instanceof host.HostError && gone.code === 'DEAD');
  const other = db.getItem(fa.item.id);
  const brk = new Fake({ kind: 'btn', customId: `b:p:pc:${other.id}` });
  await events.execute(brk);
  check('التصفح لا ينهار على رابط ميت', !!brk.last('editReply') || !!brk.last('update'));
  const dlDead = new Fake({ kind: 'btn', customId: `b:d:pc:${victim.id}` });
  await events.execute(dlDead);
  check('تنزيل عنصر ميت: رسالة لطيفة بدل الكراش', !!dlDead.last('editReply') || !!dlDead.last('reply'));

  section('إعادة الرسم والحذف على الاستضافة');
  const oldPreview = w2.item.files.remote[w2.item.files.cards[0]][0].u;
  check('إعادة رسم خلفية مستضافة', await items.rebuildItem(w2.item.id));
  const w2b = db.getItem(w2.item.id);
  check('رابط المعاينة الجديد يعمل والأصل لم يُلمس', w2b.files.remote[w2b.files.cards[0]][0].u !== oldPreview && (await assets.read(w2b, w2b.files.cards[0])).length > 1000 && w2b.files.remote['wallpaper.jpg'][0].u === w2.item.files.remote['wallpaper.jpg'][0].u);
  check('إعادة رسم بروفايل وماتشينج', (await items.rebuildItem(p1.item.id)) && (await items.rebuildItem(matching.item.id)));
  config.hostProviders = ['imgbb'];
  const del1 = await mkWall('mobile', 900, 1600, 'scenic', 300);
  const delRemote = Object.values(del1.item.files.remote).flat();
  await items.removeItem({ channels: { fetch: async () => null } }, del1.item.id);
  check('حذف العنصر يحذف ملفاته من الاستضافة (ImgBB)', !db.getItem(del1.item.id) && delRemote.every((e) => log.deletes.includes(e.d.split('/').pop())));
  config.hostProviders = ['catbox'];

  section('فشل الاستضافة أثناء الرفع → حفظ محلي ثم نقل تلقائي');
  behave.catbox400 = true;
  const fb2 = await mkProfile('boys', 'Fallback', 150, { force: true });
  behave.catbox400 = false;
  check('الرفع نجح محلياً مع تحذير', !fb2.item.files.remote && fs.existsSync(storage.itemDir(fb2.item.id)) && fb2.warnings.some((w) => w.key === 'upload.localfallback'));
  const rawPng = await samples.scenic(2560, 1440, 222);
  const oldId = db.insertItem({ kind: 'wallpaper', category: 'pc', name: 'Old', username: 'old', uploaderId: '9', width: 2560, height: 1440 });
  storage.ensureItemDir(oldId);
  storage.writeItemFile(oldId, 'wallpaper.png', rawPng);
  storage.writeItemFile(oldId, 'preview.webp', await sharp(rawPng).resize(800).webp().toBuffer());
  db.setItemFiles(oldId, { v: 1, cards: ['preview.webp'], originals: [{ role: 'wallpaper', file: 'wallpaper.png' }] });
  const migrate = require('../src/services/migrate');
  check('النقل يرى العناصر المحلية', migrate.pending().length === 2);
  const mig = await migrate.migrateAll({ pauseMs: 0 });
  check('النقل: نجح 2 / فشل 0', mig.ok === 2 && mig.failed === 0, JSON.stringify(mig));
  const mOld = db.getItem(oldId);
  check('النقل: PNG الخام صار JPEG أصغر على الرابط', mOld.files.originals[0].file === 'wallpaper.jpg' && mOld.files.opt.after < mOld.files.opt.before * 0.5 && !fs.existsSync(storage.itemDir(oldId)));
  check('النقل: البصمة تُضاف للقديم وملفاته تُقرأ', /^[0-9a-f]{40}$/.test(mOld.files.dh) && (await assets.read(mOld, 'wallpaper.jpg')).length > 1000);
  const mFb = db.getItem(fb2.item.id);
  check('النقل: parts محدّثة وصيغ الملفات صحيحة', mFb.files.parts[0].avatar.endsWith('.jpg') && (await assets.read(mFb, mFb.files.parts[0].avatar)).length > 100);

  section('أوامر /bulk و /upload');
  const wallPng = await samples.scenic(1920, 1080, 330);
  const avPng = await samples.avatar(120);
  const avPng2 = await samples.avatar(30);
  const odd = http.createServer((req, res) => {
    const b = { '/a.png': avPng, '/a2.png': avPng2, '/w.png': wallPng, '/w2.png': await0(wallPng) }[req.url];
    if (!b) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'image/png' }).end(b);
  });
  function await0(b) { return b; }
  await new Promise((r) => odd.listen(0, '127.0.0.1', r));
  const src = `http://127.0.0.1:${odd.address().port}`;
  const att = (p, name) => ({ url: `${src}${p}`, name, size: 1000, contentType: 'image/png' });
  const client = { channels: { fetch: async () => null }, ws: { ping: 1 } };
  const owner = (options, commandName) => new Fake({ kind: 'cmd', commandName, owner: true, client, options });

  const countPc = db.categoryCounts().pc || 0;
  let c = owner({ __sub: 'wallpapers', category: 'pc', image1: att('/w.png', '1.png'), image2: att('/w.png', '2-dup.png'), image3: att('/a.png', '3.png'), image4: { url: `${src}/missing`, name: 'bad.png', size: 10, contentType: 'image/png' } }, 'bulk');
  await events.execute(c);
  const bulkText = JSON.stringify(c.last('editReply').o.components[0].toJSON());
  check('/bulk: يرفع الجديد ويتخطى المكرر ويبلّغ عن الفاشل', (db.categoryCounts().pc || 0) === countPc + 2 && bulkText.includes('2-dup.png') && bulkText.includes('bad.png') && bulkText.includes('تعذّر 2'), bulkText.slice(0, 300));
  c = owner({ __sub: 'wallpapers', category: 'pc', image1: att('/w.png', 'again.png') }, 'bulk');
  await events.execute(c);
  check('/bulk يمنع تكرار الصورة', JSON.stringify(c.last('editReply').o.components[0].toJSON()).includes('مرفوعة مسبقاً'));
  c = owner({ __sub: 'profiles', category: 'boys', image1: att('/a2.png', 'x.png') }, 'bulk');
  await events.execute(c);
  check('/bulk بروفايلات (بنر تلقائي)', JSON.stringify(c.last('editReply').o.components[0].toJSON()).includes('**1** من 1'));
  c = owner({ __sub: 'profiles', category: 'matching', image1: att('/a.png', 'x.png') }, 'bulk');
  await events.execute(c);
  check('/bulk لا يقبل ماتشينج من مسار البروفايلات', !!c.last('editReply'));
  const cmdJson = require('../src/commands').list.map((x) => x.data.toJSON());
  check('كل الأوامر صالحة وأوامر الصيانة محذوفة', cmdJson.every((j) => (j.options || []).length <= 25) &&
    cmdJson.length === 7 && ['host', 'autopost', 'logo', 'rebuild', 'panel'].every((name) => !cmdJson.some((j) => j.name === name)) &&
    cmdJson.some((j) => j.name === 'edit') && cmdJson.some((j) => j.name === 'category'));

  c = owner({ __sub: 'wallpaper', category: 'pc', image: att('/w.png', 'big.png'), name: 'Large Wallpaper' }, 'upload');
  await events.execute(c);
  check('/upload مكرر: رسالة بالرقم السابق', JSON.stringify(c.last('editReply').o.components[0].toJSON()).includes('مرفوعة مسبقاً'));
  const uploadOptions = require('../src/commands/upload').data.toJSON().options;
  const uploadSubcommands = Object.fromEntries(uploadOptions.map((option) => [option.name, option.options]));
  check('/upload الحقول مطابقة لنوع الرفع', uploadSubcommands.wallpaper.map((o) => o.name).join(',') === 'category,image,name' &&
    uploadSubcommands.profile.map((o) => o.name).join(',') === 'category,avatar,name,banner' &&
    uploadSubcommands.matching.map((o) => o.name).join(',') === 'boy_avatar,girl_avatar,banner,name');
  check('/upload يفرض الاسم لكل نوع', ['wallpaper', 'profile', 'matching'].every((subcommand) => uploadSubcommands[subcommand].find((option) => option.name === 'name')?.required));
  odd.close();

section('الذاكرة المؤقتة');
  const info = assets.cacheInfo();
  check('كاش الأصول ضمن الحد', info.bytes <= config.assetCacheBytes);
  console.log(`   كاش الأصول: ${info.entries} ملف / ${(info.bytes / 1024).toFixed(0)}KB  ·  ملفات على الاستضافة الوهمية: ${files.size}`);

  srv.close();
  console.log(`\n══════════ النتيجة: ${pass} نجح  /  ${fail} فشل  (${((Date.now() - t0) / 1000).toFixed(1)}s) ══════════`);
  if (fail) console.log('الإخفاقات:\n - ' + failures.join('\n - '));
  db.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('كراش في الاختبار:', e);
  process.exit(2);
});
