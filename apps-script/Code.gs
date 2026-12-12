/**
 * Gestionado — conector central (Google Apps Script)
 *
 * Se instala UNA sola vez, en una cuenta de Google dedicada a Gestionado. Recibe lo que
 * envían las personas que completan un formulario, reservan un turno o votan, y lo guarda
 * en la hoja de cálculo del organizador. Solo puede abrir las hojas que cada organizador
 * le compartió desde el panel (eso ocurre automáticamente al crear una herramienta).
 *
 * Instalación: Implementar → Nueva implementación → Aplicación web →
 *   «Ejecutar como: Yo» y «Quién tiene acceso: Cualquier usuario».
 */
var VERSION = 1;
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
    return out({ ok: false, error: err.user ? err.message : 'No pudimos completar la operación. Probá de nuevo en unos minutos.', fields: err.fields || null });
  }
}

var ACTIONS = {
  ping: function () { return { gestionado: VERSION }; },
  info: info, submit: submit, book: book,
  voteCode: voteCode, voteVerify: voteVerify, voteCast: voteCast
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

/** Abre un módulo: una hoja de cálculo compartida con esta cuenta que tenga la hoja «_gestionado». */
function openModule(id) {
  id = str(id, 100);
  if (!/^[\w-]{10,}$/.test(id)) throw fail('El enlace no es válido.');
  var ss, sh, meta;
  try {
    ss = SpreadsheetApp.openById(id);
    sh = ss.getSheetByName(CONFIG_SHEET);
    meta = JSON.parse(sh.getRange(1, 1).getValue());
  } catch (err) { throw fail('El enlace no es válido.'); }
  if (!meta || !meta.type) throw fail('El enlace no es válido.');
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
    if (e) { errors[f.id] = e; bad = true; }
    values.push(v);
  });
  if (bad) throw fail('Revisá los datos marcados.', errors);
  return values;
}

// ---------- información pública de un módulo ----------
function info(req) {
  var m = openModule(req.m), meta = m.meta;
  var o = { type: meta.type, title: meta.title, description: meta.description || '', status: meta.status, config: meta.config };
  if (meta.type === 'turnos') o.taken = takenSlots(m.ss);
  if (meta.type === 'votacion') {
    o.vote = { total: roll(m.ss).length, voted: Number(props().getProperty('v:' + m.id + ':n') || 0) };
    if (meta.status === 'closed') {
      closeVote(m.id);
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
// Anonimato: en ninguna hoja se anota quién votó ni qué votó cada persona. El conector guarda,
// fuera del Drive del organizador, solo (a) huellas de los correos que ya votaron y (b) el total de votos de cada opción.
// No existe un registro voto por voto, ni fechas: no hay nada que permita unir persona y voto.
function roll(ss) {
  var sh = ss.getSheetByName(ROLL_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues()
    .map(function (r) { return String(r[0]).trim().toLowerCase(); }).filter(String);
}
// Cierre definitivo: no se aceptan más votos aunque se reabra, y se borran las huellas de quienes votaron.
function closeVote(id) {
  var p = props();
  if (p.getProperty('v:' + id + ':x')) return;
  withLock(function () {
    p.setProperty('v:' + id + ':x', '1');
    for (var i = 0; i < 256; i++) p.deleteProperty('v:' + id + ':b:' + ('0' + i.toString(16)).slice(-2));
  });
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
