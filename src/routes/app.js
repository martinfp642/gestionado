const express = require('express');
const QRCode = require('qrcode');
const cfg = require('../config');
const db = require('../db');
const store = require('../store');
const mailer = require('../mailer');
const { hmac, shuffle } = require('../crypto');
const L = require('../lib');
const r = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

r.use((req, res, next) => {
  const u = req.session.uid && db.get('SELECT * FROM users WHERE id = ?', req.session.uid);
  if (!u) return res.redirect('/');
  req.user = res.locals.user = u;
  next();
});
const ownProject = (req) => db.get('SELECT * FROM projects WHERE id = ? AND owner_id = ?', req.params.id, req.user.id);
const ownModule = (req) => L.loadModule(db.get('SELECT * FROM modules WHERE id = ? AND owner_id = ?', req.params.id, req.user.id));
const flash = (req, type, text) => { req.session.flash = { type, text }; };

r.get('/', (req, res) => {
  const projects = db.all(`SELECT p.*, (SELECT COUNT(*) FROM modules m WHERE m.project_id = p.id) modules,
    (SELECT COALESCE(SUM(responses),0) FROM modules m WHERE m.project_id = p.id) responses
    FROM projects p WHERE owner_id = ? ORDER BY p.id DESC`, req.user.id);
  const modules = db.all(`SELECT m.*, p.name project FROM modules m JOIN projects p ON p.id = m.project_id
    WHERE m.owner_id = ? ORDER BY m.id DESC LIMIT 6`, req.user.id);
  const stats = db.get(`SELECT COUNT(*) modules, COALESCE(SUM(responses),0) responses,
    COALESCE(SUM(status = 'open'),0) open FROM modules WHERE owner_id = ?`, req.user.id);
  res.render('app/dashboard', { projects, modules, stats, rootUrl: store.folderUrl(req.user.root_folder_id) });
});

r.post('/projects', wrap(async (req, res) => {
  const name = L.str(req.body.name, 100);
  if (!name) { flash(req, 'danger', 'Poné un nombre para el proyecto.'); return res.redirect('/app'); }
  const folder = await store.createFolder(req.user.id, name, req.user.root_folder_id);
  const id = db.run('INSERT INTO projects (owner_id, name, description, folder_id) VALUES (?,?,?,?)',
    req.user.id, name, L.str(req.body.description, 500), folder).lastInsertRowid;
  res.redirect('/app/p/' + id);
}));

r.get('/p/:id', (req, res, next) => {
  const project = ownProject(req);
  if (!project) return next();
  const modules = db.all('SELECT * FROM modules WHERE project_id = ? ORDER BY id DESC', project.id).map(L.loadModule);
  res.render('app/project', { project, modules, folderUrl: store.folderUrl(project.folder_id) });
});

r.post('/p/:id/modules', wrap(async (req, res, next) => {
  const project = ownProject(req);
  if (!project) return next();
  let id;
  if (req.body.template === 'inscripciones') {
    const t = L.TEMPLATE_INSCRIPCIONES;
    id = await L.createModule(req.user, project, 'turnos', t.title, structuredClone(t.config), t.description);
  } else {
    const type = L.TYPE_META[req.body.type] ? req.body.type : null, title = L.str(req.body.title, 150);
    if (!type || !title) { flash(req, 'danger', 'Elegí un tipo y poné un título.'); return res.redirect('/app/p/' + project.id); }
    id = await L.createModule(req.user, project, type, title, L.DEFAULTS[type]());
  }
  res.redirect(`/app/m/${id}/edit`);
}));

// Panel de un módulo
r.get('/m/:id', wrap(async (req, res, next) => {
  const mod = ownModule(req);
  if (!mod) return next();
  const project = db.get('SELECT * FROM projects WHERE id = ?', mod.project_id);
  const base = { mod, project, publicUrl: L.publicUrl(mod), sheetUrl: mod.sheet_id && store.sheetUrl(mod.sheet_id) };
  if (mod.type === 'votacion') {
    return res.render('app/votacion', { ...base, stats: L.voteStats(mod), results: mod.status === 'closed' ? L.tally(mod) : null,
      canSend: mailer.canSend(req.user), resultsUrl: mod.config.resultsSheetId && store.sheetUrl(mod.config.resultsSheetId) });
  }
  let rows = [], loadError = null;
  try { rows = await store.readRows(req.user.id, mod.sheet_id); } catch (e) { loadError = e.message; }
  const headers = rows[0] || L.sheetHeaders(mod), data = rows.slice(1);
  if (mod.type === 'turnos') {
    data.sort((a, b) => `${a[2]} ${a[3]}`.localeCompare(`${b[2]} ${b[3]}`));
    return res.render('app/turnos', { ...base, headers, data, loadError, state: L.turnosState(mod) });
  }
  // Respuestas por día (últimos 14 días con actividad)
  const perDay = {};
  for (const row of data) { const d = String(row[0] || '').slice(0, 10); if (d) perDay[d] = (perDay[d] || 0) + 1; }
  const series = Object.entries(perDay).sort().slice(-14).map(([date, n]) => ({ date, label: L.dayLabel(date, false), n }));
  res.render('app/form', { ...base, headers, data: data.reverse(), loadError, series });
}));

