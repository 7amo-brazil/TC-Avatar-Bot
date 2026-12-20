'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const envPath = path.join(root, '.env');
const template = 'DISCORD_TOKEN=\nOWNER_ROLE_ID=\nGUILD_ID=\n';

if (fs.existsSync(envPath)) {
  console.log('.env موجود بالفعل؛ لم يتم تغييره.');
} else {
  fs.writeFileSync(envPath, template, { flag: 'wx' });
  console.log('تم إنشاء .env. أضف DISCORD_TOKEN و OWNER_ROLE_ID ثم شغّل npm start.');
}
