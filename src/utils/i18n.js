'use strict';
const config = require('../config');
const dict = { ar: require('../locales/ar'), en: require('../locales/en') };

function t(key, vars = {}) {
  const raw = dict[config.lang][key] ?? dict.ar[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? '' : String(vars[k])));
}

const catLabel = (cat) => (config.lang === 'en' ? cat.en : cat.ar);

const L = (en, ar) => (config.lang === 'en' ? en : ar);

module.exports = { t, catLabel, L };
