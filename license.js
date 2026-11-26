// Offline license logic. CHANGE SECRET before shipping, and keep keygen.js private.
const crypto = require('crypto');
const SECRET = 'change-this-secret-before-you-sell';
const sig = (body) => crypto.createHmac('sha256', SECRET).update(body).digest('hex').slice(0, 4).toUpperCase();
exports.make = () => {
  const body = ['UH', ...[1, 2, 3].map(() => crypto.randomBytes(2).toString('hex').toUpperCase())].join('-');
  return `${body}-${sig(body)}`;
};
exports.check = (key) => {
  const k = String(key || '').trim().toUpperCase();
  const m = k.match(/^(UH-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4})-([0-9A-F]{4})$/);
  return !!m && sig(m[1]) === m[2];
};
