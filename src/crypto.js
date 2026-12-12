const crypto = require('crypto');
const cfg = require('./config');

const key = (purpose) => crypto.createHmac('sha256', cfg.secret).update('key:' + purpose).digest();

function encrypt(text, purpose) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(purpose), iv);
  const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64url');
}
function decrypt(payload, purpose) {
  try {
    const b = Buffer.from(payload, 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', key(purpose), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return null; }
}
const hmac = (text, purpose) => crypto.createHmac('sha256', key(purpose)).update(String(text)).digest('hex');
const randomId = (bytes = 16) => crypto.randomBytes(bytes).toString('base64url');
// Código legible, sin caracteres ambiguos
function randomCode(len, alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') {
  let s = '';
  for (let i = 0; i < len; i++) s += alphabet[crypto.randomInt(alphabet.length)];
  return s;
}
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
module.exports = { encrypt, decrypt, hmac, randomId, randomCode, safeEqual, shuffle };
