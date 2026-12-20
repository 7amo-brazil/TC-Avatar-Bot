'use strict';
const list = [
  require('./upload'),
  require('./setup'),
  require('./category'),
  require('./remove'),
  require('./stats'),
  require('./bulk'),
  require('./edit'),
];
module.exports = { list, map: new Map(list.map((c) => [c.data.name, c])) };
