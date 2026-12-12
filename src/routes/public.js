const express = require('express');
const db = require('../db');
const store = require('../store');
const mailer = require('../mailer');
const { hmac, randomId, randomCode, safeEqual } = require('../crypto');
const { csrf, rateLimit } = require('../session');
const L = require('../lib');
const r = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const msg = (res, status, o) => res.status(status).render('public/message', o);
const closedMsg = (res, mod) => msg(res, 200, mod.status === 'draft'
  ? { title: 'Todavía no está disponible', icon: 'clock', tone: 'secondary', text: 'Esta página aún no fue publicada por quien la organiza.' }
  : { title: 'Ya no recibe respuestas', icon: 'lock', tone: 'secondary', text: `«${mod.title}» fue cerrado por quien lo organiza.` });
const submitLimit = rateLimit({ windowMs: 10 * 60e3, max: 20, key: (req) => 'sub:' + req.ip });
const owner = (mod) => db.get('SELECT * FROM users WHERE id = ?', mod.owner_id);

// ---------- Formularios ----------
r.get('/f/:slug', (req, res, next) => {
  const mod = L.moduleBySlug(req.params.slug, 'form');
  if (!mod) return next();
  if (mod.status !== 'open') return closedMsg(res, mod);
  res.render('public/form', { mod, values: {}, errors: {} });
});
r.post('/f/:slug', submitLimit, csrf, wrap(async (req, res, next) => {
  const mod = L.moduleBySlug(req.params.slug, 'form');
  if (!mod) return next();
  if (mod.status !== 'open') return closedMsg(res, mod);
  const { values, errors } = L.validateAnswers(mod.config.fields, req.body);
  if (Object.keys(errors).length) return res.status(422).render('public/form', { mod, values: req.body, errors });
  await store.appendRows(mod.owner_id, mod.sheet_id, [[L.nowStamp(), ...values]]);
  db.run('UPDATE modules SET responses = responses + 1 WHERE id = ?', mod.id);
  msg(res, 200, { title: '¡Respuesta enviada!', icon: 'circle-check', tone: 'success', text: `Gracias. Tu respuesta a «${mod.title}» quedó registrada.` });
}));

// ---------- Turnos ----------
const renderTurnos = (res, mod, extra = {}) => res.status(extra.status || 200)
  .render('public/turnos', { mod, state: L.turnosState(mod), values: {}, errors: {}, slotError: null, ...extra });
r.get('/t/:slug', (req, res, next) => {
  const mod = L.moduleBySlug(req.params.slug, 'turnos');
  if (!mod) return next();
  if (mod.status !== 'open') return closedMsg(res, mod);
  renderTurnos(res, mod);
});
r.post('/t/:slug', submitLimit, csrf, wrap(async (req, res, next) => {
  const mod = L.moduleBySlug(req.params.slug, 'turnos');
  if (!mod) return next();
  if (mod.status !== 'open') return closedMsg(res, mod);
  const state = L.turnosState(mod), slot = L.str(req.body.slot, 20), [date, time] = slot.split(' ');
  const valid = state.days.some((d) => d.date === date) && state.times.includes(time);
  const { values, errors } = L.validateAnswers(mod.config.fields, req.body);
  if (!valid || Object.keys(errors).length) {
    return renderTurnos(res, mod, { status: 422, values: req.body, errors, slotError: valid ? null : 'Elegí un día y un horario.' });
  }
  // Reserva atómica del cupo: nunca se supera la capacidad de la franja.
  const code = randomCode(6);
  const bookingId = db.tx(() => {
    const n = db.get('SELECT COUNT(*) n FROM bookings WHERE module_id = ? AND slot = ?', mod.id, slot).n;
    if (n >= state.cap) return null;
    return db.run('INSERT INTO bookings (module_id, slot, code) VALUES (?,?,?)', mod.id, slot, code).lastInsertRowid;
  });
  if (!bookingId) {
    return renderTurnos(res, mod, { status: 409, values: req.body, slotError: 'Ese horario se acaba de completar. Elegí otro, por favor.' });
  }
  try {
    await store.appendRows(mod.owner_id, mod.sheet_id, [[L.nowStamp(), code, date, time, ...values]]);
  } catch (e) { db.run('DELETE FROM bookings WHERE id = ?', bookingId); throw e; }
  db.run('UPDATE modules SET responses = responses + 1 WHERE id = ?', mod.id);
  res.render('public/turno-ok', { mod, code, dayLabel: L.dayLabel(date), time });
}));

