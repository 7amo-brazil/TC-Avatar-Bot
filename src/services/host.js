'use strict';

const config = require('../config');
const log = require('../utils/logger');

const UA = 'TCAvatarBot/2.1 (+discord bot; image hosting client)';
const MAX_DOWNLOAD = 40 * 1024 * 1024;
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', tiff: 'image/tiff' };

class HostError extends Error {

  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const fail = (retryable, message) => Object.assign(new Error(message), { retryable });

function limiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || !queue.length) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    fn()
      .then(resolve, reject)
      .finally(() => {
        active--;
        next();
      });
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
}
const gate = limiter(3);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;

      const retryable = e.retryable ?? /fetch failed|timeout|aborted|ECONN|ENOTFOUND|EAI_AGAIN|socket/i.test(`${e.name} ${e.message} ${e.cause?.code || ''}`);
      if (!retryable || i === tries - 1) break;
      await sleep(700 * 2 ** i);
    }
  }
  throw last;
}

const opts = (extra = {}) => ({ headers: { 'user-agent': UA }, signal: AbortSignal.timeout(config.hostTimeoutMs), ...extra });
const formFile = (form, field, { name, buffer }) => form.set(field, new Blob([buffer], { type: MIME[name.split('.').pop().toLowerCase()] || 'application/octet-stream' }), name);

const catbox = {
  async upload(file) {
    const form = new FormData();
    form.set('reqtype', 'fileupload');
    if (config.catboxUserhash) form.set('userhash', config.catboxUserhash);
    formFile(form, 'fileToUpload', file);
    const res = await fetch(config.catboxApi, opts({ method: 'POST', body: form }));
    const body = (await res.text()).trim();
    if (!res.ok) throw fail(res.status >= 500 || res.status === 429, `Catbox HTTP ${res.status}`);
    if (!/^https?:\/\/\S+$/.test(body)) throw fail(/try again|timeout|busy|rate/i.test(body), `Catbox: ${body.slice(0, 100)}`);
    return { p: 'catbox', u: body, ...(config.catboxUserhash ? { d: body.split('/').pop() } : {}) };
  },
  async remove(entry) {
    if (!config.catboxUserhash || !entry.d) return;
    const form = new URLSearchParams({ reqtype: 'deletefiles', userhash: config.catboxUserhash, files: entry.d });
    await fetch(config.catboxApi, opts({ method: 'POST', body: form }));
  },
};

const imgbb = {
  async upload(file) {
    const form = new FormData();
    formFile(form, 'image', file);
    form.set('name', file.name.replace(/\.[^.]+$/, ''));
    const res = await fetch(`${config.imgbbApi}?key=${encodeURIComponent(config.imgbbKey)}`, opts({ method: 'POST', body: form }));
    const json = await res.json().catch(() => null);
    const url = json?.data?.url || json?.data?.image?.url;
    if (!res.ok || !url) throw fail(res.status >= 500 || res.status === 429, `ImgBB ${res.status}: ${String(json?.error?.message || 'upload failed').slice(0, 100)}`);
    return { p: 'imgbb', u: url, ...(json.data.delete_url ? { d: json.data.delete_url } : {}) };
  },
  async remove(entry) {
    if (!entry.d) return;
    await fetch(`${entry.d}${entry.d.includes('?') ? '&' : '?'}key=${encodeURIComponent(config.imgbbKey)}`, opts({ method: 'DELETE' }));
  },
};

const providers = { catbox, imgbb };

const enabled = () => config.storageMode !== 'local' && config.hostProviders.length > 0;
const providerNames = () => [...config.hostProviders];

async function upload(file) {
  if (!enabled()) throw new HostError('NO_PROVIDER', 'لا يوجد مزوّد استضافة مفعّل');
  const want = config.hostMirror ? 2 : 1;
  const out = [];
  const errors = [];
  for (const name of config.hostProviders) {
    try {
      out.push(await gate(() => withRetry(() => providers[name].upload(file))));
      if (out.length >= want) break;
    } catch (e) {
      errors.push(`${name}: ${e.message}`);
      log.warn(`فشل الرفع على ${name}: ${e.message}`);
    }
  }
  if (!out.length) throw new HostError('UPLOAD_FAILED', errors.join(' | ') || 'فشل الرفع');
  return out;
}

async function remove(entries) {
  await Promise.allSettled((entries || []).map((e) => providers[e.p]?.remove(e)));
}

async function download(entries) {
  let last = 'لا توجد روابط';
  for (const e of entries || []) {
    try {
      return await withRetry(async () => {
        const res = await fetch(e.u, opts());
        if (!res.ok) throw fail(res.status >= 500 || res.status === 429, `HTTP ${res.status}`);
        const len = Number(res.headers.get('content-length') || 0);
        if (len > MAX_DOWNLOAD) throw fail(false, 'الملف أكبر من الحد');
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_DOWNLOAD) throw fail(false, 'الملف أكبر من الحد');
        return buf;
      }, 2);
    } catch (err) {
      last = `${e.p}: ${err.message}`;
    }
  }
  throw new HostError('DEAD', `تعذر تحميل الملف (${last})`);
}

async function alive(url) {
  try {
    let res = await fetch(url, opts({ method: 'HEAD' }));
    if (res.status === 405 || res.status === 501) res = await fetch(url, opts({ headers: { 'user-agent': UA, range: 'bytes=0-0' } }));
    if (res.ok || res.status === 206) return true;
    if (res.status === 404 || res.status === 410) return false;
    return null;
  } catch {
    return null;
  }
}

module.exports = { HostError, enabled, providerNames, upload, remove, download, alive, limiter };
