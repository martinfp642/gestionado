// Sesión en cookie cifrada (AES-256-GCM). Sin estado en el servidor.
const cfg = require('./config');
const { encrypt, decrypt, randomId, safeEqual } = require('./crypto');
const NAME = 'gst';
const MAX_AGE = 7 * 24 * 3600;

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function session(req, res, next) {
  let data = {};
  const raw = parseCookies(req.headers.cookie)[NAME];
  if (raw) {
    try {
      const parsed = JSON.parse(decrypt(raw, 'session') || 'null');
      if (parsed && parsed.exp > Date.now()) data = parsed.d;
    } catch { /* cookie inválida */ }
  }
  if (!data.csrf) data.csrf = randomId(18);
  req.session = data;
  res.locals.csrf = data.csrf;
  const before = JSON.stringify(data);
  const writeHead = res.writeHead;
  res.writeHead = function (...args) {
    const now = JSON.stringify(req.session || {});
    if (now !== before || !raw) {
      const val = encrypt(JSON.stringify({ d: req.session || {}, exp: Date.now() + MAX_AGE * 1000 }), 'session');
      res.appendHeader('Set-Cookie',
        `${NAME}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${cfg.secure ? '; Secure' : ''}`);
    }
    return writeHead.apply(this, args);
  };
  next();
}
// Todo POST debe traer el token de la sesión (protección CSRF)
function csrf(req, res, next) {
  if (req.method !== 'POST') return next();
  const token = (req.body && req.body._csrf) || req.get('x-csrf-token') || '';
  if (!safeEqual(token, req.session.csrf)) {
    return res.status(403).render('public/message', {
      title: 'La sesión expiró', icon: 'clock-x', tone: 'warning',
      text: 'Por seguridad, volvé a la página anterior, recargala e intentá de nuevo.',
    });
  }
  next();
}
// Límite simple de intentos en memoria
const hits = new Map();
function rateLimit({ windowMs, max, key }) {
  return (req, res, next) => {
    const k = key(req), now = Date.now();
    const arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) {
      return res.status(429).render('public/message', {
        title: 'Demasiados intentos', icon: 'hand-stop', tone: 'warning',
        text: 'Esperá unos minutos antes de volver a intentar.',
      });
    }
    arr.push(now); hits.set(k, arr);
    if (hits.size > 50000) hits.clear();
    next();
  };
}
module.exports = { session, csrf, rateLimit };
