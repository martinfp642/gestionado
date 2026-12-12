const express = require('express');
const cfg = require('../config');
const db = require('../db');
const google = require('../google');
const store = require('../store');
const { randomId, safeEqual } = require('../crypto');
const { csrf } = require('../session');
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

r.get('/auth/google', async (req, res, next) => {
  if (!cfg.googleMode) {
    // Sin credenciales de Google no hay ingreso, salvo el usuario de demostración con DEV_LOGIN=1.
    if (!cfg.devLogin) return res.redirect('/?error=config');
    try {
      let u = db.get('SELECT id FROM users WHERE google_sub = ?', 'dev:demo');
      if (!u) u = { id: Number(db.run('INSERT INTO users (google_sub, email, name) VALUES (?,?,?)', 'dev:demo', 'demo@gestionado.local', 'Usuario de prueba').lastInsertRowid) };
      return await finishLogin(req, res, u.id);
    } catch (e) { return next(e); }
  }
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
r.post('/auth/logout', csrf, (req, res) => { req.session = {}; res.redirect('/'); });
module.exports = r;
