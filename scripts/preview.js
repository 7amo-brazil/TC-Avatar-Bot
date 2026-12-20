'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
process.env.DISCORD_TOKEN ||= 'preview';
process.env.OWNER_ROLE_ID ||= '111111111111111111';
process.env.TC_DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'tc-preview-'));

const samples = require('./lib/samples');
const { renderProfileCard } = require('../src/render/profileCard');
const { renderWallpaperPreview } = require('../src/render/wallpaperPreview');

const OUT = path.join(__dirname, '..', 'previews');
fs.mkdirSync(OUT, { recursive: true });

const save = (name, r) => {
  fs.writeFileSync(path.join(OUT, `${name}.${r.ext}`), r.buffer);
  console.log(`${name}.${r.ext}`.padEnd(26), (r.buffer.length / 1024).toFixed(0).padStart(6) + ' KB');
};

(async () => {
  const t0 = Date.now();
  const names = [
    ['7amo(🇧🇷🇧🇷 اَلْبِرَازِيلِيّ)', '7am.o'],
    ['𝓐𝓵𝓮𝔁 ★ ꜱᴛʏʟɪꜱʜ ツ', 'alex_style'],
    ['محمد الفاخر 👑🇪🇬', 'mohamed.f'],
    ['اسم طويل جداً جداً جداً جداً جداً جداً يتجاوز العرض 😎🔥', 'very.long.username.that.goes.on'],
  ];
  for (let i = 0; i < names.length; i++) {
    save(`profile-${i + 1}`, await renderProfileCard({ avatar: await samples.avatar(280 + i * 40), banner: i % 2 === 0 ? await samples.banner(260 + i * 30) : null, name: names[i][0], username: names[i][1] }));
  }
  save('profile-gif', await renderProfileCard({ avatar: await samples.animatedAvatar(300), banner: await samples.animatedBanner(260), name: 'Animated ✨', username: 'gif.user' }));

  save('wall-pc', await renderWallpaperPreview(await samples.scenic(2560, 1440, 20), 'pc'));
  save('wall-mobile', await renderWallpaperPreview(await samples.scenic(1290, 2796, 330), 'mobile'));
  save('wall-ps', await renderWallpaperPreview(await samples.neon(2560, 1440), 'ps'));
  save('wall-pc-gif', await renderWallpaperPreview(await samples.animatedWallpaper(960, 540), 'pc'));
  console.log('تم في', ((Date.now() - t0) / 1000).toFixed(1), 's →', OUT);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
