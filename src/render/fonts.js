'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { GlobalFonts } = require('@napi-rs/canvas');
const config = require('../config');
const log = require('../utils/logger');

const FONT_DIR = path.join(config.ASSETS_DIR, 'fonts');

const CORE = [
  ['Cairo-Bold.ttf', 'TC Cairo', { weight: 700 }],
  ['Cairo-SemiBold.ttf', 'TC Cairo', { weight: 600 }],
  ['Cairo-Regular.ttf', 'TC Cairo', { weight: 400 }],
  ['NotoSans-Bold.ttf', 'TC Noto', { weight: 700 }],
  ['NotoSans-Regular.ttf', 'TC Noto', { weight: 400 }],
  ['NotoSansArabic-Bold.ttf', 'TC Arabic', { weight: 700 }],
  ['NotoSansArabic-Regular.ttf', 'TC Arabic', { weight: 400 }],
  ['NotoSansMath-Regular.ttf', 'TC Math', {}],
  ['NotoSansSymbols-Bold.ttf', 'TC Sym', { weight: 700 }],
  ['NotoSansSymbols-Regular.ttf', 'TC Sym', { weight: 400 }],
  ['NotoSansSymbols2-Regular.ttf', 'TC Sym2', {}],
  ['NotoSansJP-Bold.ttf', 'TC JP', { weight: 700 }],
];
const registered = [];
const extraFamilies = [];
let initialized = false;

function register(file, family, opts) {
  const full = path.isAbsolute(file) ? file : path.join(FONT_DIR, file);
  if (!fs.existsSync(full)) {
    log.warn(`الخط غير موجود: ${path.basename(full)}`);
    return false;
  }
  const ok = GlobalFonts.registerFromPath(full, family, opts && Object.keys(opts).length ? opts : undefined);
  if (ok) registered.push({ file: full, family });
  return !!ok;
}

function initFonts() {
  if (initialized) return;
  initialized = true;
  for (const [f, fam, opts] of CORE) register(f, fam, opts);

const extraDir = path.join(FONT_DIR, 'extra');
  if (fs.existsSync(extraDir)) {
    let n = 0;
    for (const f of fs.readdirSync(extraDir)) {
      if (!/\.(ttf|otf)$/i.test(f)) continue;
      const fam = `TC Extra ${++n}`;
      if (register(path.join(extraDir, f), fam)) extraFamilies.push(fam);
    }
  }
}

function fontStack() {
  const fams = ['TC Cairo', 'TC Noto', 'TC Arabic', 'TC Math', 'TC Sym', 'TC Sym2', 'TC JP', ...extraFamilies];
  return fams.map((f) => `"${f}"`).join(', ');
}

const font = (weight, size) => `${weight} ${size}px ${fontStack()}`;

let fontkit = null;
const faces = [];
let facesLoaded = false;
const coverCache = new Map();

function loadFaces() {
  if (facesLoaded) return;
  facesLoaded = true;
  try {
    fontkit = require('fontkit');
  } catch (e) {
    log.warn('fontkit غير متوفر، سيتم تخطي فحص تغطية الخطوط');
    return;
  }
  const seen = new Set();
  for (const { file } of registered) {
    if (seen.has(file)) continue;
    seen.add(file);
    try {
      const f = fontkit.openSync(file);
      faces.push(f);
    } catch (e) {
      log.warn(`تعذر فحص الخط ${path.basename(file)}: ${e.message}`);
    }
  }
}

function hasGlyph(cp) {
  loadFaces();
  if (!faces.length) return true;
  let v = coverCache.get(cp);
  if (v !== undefined) return v;
  v = false;
  for (const f of faces) {
    try {
      if (f.hasGlyphForCodePoint(cp)) {
        v = true;
        break;
      }
    } catch {

    }
  }
  coverCache.set(cp, v);
  return v;
}

const STRIP = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFC\uFFFE\uFFFF]/gu;

const ALWAYS_OK = new Set([0x200c, 0x200d, 0xfe0e, 0xfe0f, 0x20e3]);
const isTag = (cp) => cp >= 0xe0020 && cp <= 0xe007f;
const isMark = (cp) => /\p{M}/u.test(String.fromCodePoint(cp));

function sanitizeName(input, { maxGraphemes = 32, fallback = '' } = {}) {
  initFonts();
  let s = String(input ?? '').normalize('NFC').replace(STRIP, '').replace(/\s+/g, ' ').trim();
  let out = '';
  let marks = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (ALWAYS_OK.has(cp) || isTag(cp)) {
      out += ch;
      continue;
    }
    if (!hasGlyph(cp)) continue;
    if (isMark(cp)) {
      if (++marks > 3) continue;
    } else marks = 0;
    out += ch;
  }
  out = out.replace(/\s+/g, ' ').trim();
  if (!out) return fallback;
  return truncateGraphemes(out, maxGraphemes);
}

let segmenter = null;
function graphemes(str) {
  if (!segmenter) segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return Array.from(segmenter.segment(str), (s) => s.segment);
}

function truncateGraphemes(str, max) {
  const g = graphemes(str);
  return g.length <= max ? str : g.slice(0, max).join('');
}

module.exports = { initFonts, font, fontStack, sanitizeName, graphemes, truncateGraphemes, hasGlyph };
