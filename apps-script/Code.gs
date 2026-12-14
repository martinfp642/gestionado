/**
 * Gestionado — conector (Google Apps Script)
 *
 * Este script corre en TU cuenta de Google. Recibe lo que envían las personas que
 * completan un formulario, reservan un turno o votan, y lo guarda en las hojas de
 * cálculo de tu carpeta «Gestionado Archivos». Solo toca archivos de esa carpeta.
 * También atiende a los miembros de tu institución (inventario, solicitudes y
 * bitácora del laboratorio), comprobando su cuenta de Google y su rol.
 *
 * Instalación: Implementar → Nueva implementación → Aplicación web →
 *   «Ejecutar como: Yo» y «Quién tiene acceso: Cualquier usuario».
 */
var ROOT = 'Gestionado Archivos';
var VERSION = 4;
// ID de cliente de Gestionado (es público): solo se aceptan inicios de sesión emitidos para este sitio.
var CLIENT_ID = '18740301115-uk8ads2rrp5r5vqmijbk03ijjng5mk5b.apps.googleusercontent.com';
var BLANK = 'Voto en blanco';
var CONFIG_SHEET = '_gestionado';
var DATA_SHEET = 'Respuestas';
var ROLL_SHEET = 'Padrón';

function doGet() { return out({ ok: true, gestionado: VERSION }); }

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var fn = ACTIONS[req.a];
    if (!fn) throw fail('Acción desconocida.');
    var res = fn(req) || {};
    res.ok = true;
    return out(res);
  } catch (err) {
    if (!err.user) console.error(err);
    return out({ ok: false, error: err.user ? err.message : 'No pudimos completar la operación. Probá de nuevo en unos minutos.', fields: err.fields || null, code: err.code || null });
  }
}

var ACTIONS = {
  ping: function () { return { gestionado: VERSION }; },
  info: info, submit: submit, book: book,
  voteCode: voteCode, voteVerify: voteVerify, voteCast: voteCast,
  instPublic: instPublic, instLogin: instLogin, instMe: instMe, lab: lab,
  instScan: instScan, instImport: instImport, horario: horario
};

// ---------- utilidades ----------
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail(message, fields) { var e = new Error(message); e.user = true; e.fields = fields || null; return e; }
function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 500); }
function props() { return PropertiesService.getScriptProperties(); }
function cache() { return CacheService.getScriptCache(); }
function now() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'); }
// El apóstrofo inicial obliga a la hoja a guardar texto literal: nunca una fórmula, ni una fecha o número reinterpretado.
function txt(v) { return "'" + String(v == null ? '' : v); }
function hex(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function secret() {
  var s = props().getProperty('secret');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props().setProperty('secret', s); }
  return s;
}
function hmac(text) { return hex(Utilities.computeHmacSha256Signature(String(text), secret())); }
function withLock(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/** Abre un módulo solo si es una hoja de Gestionado dentro de «Gestionado Archivos/<proyecto>/». */
function openModule(id) {
  id = str(id, 100);
  if (!/^[\w-]{10,}$/.test(id)) throw fail('El enlace no es válido.');
  var c = cache(), key = 'ok:' + id;
  if (!c.get(key)) {
    var okPlace = false;
    try {
      var p = DriveApp.getFileById(id).getParents();
      if (p.hasNext()) { var r = p.next().getParents(); okPlace = r.hasNext() && r.next().getName() === ROOT; }
    } catch (err) { okPlace = false; }
    if (!okPlace) throw fail('El enlace no es válido.');
    c.put(key, '1', 21600);
  }
  var ss = SpreadsheetApp.openById(id), sh = ss.getSheetByName(CONFIG_SHEET);
  if (!sh) throw fail('El enlace no es válido.');
  var meta;
  try { meta = JSON.parse(sh.getRange(1, 1).getValue()); } catch (err) { throw fail('El enlace no es válido.'); }
  meta.config = meta.config || {};
  return { id: id, ss: ss, meta: meta };
}
function requireOpen(m, type) {
  if (m.meta.type !== type) throw fail('El enlace no es válido.');
  if (m.meta.status !== 'open') throw fail(m.meta.status === 'closed' ? 'Ya no se reciben respuestas.' : 'Todavía no está disponible.');
}

// Valida las respuestas contra los campos definidos; devuelve los valores en orden.
function validate(fields, body) {
  var values = [], errors = {}, bad = false;
  body = body || {};
  (fields || []).forEach(function (f) {
    var v = str(body[f.id], f.type === 'textarea' ? 5000 : 500);
    if (f.type === 'checkbox') v = body[f.id] ? 'Sí' : '';
    if (!v) {
      if (f.required) { errors[f.id] = 'Este dato es obligatorio.'; bad = true; }
      values.push(f.type === 'checkbox' ? 'No' : '');
      return;
    }
    var e = null;
    if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) e = 'El correo no parece válido.';
    if (f.type === 'number' && !/^-?\d+([.,]\d+)?$/.test(v)) e = 'Ingresá un número.';
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) e = 'Fecha inválida.';
    if ((f.type === 'select' || f.type === 'radio') && (f.options || []).indexOf(v) < 0) e = 'Elegí una de las opciones.';
    if (f.type === 'horario' && !horarioOk(v, f)) e = 'Marcá tu disponibilidad en la grilla.';
    if (e) { errors[f.id] = e; bad = true; }
    values.push(v);
  });
  if (bad) throw fail('Revisá los datos marcados.', errors);
  return values;
}

// Disponibilidad horaria: un carácter por módulo (s, p o n) y los días separados por «|».
// Las dimensiones salen siempre del campo guardado, nunca de lo que envía el navegador.
function horarioOk(v, f) {
  var d = Array.isArray(f.days) ? Math.min(f.days.length, 7) : 0, p = Array.isArray(f.periods) ? Math.min(f.periods.length, 20) : 0;
  if (!d || !p) return false;
  return new RegExp('^[spn]{' + p + '}(\\|[spn]{' + p + '}){' + (d - 1) + '}$').test(v);
}

