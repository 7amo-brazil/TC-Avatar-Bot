'use strict';
const C = { reset: '\x1b[0m', dim: '\x1b[2m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', purple: '\x1b[35m', cyan: '\x1b[36m' };
const ts = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const fmt = (color, tag, args) => console.log(`${C.dim}${ts()}${C.reset} ${color}${tag}${C.reset}`, ...args);

module.exports = {
  info: (...a) => fmt(C.purple, '[INFO]', a),
  ok: (...a) => fmt(C.green, '[ OK ]', a),
  warn: (...a) => fmt(C.yellow, '[WARN]', a),
  error: (...a) => fmt(C.red, '[FAIL]', a),
  debug: (...a) => process.env.DEBUG && fmt(C.cyan, '[DBUG]', a),
};
