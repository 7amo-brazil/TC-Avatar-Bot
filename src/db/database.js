'use strict';
const Database = require('better-sqlite3');
const config = require('../config');
const categories = require('../data/categories');

const db = new Database(config.DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    kind        TEXT    NOT NULL CHECK (kind IN ('profile','wallpaper')),
    category    TEXT    NOT NULL,
    name        TEXT    NOT NULL DEFAULT '',
    username    TEXT    NOT NULL DEFAULT '',
    credit_id   TEXT,
    uploader_id TEXT    NOT NULL,
    files       TEXT    NOT NULL DEFAULT '{}',
    width       INTEGER,
    height      INTEGER,
    downloads   INTEGER NOT NULL DEFAULT 0,
    created_at  INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_items_category ON items (category, id DESC);

  CREATE TABLE IF NOT EXISTS favorites (
    user_id    TEXT    NOT NULL,
    item_id    INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, item_id)
  );
  CREATE INDEX IF NOT EXISTS idx_fav_item ON favorites (item_id);

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS posts (
    item_id    INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    channel_id TEXT    NOT NULL,
    message_id TEXT    NOT NULL,
    PRIMARY KEY (item_id, message_id)
  );
`);

const cache = new Map();
const stmt = (sql) => {
  let s = cache.get(sql);
  if (!s) {
    s = db.prepare(sql);
    cache.set(sql, s);
  }
  return s;
};

function parseItem(row) {
  if (!row) return null;
  let files = {};
  try {
    files = JSON.parse(row.files || '{}');
  } catch {
    files = {};
  }
  return { ...row, kind: categories.getCategory(row.category)?.kind || row.kind, files };
}

function scopeSql(scope) {
  const ph = scope.cats.map(() => '?').join(',');
  if (scope.fav) {
    return {
      from: 'items i JOIN favorites f ON f.item_id = i.id AND f.user_id = ?',
      where: `i.category IN (${ph})`,
      params: [scope.userId, ...scope.cats],
    };
  }
  return { from: 'items i', where: `i.category IN (${ph})`, params: [...scope.cats] };
}

const escapeLike = (s) => s.replace(/[\\%_]/g, (m) => '\\' + m);

const api = {
  raw: db,

insertItem({ kind, category, name, username, creditId, uploaderId, width = null, height = null }) {
    const info = stmt(
      `INSERT INTO items (kind, category, name, username, credit_id, uploader_id, width, height, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(kind, category, name, username, creditId || null, uploaderId, width, height, Date.now());
    return Number(info.lastInsertRowid);
  },
  setItemFiles(id, files) {
    stmt('UPDATE items SET files = ? WHERE id = ?').run(JSON.stringify(files), id);
  },
  getItem(id) {
    return parseItem(stmt('SELECT * FROM items WHERE id = ?').get(id));
  },
  deleteItem(id) {
    stmt('DELETE FROM items WHERE id = ?').run(id);
  },

  allItems() {
    return stmt('SELECT * FROM items ORDER BY id ASC').all().map(parseItem);
  },
  incDownloads(id) {
    stmt('UPDATE items SET downloads = downloads + 1 WHERE id = ?').run(id);
  },

