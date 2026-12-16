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
  const state = { owner: 'duena@example.com', tokens: {}, access: {}, acl: {}, requests: [] }; // access: token del panel -> { aud, email }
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
  function rest(method, url, body, auth) {
    const u = new URL(url), p = u.pathname;
    let m;
    state.requests.push({ method, url: decodeURIComponent(url), body });
    // Modo directo: quién pide (por su token) y a qué hojas tiene acceso (state.acl: id de hoja -> correos).
    const who = state.access[String(auth || '').replace(/^Bearer /, '')] || null;
    if (p === '/oauth2/v3/userinfo') return who ? { sub: 'x', email: who.email, email_verified: who.verified !== false } : { error: { code: 401, message: 'Invalid Credentials' } };
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/:]+)/)) && state.acl[m[1]] && !(who && state.acl[m[1]].includes(who.email))) return who ? { error: { code: 403, message: 'The caller does not have permission' } } : { error: { code: 401, message: 'Invalid Credentials' } };
    if (p === '/upload/drive/v3/files' && method === 'POST') {
      const meta = typeof body === 'string' ? JSON.parse((/\r\n\r\n(\{.*?\})\r\n--/.exec(body) || [])[1] || '{}') : body || {};
      const f = { id: newId(), name: meta.name, mimeType: 'image/jpeg', parents: meta.parents || [], appProperties: {}, owner: who && who.email, upload: true };
      files.set(f.id, f); return { id: f.id };
    }
    if ((m = p.match(/^\/drive\/v3\/files\/([^/]+)\/permissions$/)) && method === 'POST') { const f = files.get(m[1]); if (!f) return { error: { code: 404, message: 'No encontrado' } }; f.shared = body; return { id: 'anyoneWithLink' }; }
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
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/:]+)$/)) && method === 'GET') { const f = files.get(m[1]); if (!f || !f.sheets) return { error: { code: 404, message: 'No encontrado' } }; return { sheets: Object.keys(f.sheets).map((title, sheetId) => ({ properties: { sheetId, title } })) }; }
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/:]+):batchUpdate$/))) {
      const f = files.get(m[1]); if (!f) return { error: { code: 404, message: 'No encontrado' } };
      for (const r of body.requests) {
        if (r.updateSheetProperties) { const old = Object.keys(f.sheets)[0], t = r.updateSheetProperties.properties.title; if (t && t !== old) { f.sheets = Object.fromEntries(Object.entries(f.sheets).map(([k, v]) => [k === old ? t : k, v])); } }
        if (r.addSheet) { const t = r.addSheet.properties.title; if (f.sheets[t]) return { error: { code: 400, message: 'Ya existe' } }; f.sheets[t] = []; }
        if (r.deleteDimension) { const g = r.deleteDimension.range, rows = Object.values(f.sheets)[g.sheetId]; if (!rows || g.dimension !== 'ROWS') return { error: { code: 400, message: 'No grid with id: ' + g.sheetId } }; rows.splice(g.startIndex, g.endIndex - g.startIndex); }
      }
      return {};
    }
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/:]+)$/)) && method === 'GET') { const f = files.get(m[1]); return f ? { sheets: Object.keys(f.sheets).map((title, sheetId) => ({ properties: { title, sheetId } })) } : { error: { code: 404, message: 'No encontrado' } }; }
    // Rangos A1 («Hoja!A:C», «Hoja!A2:J2», «Hoja!D5»). Las hojas marcadas con strict se portan como Sheets de verdad:
    // una pestaña que no existe da error 400 en vez de crearse sola.
    const a1 = (f, range) => {
      const [nameRaw, cells = ''] = decodeURIComponent(range).split('!'), name = nameRaw.replace(/^'|'$/g, '');
      if (!f.sheets[name]) { if (f.strict) return null; f.sheets[name] = []; }
      const mm = /^([A-Z]*)(\d*)(?::([A-Z]*)(\d*))?$/.exec(cells) || [], colN = (c) => (c ? c.charCodeAt(0) - 65 : null);
      return { name, rows: f.sheets[name], c0: colN(mm[1]) || 0, r0: mm[2] ? Number(mm[2]) - 1 : 0, c1: mm[3] !== undefined ? colN(mm[3]) : (cells ? colN(mm[1]) : null), r1: mm[4] ? Number(mm[4]) - 1 : (mm[3] === undefined && mm[2] ? Number(mm[2]) - 1 : null) };
    };
    const missing = (range) => ({ error: { code: 400, message: 'Unable to parse range: ' + decodeURIComponent(range) } });
    const getValues = (g, raw) => {
      const out = g.rows.slice(g.r0, g.r1 == null ? undefined : g.r1 + 1).map((r) => { const x = r.slice(g.c0, g.c1 == null ? undefined : g.c1 + 1).map((v) => (v == null ? '' : raw ? v : String(v))); while (x.length && x[x.length - 1] === '') x.pop(); return x; });
      while (out.length && !out[out.length - 1].length) out.pop();
      return out;
    };
    const setValues = (g, values) => values.forEach((r, i) => { const t = (g.rows[g.r0 + i] = g.rows[g.r0 + i] || []); r.forEach((v, j) => { t[g.c0 + j] = v; }); for (let k = 0; k < t.length; k++) if (t[k] === undefined) t[k] = ''; });
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/]+)\/values:batchGet$/))) {
      const f = files.get(m[1]); if (!f) return { error: { code: 404, message: 'No encontrado' } };
      const out = [];
      for (const range of u.searchParams.getAll('ranges')) { const g = a1(f, range); if (!g) return missing(range); out.push({ range, values: getValues(g, u.searchParams.get('valueRenderOption') === 'UNFORMATTED_VALUE') }); }
      return { valueRanges: out };
    }
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/]+)\/values:batchUpdate$/))) {
      const f = files.get(m[1]); if (!f) return { error: { code: 404, message: 'No encontrado' } };
      for (const d of body.data) { const g = a1(f, d.range); if (!g) return missing(d.range); setValues(g, d.values); }
      return {};
    }
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/]+)\/values\/(.+?):append$/))) {
      const f = files.get(m[1]); if (!f) return { error: { code: 404, message: 'No encontrado' } };
      const g = a1(f, m[2]); if (!g) return missing(m[2]);
      body.values.forEach((r) => g.rows.push(r.slice()));
      return { updates: { updatedRows: body.values.length } };
    }
    if ((m = p.match(/^\/v4\/spreadsheets\/([^/]+)\/values\/(.+?)(:clear)?$/))) {
      const f = files.get(m[1]); if (!f) return { error: { code: 404, message: 'No encontrado' } };
      const g = a1(f, m[2]); if (!g) return missing(m[2]);
      if (m[3]) { g.rows.length = 0; return {}; }
      if (method === 'PUT') { setValues(g, body.values); return {}; }
      return { values: getValues(g, u.searchParams.get('valueRenderOption') === 'UNFORMATTED_VALUE') };
    }
    return { error: { code: 404, message: 'Ruta no simulada: ' + method + ' ' + p } };
  }
  return { files, mails, props, cacheStore, script, rest, state, FOLDER, SHEET, clientId: globals.CLIENT_ID };
}
module.exports = { createFake };