// ---------- Votación ----------
// Anonimato: el padrón guarda solo "ya votó" (sin fecha) y la urna guarda solo la opción
// (sin fecha ni votante). Ambas cosas se escriben en la misma transacción y no hay
// ningún dato que las vincule.
const OTP_TTL = 10 * 60e3, VOTE_TTL = 20 * 60e3;
const voteLimit = rateLimit({ windowMs: 10 * 60e3, max: 12, key: (req) => 'vote:' + req.ip });
function voteCtx(req, res, next) {
  const mod = L.moduleBySlug(req.params.slug, 'votacion');
  if (!mod) return next('route');
  req.mod = mod;
  if (mod.status !== 'open') return res.redirect('/v/' + mod.slug);
  const v = req.session.vote;
  req.vote = v && v.m === mod.id && v.exp > Date.now() ? v : null;
  next();
}
const needVote = (req, res, next) => (req.vote ? next() : res.redirect('/v/' + req.mod.slug));
const options = (mod) => [...mod.config.options, ...(mod.config.allowBlank ? [L.BLANK] : [])];

r.get('/v/:slug', (req, res, next) => {
  const mod = L.moduleBySlug(req.params.slug, 'votacion');
  if (!mod) return next();
  if (mod.status === 'draft') return closedMsg(res, mod);
  if (mod.status === 'closed') {
    const receipts = db.all('SELECT receipt FROM ballots WHERE module_id = ? ORDER BY receipt', mod.id).map((x) => x.receipt);
    return res.render('public/vote-results', { mod, results: L.tally(mod), stats: L.voteStats(mod), receipts });
  }
  const v = req.session.vote;
  if (v && v.m === mod.id && v.exp > Date.now()) return res.redirect(`/v/${mod.slug}/boleta`);
  res.render('public/vote-email', { mod, error: null });
});