count(scope) {
    const q = scopeSql(scope);
    return stmt(`SELECT COUNT(*) AS n FROM ${q.from} WHERE ${q.where}`).get(...q.params).n;
  },
  first(scope) {
    const q = scopeSql(scope);
    return parseItem(stmt(`SELECT i.* FROM ${q.from} WHERE ${q.where} ORDER BY i.id DESC LIMIT 1`).get(...q.params));
  },
  last(scope) {
    const q = scopeSql(scope);
    return parseItem(stmt(`SELECT i.* FROM ${q.from} WHERE ${q.where} ORDER BY i.id ASC LIMIT 1`).get(...q.params));
  },

  next(scope, id) {
    const q = scopeSql(scope);
    const row = stmt(`SELECT i.* FROM ${q.from} WHERE ${q.where} AND i.id < ? ORDER BY i.id DESC LIMIT 1`).get(...q.params, id);
    return row ? parseItem(row) : api.first(scope);
  },

  prev(scope, id) {
    const q = scopeSql(scope);
    const row = stmt(`SELECT i.* FROM ${q.from} WHERE ${q.where} AND i.id > ? ORDER BY i.id ASC LIMIT 1`).get(...q.params, id);
    return row ? parseItem(row) : api.last(scope);
  },

  rank(scope, id) {
    const q = scopeSql(scope);
    return stmt(`SELECT COUNT(*) AS n FROM ${q.from} WHERE ${q.where} AND i.id >= ?`).get(...q.params, id).n;
  },
  atPage(scope, page) {
    const q = scopeSql(scope);
    return parseItem(
      stmt(`SELECT i.* FROM ${q.from} WHERE ${q.where} ORDER BY i.id DESC LIMIT 1 OFFSET ?`).get(...q.params, Math.max(0, page - 1)),
    );
  },
  random(scope, excludeId = null) {
    const q = scopeSql(scope);
    if (excludeId != null && api.count(scope) > 1) {
      return parseItem(stmt(`SELECT i.* FROM ${q.from} WHERE ${q.where} AND i.id != ? ORDER BY RANDOM() LIMIT 1`).get(...q.params, excludeId));
    }
    return parseItem(stmt(`SELECT i.* FROM ${q.from} WHERE ${q.where} ORDER BY RANDOM() LIMIT 1`).get(...q.params));
  },
  search(scope, text) {
    const q = scopeSql(scope);
    const like = `%${escapeLike(text)}%`;
    return parseItem(
      stmt(
        `SELECT i.* FROM ${q.from} WHERE ${q.where} AND (i.name LIKE ? ESCAPE '\\' OR i.username LIKE ? ESCAPE '\\')
         ORDER BY i.id DESC LIMIT 1`,
      ).get(...q.params, like, like),
    );
  },
  inScope(scope, id) {
    const q = scopeSql(scope);
    return !!stmt(`SELECT 1 FROM ${q.from} WHERE ${q.where} AND i.id = ?`).get(...q.params, id);
  },

categoryCounts() {
    const out = {};
    for (const r of stmt('SELECT category, COUNT(*) AS n FROM items GROUP BY category').all()) out[r.category] = r.n;
    return out;
  },
  kindCounts() {
    const out = { profile: 0, wallpaper: 0 };
    for (const r of stmt('SELECT category, kind, COUNT(*) AS n FROM items GROUP BY category, kind').all()) {
      const kind = categories.getCategory(r.category)?.kind || r.kind;
      if (kind === 'profile' || kind === 'wallpaper') out[kind] += r.n;
    }
    return out;
  },
  favCountsByCategory(userId) {
    const out = {};
    for (const r of stmt(
      `SELECT i.category AS category, COUNT(*) AS n FROM favorites f JOIN items i ON i.id = f.item_id
       WHERE f.user_id = ? GROUP BY i.category`,
    ).all(userId)) out[r.category] = r.n;
    return out;
  },
  totals() {
    return {
      items: stmt('SELECT COUNT(*) AS n FROM items').get().n,
      favorites: stmt('SELECT COUNT(*) AS n FROM favorites').get().n,
      downloads: stmt('SELECT COALESCE(SUM(downloads),0) AS n FROM items').get().n,
      users: stmt('SELECT COUNT(DISTINCT user_id) AS n FROM favorites').get().n,
    };
  },

isFavorite(userId, itemId) {
    return !!stmt('SELECT 1 FROM favorites WHERE user_id = ? AND item_id = ?').get(userId, itemId);
  },
  favoriteCount(itemId) {
    return stmt('SELECT COUNT(*) AS n FROM favorites WHERE item_id = ?').get(itemId).n;
  },

  toggleFavorite(userId, itemId) {
    const del = stmt('DELETE FROM favorites WHERE user_id = ? AND item_id = ?').run(userId, itemId);
    if (del.changes > 0) return false;
    stmt('INSERT OR IGNORE INTO favorites (user_id, item_id, created_at) VALUES (?,?,?)').run(userId, itemId, Date.now());
    return true;
  },

getSetting(key, fallback = null) {
    const row = stmt('SELECT value FROM settings WHERE key = ?').get(key);
    if (!row) return fallback;
    try {
      return JSON.parse(row.value);
    } catch {
      return fallback;
    }
  },
  setSetting(key, value) {
    stmt('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
      key,
      JSON.stringify(value),
    );
  },
  deleteSetting(key) {
    stmt('DELETE FROM settings WHERE key = ?').run(key);
  },

addPost(itemId, channelId, messageId) {
    stmt('INSERT OR IGNORE INTO posts (item_id, channel_id, message_id) VALUES (?,?,?)').run(itemId, channelId, messageId);
  },
  getPosts(itemId) {
    return stmt('SELECT channel_id AS channelId, message_id AS messageId FROM posts WHERE item_id = ?').all(itemId);
  },
  clearPosts() {
    stmt('DELETE FROM posts').run();
  },

  close() {
    try {
      db.close();
    } catch {

    }
  },
};

module.exports = api;
