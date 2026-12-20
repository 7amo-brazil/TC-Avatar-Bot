'use strict';
const config = require('../config');
const { UploadError } = require('../services/items');

async function fetchAttachment(att) {
  if (!att) return null;
  if (att.size > config.maxInputBytes) {
    throw new UploadError('upload.err.file', { name: att.name, reason: 'img.err.TOO_BIG', reasonIsKey: true });
  }
  if (att.contentType && !att.contentType.startsWith('image/')) {
    throw new UploadError('upload.err.file', { name: att.name, reason: 'img.err.INVALID', reasonIsKey: true });
  }
  let res;
  try {
    res = await fetch(att.url, { signal: AbortSignal.timeout(40_000) });
  } catch {
    throw new UploadError('upload.err.fetch', { name: att.name });
  }
  if (!res.ok) throw new UploadError('upload.err.fetch', { name: att.name });
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, name: att.name };
}

module.exports = { fetchAttachment };