// Código QR del enlace público, generado en el propio servidor (SVG; ?descargar=1 para bajarlo)
r.get('/m/:id/qr.svg', wrap(async (req, res, next) => {
  const mod = ownModule(req);
  if (!mod) return next();
  const svg = await QRCode.toString(L.publicUrl(mod), { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
  if (req.query.descargar) res.attachment(`QR - ${mod.title}.svg`);
  res.type('image/svg+xml').send(svg);
}));
// Cartel imprimible con el QR
r.get('/m/:id/cartel', (req, res, next) => {
  const mod = ownModule(req);
  if (!mod) return next();
  res.render('app/cartel', { mod, publicUrl: L.publicUrl(mod) });
});

r.get('/m/:id/export.csv', wrap(async (req, res, next) => {
  const mod = ownModule(req);
  if (!mod || !mod.sheet_id) return next();
  res.attachment(`${mod.title}.csv`).type('text/csv').send(L.toCsv(await store.readRows(req.user.id, mod.sheet_id)));
}));

r.get('/m/:id/edit', (req, res, next) => {
  const mod = ownModule(req);
  if (!mod) return next();
  const project = db.get('SELECT * FROM projects WHERE id = ?', mod.project_id);
  res.render('app/edit', { mod, project, locked: mod.responses > 0 || mod.status !== 'draft', fieldTypes: L.FIELD_TYPES });
});

r.post('/m/:id/edit', wrap(async (req, res, next) => {
  const mod = ownModule(req);
  if (!mod) return next();
  const b = req.body, c = mod.config;
  const locked = mod.responses > 0 || mod.status !== 'draft';
  const title = L.str(b.title, 150) || mod.title, description = L.str(b.description, 1000);
  if (mod.type === 'votacion') {
    if (!locked) {
      c.question = L.str(b.question, 300);
      c.options = [...new Set(L.str(b.options, 5000).split('\n').map((s) => L.str(s, 150)).filter(Boolean))].slice(0, 50);
      c.allowBlank = Boolean(b.allowBlank);
    }
  } else {
    if (!locked) c.fields = L.sanitizeFields(b.fields_json);
    if (mod.type === 'turnos') {
      c.info = L.str(b.info, 3000);
      c.docs = L.str(b.docs, 3000).split('\n').map((s) => L.str(s, 300)).filter(Boolean);
      c.links = L.list(b.link_label).map((label, i) => ({ label: L.str(label, 100), url: L.str(L.list(b.link_url)[i], 500) }))
        .filter((l) => l.label && /^https?:\/\//.test(l.url));
      if (!locked) {
        c.dates = [...new Set(L.list(b.dates).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
        c.ranges = L.list(b.range_from).map((from, i) => ({ from, to: L.list(b.range_to)[i] }))
          .filter((x) => /^\d{2}:\d{2}$/.test(x.from) && /^\d{2}:\d{2}$/.test(x.to || '') && x.from < x.to);
        c.slotMinutes = Math.min(480, Math.max(5, parseInt(b.slotMinutes, 10) || 15));
        c.capacity = Math.min(500, Math.max(1, parseInt(b.capacity, 10) || 1));
      }
    }
  }
  db.run('UPDATE modules SET title = ?, description = ?, config = ? WHERE id = ?', title, description, JSON.stringify(c), mod.id);
  if (!locked && mod.sheet_id) await store.writeRows(req.user.id, mod.sheet_id, [L.sheetHeaders(mod)]);
  flash(req, 'success', 'Cambios guardados.');
  res.redirect('/app/m/' + mod.id);
}));

// Padrón de habilitados: el texto completo queda en el Drive del organizador;
// el servidor solo conserva una huella (HMAC) de cada correo.
r.post('/m/:id/padron', wrap(async (req, res, next) => {
  const mod = ownModule(req);
  if (!mod || mod.type !== 'votacion') return next();
  if (mod.status !== 'draft') { flash(req, 'danger', 'El padrón solo se puede cambiar mientras la votación está en borrador.'); return res.redirect('/app/m/' + mod.id); }
  const emails = [...new Set((String(req.body.padron || '').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || []))].slice(0, 20000);
  if (!emails.length) { flash(req, 'danger', 'No se encontró ningún correo en el padrón.'); return res.redirect('/app/m/' + mod.id); }
  const project = db.get('SELECT * FROM projects WHERE id = ?', mod.project_id);
  let sheetId = mod.sheet_id;
  const rows = [['Correo habilitado'], ...emails.map((e) => [e])];
  if (!sheetId) sheetId = await store.createSheet(req.user.id, project.folder_id, `${mod.title} - Padrón`, []);
  await store.writeRows(req.user.id, sheetId, rows);
  db.tx(() => {
    db.run('DELETE FROM voters WHERE module_id = ?', mod.id);
    for (const e of emails) db.run('INSERT INTO voters (module_id, email_hash) VALUES (?, ?)', mod.id, hmac(`${mod.id}:${e}`, 'voter'));
    db.run('UPDATE modules SET sheet_id = ? WHERE id = ?', sheetId, mod.id);
  });
  flash(req, 'success', `Padrón cargado: ${emails.length} personas habilitadas.`);
  res.redirect('/app/m/' + mod.id);
}));

r.post('/m/:id/status', wrap(async (req, res, next) => {
  const mod = ownModule(req);
  if (!mod) return next();
  const to = req.body.status, back = '/app/m/' + mod.id, c = mod.config;
  const fail = (msg) => { flash(req, 'danger', msg); res.redirect(back); };
  if (!['open', 'closed'].includes(to)) return res.redirect(back);
  if (mod.type === 'votacion') {
    // Una votación solo avanza: borrador -> abierta -> cerrada.
    if (to === 'open') {
      if (mod.status !== 'draft') return fail('Una votación cerrada no se puede reabrir.');
      if (!c.question || (c.options || []).length < 2) return fail('Definí la pregunta y al menos dos opciones.');
      if (!L.voteStats(mod).total) return fail('Cargá el padrón de habilitados antes de abrir.');
      if (!mailer.canSend(req.user)) return fail('Conectá Gmail para poder enviar los códigos de verificación.');
    } else {
      if (mod.status !== 'open') return res.redirect(back);
      if (req.body.confirm !== 'CERRAR') return fail('Para cerrar la votación escribí CERRAR en el cuadro de confirmación.');
      const project = db.get('SELECT * FROM projects WHERE id = ?', mod.project_id);
      db.run("UPDATE modules SET status = 'closed' WHERE id = ?", mod.id);
      db.run('DELETE FROM otps WHERE module_id = ?', mod.id);
      const t = L.tally(mod), s = L.voteStats(mod);
      const receipts = shuffle(db.all('SELECT receipt FROM ballots WHERE module_id = ?', mod.id).map((x) => x.receipt)).sort();
      const rows = [['Votación', mod.title], ['Pregunta', c.question], ['Cierre', L.nowStamp()], ['Habilitados', s.total], ['Votos emitidos', t.total], [],
        ['Opción', 'Votos', '%'], ...t.rows.map((x) => [x.option, x.votes, x.pct]), [],
        ['Comprobantes de los votos contados (no indican la opción elegida)'], ...receipts.map((x) => [x])];
      const sid = await store.createSheet(req.user.id, project.folder_id, `${mod.title} - Resultados`, []);
      await store.writeRows(req.user.id, sid, rows);
      c.resultsSheetId = sid;
      db.run('UPDATE modules SET config = ? WHERE id = ?', JSON.stringify(c), mod.id);
      flash(req, 'success', 'Votación cerrada. Los resultados quedaron guardados en tu Drive.');
      return res.redirect(back);
    }
  } else if (to === 'open') {
    if (!(c.fields || []).length) return fail('Agregá al menos un campo al formulario.');
    if (mod.type === 'turnos' && !L.turnosState(mod).total) return fail('Definí al menos un día y un horario de atención.');
  }
  db.run('UPDATE modules SET status = ? WHERE id = ?', to, mod.id);
  flash(req, 'success', to === 'open' ? 'Publicado. Ya podés compartir el enlace.' : 'Cerrado. Ya no se reciben respuestas.');
  res.redirect(back);
}));

r.get('/outbox', (req, res, next) => {
  if (cfg.googleMode) return next();
  res.render('app/outbox', { mails: db.all('SELECT * FROM outbox ORDER BY id DESC LIMIT 50') });
});
module.exports = r;
