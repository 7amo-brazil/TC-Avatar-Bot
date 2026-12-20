'use strict';

const config = require('../config');
const assets = require('../services/assets');

let offUntil = 0;
const enabled = () => config.directLinks && Date.now() > offUntil;
const pause = (ms = 10 * 60 * 1000) => {
  offUntil = Date.now() + ms;
};

function urlsFor(item) {
  if (!enabled()) return null;
  const urls = (item.files.cards || []).map((rel) => assets.url(item, rel));
  return urls.length && urls.every(Boolean) ? urls : null;
}

module.exports = { enabled, pause, urlsFor };
