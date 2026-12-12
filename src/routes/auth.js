const express = require('express');
const cfg = require('../config');
const db = require('../db');
const google = require('../google');
const store = require('../store');
const { randomId, safeEqual } = require('../crypto');
const { csrf } = require('../session');
const { str } = require('../lib');
const r = express.Router();

async function finishLogin(req, res, userId) {
  const u = db.get('SELECT * FROM users WHERE id = ?', userId);
  if (!u.root_folder_id) {
    const folder = await store.findOrCreateFolder(userId, cfg.rootFolderName, null);
    db.run('UPDATE users SET root_folder_id = ? WHERE id = ?', folder, userId);
  }
  const back = req.session.back;
  req.session = { uid: userId, csrf: randomId(18) };
  res.redirect(back && back.startsWith('/app') ? back : '/app');
}

r.get('/auth/google', (req, res) => {
  if (!cfg.googleMode) return res.redirect('/');
  req.session.oauth = randomId(18);
  if (req.query.back) req.session.back = String(req.query.back);
  res.redirect(google.authUrl(req.session.oauth, { gmail: req.query.gmail === '1' }));
});
r.get('/auth/google/callback', async (req, res, next) => {
  try {
    if (!req.query.code || !req.session.oauth || !safeEqual(req.query.state || '', req.session.oauth)) return res.redirect('/?error=login');
    const tokens = await google.exchangeCode(String(req.query.code));
    const info = await google.userInfo(tokens.access_token);
    if (!info.email_verified) return res.redirect('/?error=login');
    let u = db.get('SELECT id FROM users WHERE google_sub = ?', info.sub);
    if (u) db.run('UPDATE users SET email = ?, name = ?, picture = ? WHERE id = ?', info.email, info.name || info.email, info.picture || '', u.id);
    else u = { id: Number(db.run('INSERT INTO users (google_sub, email, name, picture) VALUES (?,?,?,?)', info.sub, info.email, info.name || info.email, info.picture || '').lastInsertRowid) };
    google.saveTokens(u.id, tokens);
    await finishLogin(req, res, u.id);
  } catch (e) { next(e); }
});
// Ingreso de prueba: solo existe cuando no hay credenciales de Google configuradas.
r.post('/auth/dev', csrf, async (req, res, next) => {
  try {
    if (cfg.googleMode) return res.status(404).end();
    const email = str(req.body.email, 200).toLowerCase() || 'demo@gestionado.local';
    let u = db.get('SELECT id FROM users WHERE google_sub = ?', 'dev:' + email);
    if (!u) u = { id: Number(db.run('INSERT INTO users (google_sub, email, name) VALUES (?,?,?)', 'dev:' + email, email, str(req.body.name, 100) || 'Usuario de prueba').lastInsertRowid) };
    await finishLogin(req, res, u.id);
  } catch (e) { next(e); }
});
r.post('/auth/logout', csrf, (req, res) => { req.session = {}; res.redirect('/'); });
module.exports = r;