// ---------- horario publicado (solo lectura) ----------
// Devuelve un archivo JSON del Drive del organizador solo si el propio archivo dice que está compartido.
function horario(req) {
  var no = 'Este horario no está publicado.', id = str(req.f, 100), parsed = null;
  if (!/^[\w-]{10,80}$/.test(id)) throw fail(no);
  try {
    var file = DriveApp.getFileById(id);
    if (file.isTrashed() || file.getSize() > 5 * 1024 * 1024) throw new Error('no');
    var text = file.getBlob().getDataAsString();
    if (text.length > 5 * 1024 * 1024) throw new Error('no');
    parsed = JSON.parse(text);
  } catch (err) { throw fail(no); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.schema !== 1 || parsed.shared !== true) throw fail(no);
  return { project: parsed };
}

// ---------- información pública de un módulo ----------
function info(req) {
  var m = openModule(req.m), meta = m.meta;
  var o = { type: meta.type, title: meta.title, description: meta.description || '', status: meta.status, config: meta.config };
  if (meta.type === 'turnos') o.taken = takenSlots(m.ss);
  if (meta.type === 'votacion') {
    o.vote = { total: roll(m.ss).length, voted: Number(props().getProperty('v:' + m.id + ':n') || 0) };
    if (meta.status === 'closed') {
      props().setProperty('v:' + m.id + ':x', '1'); // cierre definitivo: no se aceptan más votos aunque se reabra
      o.results = JSON.parse(props().getProperty('v:' + m.id + ':t') || '{}');
    }
  }
  return o;
}

// ---------- formularios ----------
function submit(req) {
  var m = openModule(req.m);
  requireOpen(m, 'form');
  var values = validate(m.meta.config.fields, req.values);
  m.ss.getSheetByName(DATA_SHEET).appendRow([txt(now())].concat(values.map(txt)));
  return {};
}

// ---------- turnos ----------
function slotTimes(c) {
  var out = [], step = Math.max(5, Number(c.slotMinutes) || 15);
  var mins = function (s) { var p = String(s).split(':'); return Number(p[0]) * 60 + Number(p[1]); };
  (c.ranges || []).forEach(function (r) {
    for (var t = mins(r.from); t + step <= mins(r.to); t += step) {
      var s = ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60)).slice(-2);
      if (out.indexOf(s) < 0) out.push(s);
    }
  });
  return out.sort();
}
function takenSlots(ss) {
  var sh = ss.getSheetByName(DATA_SHEET), n = sh.getLastRow(), taken = {};
  if (n < 2) return taken;
  sh.getRange(2, 3, n - 1, 2).getDisplayValues().forEach(function (r) {
    var k = r[0] + ' ' + r[1];
    taken[k] = (taken[k] || 0) + 1;
  });
  return taken;
}
function book(req) {
  var m = openModule(req.m);
  requireOpen(m, 'turnos');
  var c = m.meta.config, slot = str(req.slot, 20), parts = slot.split(' ');
  if ((c.dates || []).indexOf(parts[0]) < 0 || slotTimes(c).indexOf(parts[1]) < 0) throw fail('Elegí un día y un horario.');
  var values = validate(c.fields, req.values);
  var code = Utilities.getUuid().replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
  // El candado garantiza que dos personas no tomen a la vez el último lugar de una franja.
  return withLock(function () {
    var used = takenSlots(m.ss)[slot] || 0;
    if (used >= Math.max(1, Number(c.capacity) || 1)) throw fail('Ese horario se acaba de completar. Elegí otro, por favor.');
    m.ss.getSheetByName(DATA_SHEET).appendRow([txt(now()), txt(code), txt(parts[0]), txt(parts[1])].concat(values.map(txt)));
    return { code: code, date: parts[0], time: parts[1] };
  });
}

