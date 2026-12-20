'use strict';

const make = (key, kind, ar, en, icon, extra = {}) => ({
  key,
  kind,
  ar,
  en,
  icon,
  room: '',
  ...extra,
});

const PROFILE = [
  make('boys', 'profile', 'أولاد', 'Boys', 'boys'),
  make('girls', 'profile', 'بنات', 'Girls', 'girls'),
  make('movies', 'profile', 'أفلام ومسلسلات', 'Movies', 'movies'),
  make('celebs', 'profile', 'مشاهير', 'Celebs', 'celebs'),
  make('matching', 'profile', 'ماتشينج', 'Matching', 'matching'),
  make('anime_boys', 'profile', 'أنمي أولاد', 'Anime-Boys', 'anime_boys'),
  make('anime_girls', 'profile', 'أنمي بنات', 'Anime-Girls', 'anime_girls'),
];

const WALLPAPER = [
  make('pc', 'wallpaper', 'خلفيات بي سي', 'PC', 'pc', { device: 'pc' }),
  make('mobile', 'wallpaper', 'خلفيات جوال', 'Mobile', 'mobile', { device: 'mobile' }),
  make('ps', 'wallpaper', 'خلفيات بلايستيشن', 'PlayStation', 'ps', { device: 'ps' }),
];

const ALL = [...PROFILE, ...WALLPAPER];
const byKey = new Map(ALL.map((category) => [category.key, category]));

const FAV_SCOPES = [
  {
    key: 'fav-profile',
    ar: 'كل البروفايلات',
    en: 'All Profiles',
    icon: 'profile',
    cats: PROFILE.map((category) => category.key),
    kind: 'profile',
  },
  {
    key: 'fav-pc',
    ar: 'خلفيات الكمبيوتر',
    en: 'PC Wallpapers',
    icon: 'pc',
    cats: ['pc'],
    kind: 'wallpaper',
  },
  {
    key: 'fav-mobile',
    ar: 'خلفيات الجوال',
    en: 'Mobile Wallpapers',
    icon: 'mobile',
    cats: ['mobile'],
    kind: 'wallpaper',
  },
  {
    key: 'fav-ps',
    ar: 'خلفيات البلايستيشن',
    en: 'PlayStation Wallpapers',
    icon: 'ps',
    cats: ['ps'],
    kind: 'wallpaper',
  },
];

function roomName(category) {
  const en = String(category.en || category.key).trim();
  const ar = String(category.ar || category.key).trim();
  return `〆﹕↬${en}・${ar}`.slice(0, 100);
}

for (const category of ALL) category.room = roomName(category);

function getCategory(key) {
  return byKey.get(key) || null;
}

function renameCategory(key, names) {
  const category = getCategory(key);
  if (!category || !names) return null;
  category.ar = String(names.ar || category.ar).trim();
  category.en = String(names.en || category.en).trim();
  category.room = roomName(category);
  return category;
}

function applyNameOverrides(overrides = {}) {
  for (const [key, names] of Object.entries(overrides || {})) {
    if (getCategory(key) && names) renameCategory(key, names);
  }
}

function resolveScope(key, userId) {
  const category = getCategory(key);
  if (category) {
    return {
      key: category.key,
      cats: [category.key],
      fav: false,
      userId: String(userId),
      kind: category.kind,
      meta: category,
    };
  }

  const favorite = FAV_SCOPES.find((scope) => scope.key === key);
  if (!favorite) return null;
  return {
    key: favorite.key,
    cats: [...favorite.cats],
    fav: true,
    userId: String(userId),
    kind: favorite.kind,
    meta: favorite,
  };
}

module.exports = {
  PROFILE,
  WALLPAPER,
  ALL,
  FAV_SCOPES,
  getCategory,
  roomName,
  renameCategory,
  applyNameOverrides,
  resolveScope,
};
