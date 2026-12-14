// Simulador en memoria de Google (Drive, Sheets y el entorno de Apps Script) para pruebas.
// Permite ejecutar apps-script/Code.gs y las llamadas REST del panel sin tocar Google.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function createFake() {
  const files = new Map(); // id -> { id, name, mimeType, parents, description, appProperties, sheets: {nombre: filas} }
  const mails = [], props = new Map(), cacheStore = new Map();
  let seq = 0;
  const newId = () => 'fake' + String(++seq).padStart(4, '0') + crypto.randomBytes(12).toString('hex');
  const FOLDER = 'application/vnd.google-apps.folder', SHEET = 'application/vnd.google-apps.spreadsheet';

  // ---- Apps Script ----
  const literal = (v) => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v);
  const sheetApi = (rows) => ({
    getLastRow: () => rows.length, getLastColumn: () => rows.reduce((a, r) => Math.max(a, r.length), 0),
    appendRow: (r) => { rows.push(r.map(literal)); },
    getRange: (r, c, nr = 1, nc = 1) => {
      const grid = () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => ((rows[r - 1 + i] || [])[c - 1 + j] ?? '')));
      const set = (vals) => vals.forEach((row, i) => { const t = (rows[r - 1 + i] = rows[r - 1 + i] || []); row.forEach((v, j) => { t[c - 1 + j] = literal(v); }); for (let k = 0; k < t.length; k++) if (t[k] === undefined) t[k] = ''; });
      return { getValue: () => grid()[0][0], getValues: grid, getDisplayValues: () => grid().map((x) => x.map(String)), setValues: set, setValue: (v) => set([[v]]) };
    },
    deleteRow: (n) => { rows.splice(n - 1, 1); },
  });
  const state = { owner: 'duena@example.com', tokens: {}, access: {} }; // access: token del panel -> { aud, email }
 // // tokens: credencial -> { aud, email, email_verified }
  const globals = {
    console: { error() {}, log() {} },
    SpreadsheetApp: { openById: (id) => { const f = files.get(id); if (!f || !f.sheets) throw new Error('no existe'); return { getName: () => f.name, getSheetByName: (n) => (f.sheets[n] ? sheetApi(f.sheets[n]) : null), insertSheet: (n) => sheetApi((f.sheets[n] = [])) }; } },
    DriveApp: { getFileById: (id) => { const f = files.get(id); if (!f) throw new Error('no existe');
      const text = (x) => (x.content != null ? String(x.content) : x.bytes ? Buffer.from(x.bytes).toString('utf8') : '');
      const wrap = (x) => ({ getName: () => x.name, isTrashed: () => Boolean(x.trashed), getSize: () => (x.size != null ? x.size : Buffer.byteLength(text(x))), getBlob: () => ({ getDataAsString: () => text(x) }), createFile: (blob) => { const nf = { id: newId(), name: blob.name, mimeType: blob.type, parents: [x.id], appProperties: {}, bytes: blob.bytes }; files.set(nf.id, nf); return { getId: () => nf.id, setSharing: () => { nf.shared = true; } }; }, getParents: () => { const ps = (x.parents || []).map((p) => files.get(p)).filter(Boolean); let i = 0; return { hasNext: () => i < ps.length, next: () => wrap(ps[i++]) }; } });
      return wrap(f); }, getRootFolder: () => ({}), Access: { ANYONE_WITH_LINK: 'link' }, Permission: { VIEW: 'view' } },
    UrlFetchApp: { fetch: (url, opts) => { if (state.noFetch) throw new Error('No tienes permiso para llamar a UrlFetchApp.fetch'); const json = (o) => ({ getResponseCode: () => (o ? 200 : 400), getContentText: () => JSON.stringify(o || { error: 'invalid_token' }) });
      if (url.includes('access_token=')) { const a = state.access[decodeURIComponent(url.split('access_token=')[1])]; return json(a && { aud: a.aud }); }
      if (url.includes('/drive/v3/about')) { const a = state.access[String((opts.headers || {}).Authorization || '').replace('Bearer ', '')]; return json(a && { user: { emailAddress: a.email } }); }
      const t = state.tokens[decodeURIComponent(url.split('id_token=')[1] || '')]; return { getResponseCode: () => (t ? 200 : 400), getContentText: () => JSON.stringify(t || { error: 'invalid_token' }) }; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (props.has(k) ? props.get(k) : null), setProperty: (k, v) => { props.set(k, String(v)); } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null), put: (k, v) => { cacheStore.set(k, String(v)); }, remove: (k) => { cacheStore.delete(k); } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    MailApp: { sendEmail: (to, subject, body, opts) => { mails.push({ to, subject, body, cc: (opts && opts.cc) || '' }); } },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      base64Decode: (s) => [...Buffer.from(s, 'base64')], newBlob: (bytes, type, name) => ({ bytes, type, name }),
      formatDate: (d, tz, f) => d.toISOString().slice(0, /HH/.test(f || 'HH') ? 16 : 10).replace('T', ' '),
      computeHmacSha256Signature: (v, k) => [...crypto.createHmac('sha256', k).update(v).digest()].map((b) => (b > 127 ? b - 256 : b)),
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }) },
    Session: { getScriptTimeZone: () => 'America/Montevideo', getEffectiveUser: () => ({ getEmail: () => state.owner }) },
  };
  vm.createContext(globals);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8'), globals);
  const script = (body) => JSON.parse(globals.doPost({ postData: { contents: JSON.stringify(body) } }).text);

  // ---- REST de Drive y Sheets (lo que usa el panel desde el navegador) ----
  const pub = (f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, parents: f.parents, description: f.description || '', appProperties: f.appProperties || {} });
  const sheetOf = (f, range) => { const name = decodeURIComponent(range).split('!')[0].replace(/^'|'$/g, ''); return (f.sheets[name] = f.sheets[name] || []); };
  function rest(method, url, body) {
    const u = new URL(url), p = u.pathname;
    let m;
    if (p === '/drive/v3/about') return { user: { displayName: 'Usuario de prueba', emailAddress: 'prueba@example.com' } };
    if (p === '/drive/v3/files' && method === 'GET') {
      const q = u.searchParams.get('q') || '';
      const parent = (q.match(/'([^']+)' in parents/) || [])[1], name = (q.match(/name\s*=\s*'((?:[^'\\]|\\.)*)'/) || [])[1];
      const mime = (q.match(/mimeType\s*=\s*'([^']+)'/) || [])[1], gst = (q.match(/key='gst' and value='([^']+)'/) || [])[1], pid = (q.match(/key='pid' and value='([^']+)'/) || [])[1];
      return { files: [...files.values()].filter((f) => !f.trashed && (!parent || (f.parents || []).includes(parent)) && (name == null || f.name === name.replace(/\\(.)/g, '$1'))
        && (!mime || f.mimeType === mime) && (!gst || (f.appProperties || {}).gst === gst) && (!pid || (f.appProperties || {}).pid === pid)).map(pub) };
    }
    if (p === '/drive/v3/files' && method === 'POST') {
      const f = { id: newId(), name: body.name, mimeType: body.mimeType, parents: body.parents || [], description: body.description || '', appProperties: body.appProperties || {} };
      if (f.mimeType === SHEET) f.sheets = { 'Hoja 1': [] };
      files.set(f.id, f);
      return pub(f);
    }
    // contenido de archivos que no son hojas (los horarios se guardan como JSON)
    if ((m = p.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/)) && method === 'PATCH') { const f = files.get(m[1]); if (!f) return { error: { code: 404, message: 'No encontrado' } }; f.content = JSON.stringify(body); return pub(f); }
    if ((m = p.match(/^\/drive\/v3\/files\/([^/]+)$/)) && method === 'GET' && u.searchParams.get('alt') === 'media') { const f = files.get(m[1]); return f && f.content != null ? JSON.parse(f.content) : { error: { code: 404, message: 'No encontrado' } }; }
    if ((m = p.match(/^\/drive\/v3\/files\/([^/]+)$/))) {
      const f = files.get(m[1]); if (!f) return { error: { code: 404, message: 'No encontrado' } };
      if (method === 'PATCH') { if (body.trashed) { const trash = (x) => { x.trashed = true; [...files.values()].filter((c) => (c.parents || []).includes(x.id)).forEach(trash); }; trash(f); } if (body.name) f.name = body.name; if (body.description != null) f.description = body.description; Object.assign(f.appProperties, body.appProperties || {}); }
      return pub(f);
    }
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/:]+):batchUpdate$/))) {
      const f = files.get(m[1]);
      for (const r of body.requests) {
        if (r.updateSheetProperties) { const old = Object.keys(f.sheets)[0], t = r.updateSheetProperties.properties.title; if (t && t !== old) { f.sheets = Object.fromEntries(Object.entries(f.sheets).map(([k, v]) => [k === old ? t : k, v])); } }
        if (r.addSheet) { const t = r.addSheet.properties.title; if (f.sheets[t]) return { error: { code: 400, message: 'Ya existe' } }; f.sheets[t] = []; }
      }
      return {};
    }
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/:]+)$/)) && method === 'GET') { const f = files.get(m[1]); return f ? { sheets: Object.keys(f.sheets).map((title) => ({ properties: { title } })) } : { error: { code: 404, message: 'No encontrado' } }; }
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/]+)\/values\/(.+?)(:clear)?$/))) {
      const f = files.get(m[1]); if (!f) return { error: { code: 404, message: 'No encontrado' } };
      const rows = sheetOf(f, m[2]);
      if (m[3]) { rows.length = 0; return {}; }
      if (method === 'PUT') { body.values.forEach((r, i) => { rows[i] = r.slice(); }); return {}; }
      return { values: rows.map((r) => r.map(String)) };
    }
    return { error: { code: 404, message: 'Ruta no simulada: ' + method + ' ' + p } };
  }
  return { files, mails, props, cacheStore, script, rest, state, FOLDER, SHEET, clientId: globals.CLIENT_ID };
}
module.exports = { createFake };