// ---------- votación ----------
// Anonimato: en ninguna hoja se anota quién votó ni qué votó cada persona. El script guarda
// solo (a) huellas de los correos que ya votaron y (b) el total de votos de cada opción.
// No existe un registro voto por voto, ni fechas: no hay nada que permita unir persona y voto.
function roll(ss) {
  var sh = ss.getSheetByName(ROLL_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues()
    .map(function (r) { return String(r[0]).trim().toLowerCase(); }).filter(String);
}
function voterHash(id, email) { return hmac(id + ':' + email).slice(0, 16); }
function bucketKey(id, h) { return 'v:' + id + ':b:' + h.slice(0, 2); }
function hasVoted(id, h) { return JSON.parse(props().getProperty(bucketKey(id, h)) || '[]').indexOf(h) >= 0; }
function voteOpen(m) {
  requireOpen(m, 'votacion');
  if (props().getProperty('v:' + m.id + ':x')) throw fail('La votación ya fue cerrada.');
}
function ballotOptions(c) { return (c.options || []).concat(c.allowBlank ? [BLANK] : []); }

function voteCode(req) {
  var m = openModule(req.m);
  voteOpen(m);
  var email = str(req.email, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail('Ingresá un correo válido.');
  // La respuesta es la misma esté o no el correo en el padrón: no se revela quién está habilitado.
  if (roll(m.ss).indexOf(email) < 0) return {};
  var h = voterHash(m.id, email), c = cache(), key = 'o:' + m.id + ':' + h;
  var prev = JSON.parse(c.get(key) || 'null');
  if (hasVoted(m.id, h)) {
    if (!prev) {
      c.put(key, JSON.stringify({ c: '', a: 99, s: 99 }), 600);
      MailApp.sendEmail(email, 'Votación: ' + m.meta.title, 'Hola.\n\nAlguien pidió un código para votar en «' + m.meta.title + '» con este correo, pero ya hay un voto registrado para este correo y no es posible votar de nuevo.\n\nSi no fuiste vos, no tenés que hacer nada.');
    }
    return {};
  }
  if (prev && prev.s >= 3) return {};
  var code = ('000000' + (parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 1000000)).slice(-6);
  c.put(key, JSON.stringify({ c: hmac('otp:' + m.id + ':' + code), a: 0, s: prev ? prev.s + 1 : 1 }), 600);
  MailApp.sendEmail(email, 'Tu código para votar: ' + code, 'Hola.\n\nTu código de verificación para votar en «' + m.meta.title + '» es:\n\n    ' + code + '\n\nVence en 10 minutos. No lo compartas con nadie.\nSi no pediste este código, ignorá este mensaje.');
  return {};
}

function voteVerify(req) {
  var m = openModule(req.m);
  voteOpen(m);
  var email = str(req.email, 200).toLowerCase(), h = voterHash(m.id, email), c = cache(), key = 'o:' + m.id + ':' + h;
  var otp = JSON.parse(c.get(key) || 'null');
  if (!otp || otp.a >= 5) throw fail('El código no es válido o venció. Volvé a empezar para pedir uno nuevo.');
  var code = str(req.code, 12).replace(/\D/g, '');
  if (hmac('otp:' + m.id + ':' + code) !== otp.c) {
    otp.a++;
    c.put(key, JSON.stringify(otp), 600);
    throw fail('El código no coincide. Revisalo e intentá de nuevo.');
  }
  c.remove(key);
  var token = Utilities.getUuid() + Utilities.getUuid();
  c.put('k:' + token, JSON.stringify({ m: m.id, h: h }), 1200);
  return { token: token };
}

function voteCast(req) {
  var m = openModule(req.m);
  voteOpen(m);
  var c = cache(), token = str(req.token, 100), s = JSON.parse(c.get('k:' + token) || 'null');
  if (!s || s.m !== m.id) throw fail('La sesión de voto venció. Volvé a empezar.');
  var choice = str(req.choice, 200);
  if (ballotOptions(m.meta.config).indexOf(choice) < 0) throw fail('Elegí una opción.');
  return withLock(function () {
    var p = props(), bk = bucketKey(m.id, s.h), bucket = JSON.parse(p.getProperty(bk) || '[]');
    if (bucket.indexOf(s.h) >= 0) throw fail('Ya hay un voto registrado para este correo. No es posible votar dos veces.');
    if (p.getProperty('v:' + m.id + ':x')) throw fail('La votación ya fue cerrada.');
    var tally = JSON.parse(p.getProperty('v:' + m.id + ':t') || '{}');
    tally[choice] = (tally[choice] || 0) + 1;
    bucket.push(s.h);
    bucket.sort(); // el orden guardado no refleja el orden en que se votó
    p.setProperty(bk, JSON.stringify(bucket));
    p.setProperty('v:' + m.id + ':t', JSON.stringify(tally));
    p.setProperty('v:' + m.id + ':n', String(Number(p.getProperty('v:' + m.id + ':n') || 0) + 1));
    c.remove('k:' + token);
    return {};
  });
}


// =====================================================================================
// Institución: miembros con rol que usan el inventario, las solicitudes y la bitácora.
// Cada pedido trae una sesión; el rol y los laboratorios se vuelven a leer en cada uno,
// así un cambio de permisos en el panel rige de inmediato.
// =====================================================================================
var INST = {
  'Miembros': ['Correo', 'Nombre', 'Rol', 'Laboratorios'],
  'Inventario': ['ID', 'Laboratorio', 'Nombre', 'Cantidad', 'Estado', 'Categoría', 'Descripción', 'Ubicación', 'Foto', 'Bueno', 'Regular', 'Fuera de servicio'],
  'Categorías': ['Laboratorio', 'Nombre'],
  'Movimientos': ['ID', 'Fecha', 'Laboratorio', 'Tipo', 'ID del elemento', 'Elemento', 'Cantidad', 'Motivo', 'Usuario'],
  'Solicitudes': ['ID', 'Fecha', 'Laboratorio', 'Práctica', 'Desde', 'Hasta', 'Días y horas', 'Materiales', 'Materiales adicionales', 'Docente', 'Correo', 'Estado', 'Observaciones', 'Preparada por', 'Foto'],
  'Bitácora': ['ID', 'Fecha', 'Laboratorio', 'Tipo', 'Tarea', 'Materiales', 'Responsable', 'Observaciones', 'Registrado por']
};
var ROLES = ['Admin', 'Preparador', 'Docente'];
var BAJA = 'Dado de baja';

function denied(message) { var e = fail(message); e.code = 'auth'; return e; }
function newId() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function today() { return now().slice(0, 10); }
function num(v) { var n = parseInt(v, 10); return isNaN(n) || n < 0 ? 0 : Math.min(n, 1000000); }

function openInst(id) {
  var m = openModule(id);
  if (m.meta.type !== 'inst') throw fail('El enlace no es válido.');
  m.meta.labs = m.meta.labs || [];
  m.meta.modules = m.meta.modules || {};
  return m;
}
function table(m, name) {
  var sh = m.ss.getSheetByName(name);
  if (!sh) { sh = m.ss.insertSheet(name); sh.appendRow(INST[name]); }
  else if (sh.getLastRow() < 1) sh.appendRow(INST[name]);
  return sh;
}
function rowsOf(m, name) {
  var sh = table(m, name), n = sh.getLastRow();
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, INST[name].length).getDisplayValues();
}
function findRow(m, name, id) {
  var rows = rowsOf(m, name);
  for (var i = 0; i < rows.length; i++) if (rows[i][0] === id) return { n: i + 2, row: rows[i] };
  return null;
}
function putRow(m, name, n, values) { table(m, name).getRange(n, 1, 1, values.length).setValues([values]); }
function cell(v) { return typeof v === 'number' ? v : txt(v); }
function addRow(m, name, values) { table(m, name).appendRow(values.map(cell)); }

// ---------- quién es quién ----------
function ownerEmail() { try { return String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (err) { return ''; } }
function memberOf(m, email) {
  if (email && email === ownerEmail()) return { email: email, name: 'Administración', role: 'Admin', labs: m.meta.labs.slice() };
  var rows = rowsOf(m, 'Miembros');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() !== email) continue;
    var role = ROLES.indexOf(rows[i][2]) < 0 ? 'Docente' : rows[i][2];
    var own = String(rows[i][3]).split(',').map(function (x) { return x.trim(); });
    return { email: email, name: rows[i][1] || email, role: role,
      labs: role === 'Admin' ? m.meta.labs.slice() : m.meta.labs.filter(function (l) { return own.indexOf(l) >= 0; }) };
  }
  return null;
}
function membersWith(m, role, labName) {
  return rowsOf(m, 'Miembros').filter(function (r) {
    return r[2] === role && String(r[3]).split(',').map(function (x) { return x.trim(); }).indexOf(labName) >= 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r[0]);
  }).map(function (r) { return String(r[0]).trim(); });
}
var NEEDS_AUTH = 'Al conector le falta un permiso. Quien lo instaló tiene que abrir el editor de Apps Script, ejecutar la función «autorizar», aceptar los permisos y volver a implementar una versión nueva.';
/** Comprueba con Google que el inicio de sesión es auténtico y fue emitido para Gestionado. */
function verifyGoogle(credential) {
  var bad = 'No pudimos comprobar tu cuenta de Google. Volvé a iniciar sesión.', j, r;
  // Si falla el pedido en sí (y no la respuesta de Google), al conector le falta el permiso para conectarse:
  // pasa cuando se pegó el código nuevo sin ejecutar «autorizar».
  try { r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(str(credential, 5000)), { muteHttpExceptions: true }); }
  catch (err) { console.error(err); throw fail(NEEDS_AUTH); }
  try {
    if (r.getResponseCode() !== 200) throw new Error('rechazado');
    j = JSON.parse(r.getContentText());
  } catch (err) { throw denied(bad); }
  if (j.aud !== CLIENT_ID || String(j.email_verified) !== 'true' || !j.email) throw denied(bad);
  return String(j.email).toLowerCase();
}
function instView(m) { return { name: m.meta.name || 'Institución', labs: m.meta.labs, modules: m.meta.modules }; }
function instPublic(req) { return { name: openInst(req.i).meta.name || 'Institución' }; }
function instLogin(req) {
  var m = openInst(req.i), email = verifyGoogle(req.credential), me = memberOf(m, email);
  if (!me) throw denied('El correo ' + email + ' no está habilitado en esta institución. Pedile acceso a quien la administra.');
  var t = Utilities.getUuid() + Utilities.getUuid();
  cache().put('s:' + t, JSON.stringify({ i: m.id, e: email }), 21600);
  return { t: t, me: me, inst: instView(m) };
}
function sessionOf(req) {
  var raw = cache().get('s:' + str(req.t, 100));
  if (!raw) throw denied('Tu sesión venció. Volvé a iniciar sesión.');
  var s = JSON.parse(raw), m = openInst(s.i), me = memberOf(m, s.e);
  if (!me) throw denied('Tu correo ya no está habilitado en esta institución.');
  return { m: m, me: me };
}
function instMe(req) { var c = sessionOf(req); return { me: c.me, inst: instView(c.m) }; }