r.post('/v/:slug/codigo', voteLimit, csrf, voteCtx, wrap(async (req, res) => {
  const mod = req.mod, email = L.str(req.body.email, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(422).render('public/vote-email', { mod, error: 'Ingresá un correo válido.' });
  const h = hmac(`${mod.id}:${email}`, 'voter');
  const voter = db.get('SELECT voted FROM voters WHERE module_id = ? AND email_hash = ?', mod.id, h);
  if (voter) {
    const prev = db.get('SELECT * FROM otps WHERE module_id = ? AND email_hash = ?', mod.id, h);
    const live = prev && prev.expires_at > Date.now();
    if (voter.voted) {
      if (!live) { // un solo aviso cada 10 minutos
        db.run('INSERT OR REPLACE INTO otps VALUES (?,?,?,?,99,1)', mod.id, h, 'x', Date.now() + OTP_TTL);
        await mailer.send(owner(mod), email, `Votación: ${mod.title}`, `Hola.\n\nAlguien pidió un código para votar en «${mod.title}» con este correo, pero ya hay un voto registrado para este correo y no es posible votar de nuevo.\n\nSi no fuiste vos, no tenés que hacer nada.`);
      }
    } else if (!live || prev.sent_count < 3) {
      const code = randomCode(6, '0123456789');
      db.run('INSERT OR REPLACE INTO otps VALUES (?,?,?,?,0,?)', mod.id, h, hmac(code, 'otp:' + mod.id), Date.now() + OTP_TTL, live ? prev.sent_count + 1 : 1);
      await mailer.send(owner(mod), email, `Tu código para votar: ${code}`, `Hola.\n\nTu código de verificación para votar en «${mod.title}» es:\n\n    ${code}\n\nVence en 10 minutos. No lo compartas con nadie.\nSi no pediste este código, ignorá este mensaje.`);
    }
  }
  // La respuesta es idéntica esté o no el correo en el padrón (no se revela quién está habilitado).
  req.session.pending = { m: mod.id, h, exp: Date.now() + OTP_TTL };
  res.render('public/vote-code', { mod, email, error: null });
}));

r.post('/v/:slug/verificar', voteLimit, csrf, voteCtx, (req, res) => {
  const mod = req.mod, p = req.session.pending;
  if (!p || p.m !== mod.id || p.exp < Date.now()) return res.redirect('/v/' + mod.slug);
  const fail = (error) => res.status(422).render('public/vote-code', { mod, email: null, error });
  const otp = db.get('SELECT * FROM otps WHERE module_id = ? AND email_hash = ?', mod.id, p.h);
  if (!otp || otp.expires_at < Date.now() || otp.attempts >= 5) return fail('El código no es válido o venció. Volvé a empezar para pedir uno nuevo.');
  const code = L.str(req.body.code, 12).replace(/\D/g, '');
  if (!safeEqual(hmac(code, 'otp:' + mod.id), otp.code_hash)) {
    db.run('UPDATE otps SET attempts = attempts + 1 WHERE module_id = ? AND email_hash = ?', mod.id, p.h);
    return fail('El código no coincide. Revisalo e intentá de nuevo.');
  }
  db.run('DELETE FROM otps WHERE module_id = ? AND email_hash = ?', mod.id, p.h);
  delete req.session.pending;
  req.session.vote = { m: mod.id, h: p.h, exp: Date.now() + VOTE_TTL, step: 0 };
  res.redirect(`/v/${mod.slug}/boleta`);
});

r.get('/v/:slug/boleta', voteCtx, needVote, (req, res) => {
  res.render('public/vote-ballot', { mod: req.mod, options: options(req.mod), choice: req.vote.choice || null, error: null });
});
// Confirmación 1 de 2: revisar la opción elegida
r.post('/v/:slug/revisar', csrf, voteCtx, needVote, (req, res) => {
  const mod = req.mod, choice = L.str(req.body.choice, 200);
  if (!options(mod).includes(choice)) return res.status(422).render('public/vote-ballot', { mod, options: options(mod), choice: null, error: 'Elegí una opción para continuar.' });
  Object.assign(req.session.vote, { choice, step: 1 });
  res.render('public/vote-confirm', { mod, choice, step: 1, error: null });
});
// Confirmación 2 de 2: declaración expresa
r.post('/v/:slug/confirmar', csrf, voteCtx, needVote, (req, res) => {
  if (!req.vote.choice || req.vote.step < 1) return res.redirect(`/v/${req.mod.slug}/boleta`);
  req.session.vote.step = 2;
  res.render('public/vote-confirm', { mod: req.mod, choice: req.vote.choice, step: 2, error: null });
});
r.post('/v/:slug/emitir', csrf, voteCtx, needVote, (req, res) => {
  const mod = req.mod, v = req.vote;
  if (!v.choice || v.step !== 2 || !options(mod).includes(v.choice)) return res.redirect(`/v/${mod.slug}/boleta`);
  if (!req.body.accept) return res.status(422).render('public/vote-confirm', { mod, choice: v.choice, step: 2, error: 'Marcá la casilla para confirmar tu voto.' });
  const receipt = randomCode(12).replace(/(.{4})(?=.)/g, '$1-');
  const ok = db.tx(() => {
    const done = db.run('UPDATE voters SET voted = 1 WHERE module_id = ? AND email_hash = ? AND voted = 0', mod.id, v.h);
    if (!done.changes) return false;
    db.run('INSERT INTO ballots (id, module_id, choice, receipt) VALUES (?,?,?,?)', randomId(16), mod.id, v.choice, receipt);
    db.run('UPDATE modules SET responses = responses + 1 WHERE id = ?', mod.id);
    return true;
  });
  delete req.session.vote;
  if (!ok) return msg(res, 409, { title: 'Este correo ya votó', icon: 'alert-circle', tone: 'warning', text: 'Ya hay un voto registrado para este correo. No es posible votar dos veces.' });
  res.render('public/vote-done', { mod, receipt });
});
module.exports = r;