// ---------- operaciones del laboratorio ----------
function lab(req) {
  var c = sessionOf(req), op = LAB[req.op];
  if (!op) throw fail('Acción desconocida.');
  if (!c.m.meta.modules[op.module]) throw fail('Ese módulo no está habilitado en tu institución.');
  c.lab = str(req.lab, 100);
  if (c.me.labs.indexOf(c.lab) < 0) throw fail('No tenés acceso a ese laboratorio.');
  if (op.prep && c.me.role === 'Docente') throw fail('Tu rol no permite hacer eso.');
  return op.write ? withLock(function () { return op.run(c, req); }) : op.run(c, req);
}
function mine(c, name) { return rowsOf(c.m, name).filter(function (r) { return r[INST[name].indexOf('Laboratorio')] === c.lab; }); }
function itemOut(r) {
  return { id: r[0], nombre: r[2], cantidad: num(r[3]), estado: r[4], categoria: r[5], descripcion: r[6], ubicacion: r[7], foto: r[8],
    bueno: r[9] === '' ? null : num(r[9]), regular: r[10] === '' ? null : num(r[10]), fuera: r[11] === '' ? null : num(r[11]) };
}
function cats(c) { return mine(c, 'Categorías').map(function (r) { return r[1]; }); }
function ownItem(c, id) {
  var f = findRow(c.m, 'Inventario', str(id, 40));
  if (!f || f.row[1] !== c.lab) throw fail('No encontramos ese elemento.');
  return f;
}
function addMov(c, tipo, id, nombre, cantidad, motivo) {
  addRow(c.m, 'Movimientos', [newId(), now(), c.lab, tipo, id, nombre, cantidad, motivo, c.me.name]);
}
/** Guarda una foto en la carpeta de la institución y devuelve su dirección. */
function savePhoto(c, data, name) {
  var mt = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(data || ''));
  if (!mt) return '';
  if (mt[2].length > 4000000) throw fail('La foto es demasiado grande.');
  var folder = DriveApp.getFileById(c.m.id).getParents().next();
  var f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(mt[2]), mt[1], name));
  try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (err) { /* el dominio no permite compartir por enlace */ }
  return 'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w800';
}
function photoOf(c, value, old, name) {
  value = String(value || '');
  if (value.indexOf('data:') === 0) return savePhoto(c, value, name);
  return value === old ? old : (value === '' ? '' : old);
}
function itemValues(c, id, it, foto) {
  var nombre = str(it.nombre, 200), cantidad = num(it.cantidad), dist = it.bueno != null && it.bueno !== '';
  if (!nombre) throw fail('El nombre es obligatorio.');
  var categoria = str(it.categoria, 100);
  if (cats(c).indexOf(categoria) < 0) throw fail('Elegí una categoría de la lista.');
  if (dist && num(it.bueno) + num(it.regular) + num(it.fuera) !== cantidad) throw fail('La suma por estado de conservación tiene que coincidir con la cantidad total.');
  var estado = it.estado === 'Reparación' ? 'Reparación' : 'Funcionamiento';
  return [id, c.lab, nombre, cantidad, estado, categoria, str(it.descripcion, 1000), str(it.ubicacion, 200), foto,
    dist ? num(it.bueno) : '', dist ? num(it.regular) : '', dist ? num(it.fuera) : ''];
}
function mail(to, subject, body, cc) {
  if (!to) return false;
  try { MailApp.sendEmail(to, subject, body, cc ? { cc: cc } : {}); return true; } catch (err) { console.error(err); return false; }
}
function solOut(r) {
  return { id: r[0], fecha: r[1], practica: r[3], desde: r[4], hasta: r[5], dias: r[6], materiales: r[7], extra: r[8], docente: r[9], correo: r[10],
    estado: r[11], observaciones: r[12], preparador: r[13], foto: r[14] };
}

var LAB = {
  // --- inventario ---
  inv: { module: 'inventario', run: function (c) {
    return { items: mine(c, 'Inventario').filter(function (r) { return r[4] !== BAJA; }).map(itemOut), cats: cats(c) };
  } },
  invSave: { module: 'inventario', prep: true, write: true, run: function (c, req) {
    var it = req.item || {}, id = str(it.id, 40);
    if (id) {
      var f = ownItem(c, id);
      putRow(c.m, 'Inventario', f.n, itemValues(c, id, it, photoOf(c, it.foto, f.row[8], 'elemento-' + id + '.jpg')).map(cell));
    } else {
      id = newId();
      var v = itemValues(c, id, it, photoOf(c, it.foto, '', 'elemento-' + id + '.jpg'));
      addRow(c.m, 'Inventario', v);
      if (v[3] > 0) addMov(c, 'Alta', id, v[2], v[3], 'Alta inicial en el inventario');
    }
    return { id: id };
  } },
  invDelete: { module: 'inventario', prep: true, write: true, run: function (c, req) {
    var f = ownItem(c, req.id), row = f.row.slice();
    addMov(c, 'Baja', row[0], row[2], num(row[3]), 'Dado de baja desde el inventario');
    row[3] = num(row[3]); row[4] = BAJA;
    putRow(c.m, 'Inventario', f.n, row.map(cell));
    return {};
  } },
  invImport: { module: 'inventario', prep: true, write: true, run: function (c, req) {
    var list = (req.rows || []).slice(0, 500), known = cats(c), n = 0;
    var rows = rowsOf(c.m, 'Inventario');
    list.forEach(function (it) {
      var nombre = str(it.nombre, 200); if (!nombre) return;
      var categoria = str(it.categoria, 100) || 'Otros';
      if (known.indexOf(categoria) < 0) { addRow(c.m, 'Categorías', [c.lab, categoria]); known.push(categoria); }
      var at = -1;
      for (var i = 0; i < rows.length; i++) if (rows[i][1] === c.lab && rows[i][2].toLowerCase() === nombre.toLowerCase()) { at = i; break; }
      var estado = it.estado === 'Reparación' ? 'Reparación' : 'Funcionamiento';
      if (at >= 0) {
        var r = rows[at].slice(); r[3] = num(it.cantidad); r[4] = estado; r[5] = categoria; r[6] = str(it.descripcion, 1000); r[7] = str(it.ubicacion, 200);
        r[9] = r[10] = r[11] = '';
        putRow(c.m, 'Inventario', at + 2, r.map(cell));
      } else {
        var v = [newId(), c.lab, nombre, num(it.cantidad), estado, categoria, str(it.descripcion, 1000), str(it.ubicacion, 200), '', '', '', ''];
        addRow(c.m, 'Inventario', v); rows.push(v.map(String));
      }
      n++;
    });
    return { count: n };
  } },
  // --- categorías ---
  catSave: { module: 'inventario', prep: true, write: true, run: function (c, req) {
    var name = str(req.name, 100), old = str(req.old, 100), all = cats(c);
    if (!name) throw fail('Escribí el nombre de la categoría.');
    if (all.indexOf(name) >= 0) throw fail('Ya existe una categoría con ese nombre.');
    if (!old) { addRow(c.m, 'Categorías', [c.lab, name]); return {}; }
    var cr = rowsOf(c.m, 'Categorías'), found = false;
    for (var i = 0; i < cr.length; i++) if (cr[i][0] === c.lab && cr[i][1] === old) { putRow(c.m, 'Categorías', i + 2, [c.lab, name].map(cell)); found = true; break; }
    if (!found) throw fail('No encontramos esa categoría.');
    var inv = rowsOf(c.m, 'Inventario');
    for (var k = 0; k < inv.length; k++) if (inv[k][1] === c.lab && inv[k][5] === old) table(c.m, 'Inventario').getRange(k + 2, 6).setValue(txt(name));
    return {};
  } },
  catDelete: { module: 'inventario', prep: true, write: true, run: function (c, req) {
    var name = str(req.name, 100);
    if (mine(c, 'Inventario').some(function (r) { return r[5] === name && r[4] !== BAJA; })) throw fail('Hay elementos que usan esa categoría. Cambiales la categoría antes de eliminarla.');
    var cr = rowsOf(c.m, 'Categorías');
    for (var i = 0; i < cr.length; i++) if (cr[i][0] === c.lab && cr[i][1] === name) { table(c.m, 'Categorías').deleteRow(i + 2); return {}; }
    throw fail('No encontramos esa categoría.');
  } },
  // --- altas y bajas ---
  movs: { module: 'inventario', prep: true, run: function (c) {
    return { movs: mine(c, 'Movimientos').map(function (r) { return { id: r[0], fecha: r[1], tipo: r[3], elemento: r[5], cantidad: num(r[6]), motivo: r[7], usuario: r[8] }; }).reverse() };
  } },
  movAdd: { module: 'inventario', prep: true, write: true, run: function (c, req) {
    var f = ownItem(c, req.id), tipo = req.tipo === 'Baja' ? 'Baja' : 'Alta', n = num(req.cantidad), motivo = str(req.motivo, 500);
    if (n < 1) throw fail('La cantidad tiene que ser mayor que cero.');
    if (!motivo) throw fail('Escribí el motivo.');
    var row = f.row.slice(), actual = num(row[3]);
    if (tipo === 'Baja' && n > actual) throw fail('No se pueden dar de baja ' + n + ': solo hay ' + actual + '.');
    row[3] = tipo === 'Alta' ? actual + n : actual - n;
    row[9] = row[10] = row[11] = ''; // la distribución por estado deja de coincidir: se vuelve a cargar al editar
    putRow(c.m, 'Inventario', f.n, row.map(cell));
    addMov(c, tipo, row[0], row[2], n, motivo);
    return { cantidad: row[3] };
  } },
  // --- solicitudes de práctica ---
  sols: { module: 'solicitudes', run: function (c) {
    var all = mine(c, 'Solicitudes').map(solOut).reverse();
    return { sols: c.me.role === 'Docente' ? all.filter(function (s) { return s.correo === c.me.email; }) : all };
  } },
  solSave: { module: 'solicitudes', write: true, run: function (c, req) {
    var s = req.sol || {}, practica = str(s.practica, 200), desde = str(s.desde, 10), hasta = str(s.hasta, 10);
    var dias = str(s.dias, 3000), materiales = str(s.materiales, 4000), extra = str(s.extra, 2000);
    if (!practica) throw fail('Escribí el nombre de la práctica.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || desde > hasta) throw fail('Revisá las fechas: la de inicio tiene que ser anterior a la de fin.');
    if (!dias) throw fail('Elegí al menos un día con sus horas.');
    if (!materiales && !extra) throw fail('Indicá al menos un material.');
    var id = newId();
    addRow(c.m, 'Solicitudes', [id, now(), c.lab, practica, desde, hasta, dias, materiales, extra, c.me.name, c.me.email, 'Pendiente', '', '', '']);
    var sent = mail(membersWith(c.m, 'Preparador', c.lab).join(','), 'Nueva solicitud de práctica: ' + practica,
      'Hay una nueva solicitud de materiales para el laboratorio ' + c.lab + '.\n\nPráctica: ' + practica + '\nDocente: ' + c.me.name + ' (' + c.me.email + ')\nPeríodo: ' + desde + ' a ' + hasta +
      '\nDías y horas:\n' + dias + '\n\nMateriales:\n' + (materiales || '—') + (extra ? '\n\nMateriales adicionales:\n' + extra : '') +
      '\n\nCuando esté lista, marcala como preparada en Gestionado.', c.me.email);
    return { id: id, mail: sent };
  } },
  solReady: { module: 'solicitudes', prep: true, write: true, run: function (c, req) {
    var f = findRow(c.m, 'Solicitudes', str(req.id, 40));
    if (!f || f.row[2] !== c.lab) throw fail('No encontramos esa solicitud.');
    if (f.row[11] === 'Preparada') throw fail('Esa solicitud ya estaba marcada como preparada.');
    var row = f.row.slice(), obs = str(req.obs, 2000);
    row[11] = 'Preparada'; row[12] = obs; row[13] = c.me.name; row[14] = savePhoto(c, req.foto, 'preparada-' + row[0] + '.jpg');
    putRow(c.m, 'Solicitudes', f.n, row.map(cell));
    addRow(c.m, 'Bitácora', [newId(), today(), c.lab, 'Práctica preparada', row[3], row[7], row[9], obs || 'Solicitud preparada', c.me.name]);
    var sent = mail(row[10], 'Práctica preparada: ' + row[3],
      'Hola, ' + row[9] + '.\n\nLos materiales de tu solicitud ya están preparados.\n\nPráctica: ' + row[3] + '\nLaboratorio: ' + c.lab + '\nDías y horas:\n' + row[6] +
      '\n\nMateriales:\n' + (row[7] || '—') + (row[8] ? '\n\nMateriales adicionales:\n' + row[8] : '') + '\n\nObservaciones de quien preparó:\n' + (obs || 'Sin observaciones') +
      '\n\nPreparó: ' + c.me.name, c.me.email);
    return { mail: sent };
  } },
  // --- bitácora ---
  bits: { module: 'bitacora', prep: true, run: function (c) {
    return { bits: mine(c, 'Bitácora').map(function (r) { return { id: r[0], fecha: r[1], tipo: r[3], tarea: r[4], items: r[5], responsable: r[6], observaciones: r[7], autor: r[8] }; })
      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; }) };
  } },
  bitSave: { module: 'bitacora', prep: true, write: true, run: function (c, req) {
    var b = req.bit || {}, fecha = str(b.fecha, 10), tarea = str(b.tarea, 300), responsable = str(b.responsable, 200), id = str(b.id, 40);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw fail('Elegí la fecha.');
    if (!tarea || !responsable) throw fail('Completá la tarea y el responsable.');
    var v = [id || newId(), fecha, c.lab, str(b.tipo, 60) || 'Otro', tarea, str(b.items, 3000), responsable, str(b.observaciones, 3000), c.me.name];
    if (id) { var f = findRow(c.m, 'Bitácora', id); if (!f || f.row[2] !== c.lab) throw fail('No encontramos esa entrada.'); putRow(c.m, 'Bitácora', f.n, v.map(cell)); }
    else addRow(c.m, 'Bitácora', v);
    return { id: v[0] };
  } },
  bitDelete: { module: 'bitacora', prep: true, write: true, run: function (c, req) {
    var f = findRow(c.m, 'Bitácora', str(req.id, 40));
    if (!f || f.row[2] !== c.lab) throw fail('No encontramos esa entrada.');
    table(c.m, 'Bitácora').deleteRow(f.n);
    return {};
  } }
};

// =====================================================================================
// Migración desde un sistema anterior (hojas «Inventario», «Categorias», «AltasBajas»,
// «Solicitudes», «Bitacora» y «Usuarios»). Solo la puede pedir quien instaló el conector.
// Se puede repetir: lo que ya se trajo (mismo ID o mismo correo) no se duplica.
// =====================================================================================
var OLD = { inv: ['Inventario'], cats: ['Categorias', 'Categorías'], movs: ['AltasBajas', 'Altas y bajas', 'Movimientos'],
  sols: ['Solicitudes'], bits: ['Bitacora', 'Bitácora'], users: ['Usuarios'] };

/** Comprueba que el pedido viene del panel con la sesión de quien es dueño de este conector. */
function ownerOnly(req) {
  var bad = 'Solo quien instaló el conector puede hacer esto. Volvé a iniciar sesión en el panel.', email = '';
  try { UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?access_token=x', { muteHttpExceptions: true }); } catch (err) { console.error(err); throw fail(NEEDS_AUTH); }
  try {
    var tk = str(req.token, 4000);
    var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(tk), { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200 || JSON.parse(r.getContentText()).aud !== CLIENT_ID) throw new Error('rechazado');
    var a = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + tk }, muteHttpExceptions: true });
    if (a.getResponseCode() !== 200) throw new Error('rechazado');
    email = String(JSON.parse(a.getContentText()).user.emailAddress || '').toLowerCase();
  } catch (err) { throw denied(bad); }
  if (!email || email !== ownerEmail()) throw denied(bad);
}
function plain(s) {
  var from = 'áéíóúüñ', to = 'aeiouun';
  return String(s == null ? '' : s).toLowerCase().replace(/[áéíóúüñ]/g, function (c) { return to.charAt(from.indexOf(c)); }).replace(/[^a-z0-9]/g, '');
}
function oldOpen(v) {
  var m = /\/d\/([\w-]{20,})/.exec(String(v || '')) || /^([\w-]{20,})$/.exec(str(v, 200));
  if (!m) throw fail('«' + str(v, 60) + '» no parece el enlace de una hoja de cálculo de Google.');
  try { return { id: m[1], ss: SpreadsheetApp.openById(m[1]) }; }
  catch (err) { throw fail('No pudimos abrir una de las hojas. Tiene que estar en tu Drive o compartida con tu cuenta.'); }
}
function oldName(o) { try { return o.ss.getName(); } catch (err) { return 'Hoja de cálculo'; } }
function oldRead(ss, kind) {
  for (var k = 0; k < OLD[kind].length; k++) {
    var sh = ss.getSheetByName(OLD[kind][k]);
    if (!sh || sh.getLastRow() < 1) continue;
    var v = sh.getRange(1, 1, sh.getLastRow(), Math.max(1, sh.getLastColumn())).getValues();
    return { head: v[0].map(plain), rows: v.slice(1).filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); }) };
  }
  return null;
}
/** Busca el dato por el título de la columna; si no está, usa la posición que tenía en el sistema anterior. */
function pick(t, row, names, at) {
  for (var i = 0; i < names.length; i++) { var c = t.head.indexOf(names[i]); if (c >= 0) return row[c]; }
  return at != null && at < row.length ? row[at] : '';
}
function isoDate(v, time) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, Session.getScriptTimeZone(), time ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
  var s = str(v, 30), m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/.exec(s);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, time ? 16 : 10) : s;
}
function link(v) { v = str(v, 600); return /^https:\/\//.test(v) ? v : ''; }
function appendRows(m, name, rows) {
  if (!rows.length) return;
  var sh = table(m, name);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, INST[name].length).setValues(rows.map(function (r) { return r.map(cell); }));
}
function instScan(req) {
  ownerOnly(req);
  var o = oldOpen(req.url), found = {};
  Object.keys(OLD).forEach(function (k) { var t = oldRead(o.ss, k); if (t) found[k] = t.rows.length; });
  return { id: o.id, name: oldName(o), found: found };
}
function instImport(req) {
  ownerOnly(req);
  var m = openInst(req.i);
  return withLock(function () {
    var count = { inv: 0, cats: 0, movs: 0, sols: 0, bits: 0, users: 0 }, labs = m.meta.labs.slice();
    var ids = function (name) { var set = {}; rowsOf(m, name).forEach(function (r) { set[r[0]] = true; }); return set; };
    var seen = { inv: ids('Inventario'), movs: ids('Movimientos'), sols: ids('Solicitudes'), bits: ids('Bitácora'), cats: {}, users: {} };
    rowsOf(m, 'Categorías').forEach(function (r) { seen.cats[r[0] + '|' + r[1]] = true; });
    rowsOf(m, 'Miembros').forEach(function (r) { seen.users[String(r[0]).trim().toLowerCase()] = true; });
    var add = { inv: [], cats: [], movs: [], sols: [], bits: [], users: [] };
    var useLab = function (l) { l = str(l, 60).replace(/,/g, ' '); if (l && labs.indexOf(l) < 0) labs.push(l); return l; };
    var cat = function (l, name) { name = str(name, 100) || 'Otros'; if (!seen.cats[l + '|' + name]) { seen.cats[l + '|' + name] = true; add.cats.push([l, name]); count.cats++; } return name; };
    var fresh = function (kind, id) { id = str(id, 40) || newId(); if (seen[kind][id]) return ''; seen[kind][id] = true; count[kind]++; return id; };

    (req.sources || []).slice(0, 10).forEach(function (src) {
      var o = oldOpen(src.url || src.id), own = useLab(src.lab), t;
      var need = function () { if (!own) throw fail('Elegí a qué laboratorio corresponde «' + oldName(o) + '».'); return own; };
      if ((t = oldRead(o.ss, 'cats'))) t.rows.forEach(function (r) { var n = str(pick(t, r, ['nombre', 'categoria'], 1), 100); if (n) cat(need(), n); });
      if ((t = oldRead(o.ss, 'inv'))) t.rows.forEach(function (r) {
        var nombre = str(pick(t, r, ['nombre', 'elemento'], 1), 200), estado = str(pick(t, r, ['estado'], 3), 40);
        if (!nombre || estado === BAJA) return;
        var id = fresh('inv', pick(t, r, ['id'], 0)); if (!id) return;
        var d = {}, b = '', g = '', f = '';
        try { d = JSON.parse(pick(t, r, ['distribucionestados', 'distribucion'], 9) || '{}') || {}; } catch (err) { d = {}; }
        Object.keys(d).forEach(function (k) { var p = plain(k); if (p.indexOf('bueno') === 0) b = num(d[k]); else if (p.indexOf('regular') === 0) g = num(d[k]); else if (p.indexOf('fuera') === 0) f = num(d[k]); });
        var cantidad = num(pick(t, r, ['cantidad'], 2)), dist = (b !== '' || g !== '' || f !== '') && num(b) + num(g) + num(f) === cantidad;
        add.inv.push([id, need(), nombre, cantidad, /repar|fuera/i.test(estado) ? 'Reparación' : 'Funcionamiento', cat(need(), pick(t, r, ['categoria'], 4)),
          str(pick(t, r, ['descripcion'], 5), 1000), str(pick(t, r, ['ubicacion'], 7), 200), link(pick(t, r, ['foto'], 6)), dist ? num(b) : '', dist ? num(g) : '', dist ? num(f) : '']);
      });
      if ((t = oldRead(o.ss, 'movs'))) t.rows.forEach(function (r) {
        var id = fresh('movs', pick(t, r, ['id'], 0)); if (!id) return;
        add.movs.push([id, isoDate(pick(t, r, ['fecha'], 1), true), need(), /baja/i.test(pick(t, r, ['tipo'], 2)) ? 'Baja' : 'Alta', str(pick(t, r, ['elementoid'], 3), 40),
          str(pick(t, r, ['elementonombre', 'elemento'], 4), 200), num(pick(t, r, ['cantidad'], 5)), str(pick(t, r, ['motivo'], 6), 500), str(pick(t, r, ['usuario'], 7), 200)]);
      });
      if ((t = oldRead(o.ss, 'sols'))) t.rows.forEach(function (r) {
        var l = useLab(pick(t, r, ['laboratorio'], 12)) || need(), practica = str(pick(t, r, ['nombre', 'practica'], 1), 200); if (!practica) return;
        var id = fresh('sols', pick(t, r, ['id'], 0)); if (!id) return;
        var desde = isoDate(pick(t, r, ['fechainicio', 'desde'], 2)), docs = [pick(t, r, ['documentopractica'], 13), pick(t, r, ['imagenespractica'], 14)].join('|||').split('|||').map(link).filter(String);
        var extra = str(pick(t, r, ['materialesextra'], 6), 2000) + (docs.length ? '\nArchivos adjuntos:\n' + docs.join('\n') : '');
        add.sols.push([id, desde, l, practica, desde, isoDate(pick(t, r, ['fechafin', 'hasta'], 3)), String(isoDate(pick(t, r, ['fechanecesaria'], 4))).replace(/\s*\|\s*/g, '\n').slice(0, 3000),
          str(pick(t, r, ['materiales'], 5), 4000), extra.trim(), str(pick(t, r, ['docente'], 7), 200), str(pick(t, r, ['docenteemail', 'correo'], 8), 200).toLowerCase(),
          /prepar|lista|complet/i.test(pick(t, r, ['estado'], 9)) ? 'Preparada' : 'Pendiente', str(pick(t, r, ['observacionespreparador', 'observaciones'], 11), 2000), '', link(pick(t, r, ['fotopreparada'], 10))]);
      });
      if ((t = oldRead(o.ss, 'bits'))) t.rows.forEach(function (r) {
        var l = useLab(pick(t, r, ['laboratorio'], 8)) || need(), tarea = str(pick(t, r, ['practica', 'tarea'], 3), 300); if (!tarea) return;
        var id = fresh('bits', pick(t, r, ['id'], 0)); if (!id) return;
        add.bits.push([id, isoDate(pick(t, r, ['fecha'], 1)), l, str(pick(t, r, ['tipo'], 2), 60) || 'Otro', tarea, str(pick(t, r, ['items', 'materiales'], 4), 3000),
          str(pick(t, r, ['usuario', 'responsable'], 5), 200), str(pick(t, r, ['observaciones'], 6), 3000), str(pick(t, r, ['preparador'], 7), 200)]);
      });
      if (req.members && (t = oldRead(o.ss, 'users'))) t.rows.forEach(function (r) {
        var email = str(pick(t, r, ['email', 'correo'], 2), 200).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen.users[email] || email === ownerEmail()) return;
        seen.users[email] = true; count.users++;
        var role = str(pick(t, r, ['rol'], 4), 20), own2 = str(pick(t, r, ['laboratorios', 'laboratorio'], 5), 300).split(',').map(useLab).filter(String);
        add.users.push([email, str(pick(t, r, ['nombre'], 1), 80), ROLES.indexOf(role) < 0 ? 'Docente' : role, own2.join(', ')]); // la contraseña anterior no se copia
      });
    });
    appendRows(m, 'Categorías', add.cats); appendRows(m, 'Inventario', add.inv); appendRows(m, 'Movimientos', add.movs);
    appendRows(m, 'Solicitudes', add.sols); appendRows(m, 'Bitácora', add.bits); appendRows(m, 'Miembros', add.users);
    if (labs.length !== m.meta.labs.length) {
      var meta = JSON.parse(JSON.stringify(m.meta)); delete meta.config; meta.labs = labs;
      m.ss.getSheetByName(CONFIG_SHEET).getRange(1, 1).setValue(JSON.stringify(meta));
    }
    return { count: count, labs: labs };
  });
}

/** Ejecutá esta función una vez desde el editor después de actualizar el código: pide los permisos nuevos. */
function autorizar() {
  UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=x', { muteHttpExceptions: true });
  DriveApp.getRootFolder();
  return 'Listo: el conector tiene los permisos que necesita.';
}
