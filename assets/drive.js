// Sesión de Google en el navegador y acceso a Drive / Sheets (sin servidor).
// Con el permiso drive.file, Gestionado solo ve los archivos que él mismo creó.
(function () {
  'use strict';
  const G = window.G, SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const DRIVE = 'https://www.googleapis.com/drive/v3', SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
  const FOLDER = 'application/vnd.google-apps.folder', SHEET = 'application/vnd.google-apps.spreadsheet';
  let tok = null, exp = 0, client = null, pending = null, rootCache = null;

  function loadGis() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve(true);
    return new Promise((res) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(true); s.onerror = () => res(false);
      document.head.appendChild(s);
    });
  }
  function requestToken(interactive) {
    return new Promise((resolve) => {
      pending = resolve;
      const done = (ok) => { const r = pending; pending = null; if (r) r(ok); };
      try {
        if (!client) {
          client = google.accounts.oauth2.initTokenClient({
            client_id: G.cfg.GOOGLE_CLIENT_ID, scope: SCOPE,
            callback: (resp) => {
              if (resp && resp.access_token) { tok = resp.access_token; exp = Date.now() + ((parseInt(resp.expires_in, 10) || 3600) * 1000) - 60000; done(true); } else done(false);
            },
            error_callback: () => done(false),
          });
        }
        client.requestAccessToken({ prompt: interactive ? '' : 'none' });
      } catch { done(false); }
    });
  }
  const auth = (G.auth = {
    user: null,
    configured: () => Boolean(G.cfg.GOOGLE_CLIENT_ID),
    connected: () => Boolean(tok) && Date.now() < exp,
    remembered: () => { try { return localStorage.getItem('gst_google') === '1'; } catch { return false; } },
    async connect(interactive) {
      if (auth.connected()) return true;
      if (!(await loadGis())) return false;
      if (!(await requestToken(interactive))) return false;
      try { localStorage.setItem('gst_google', '1'); } catch { /* sin almacenamiento */ }
      if (!auth.user) { try { auth.user = (await api(`${DRIVE}/about?fields=user(displayName,emailAddress,photoLink)`)).user; } catch { auth.user = null; } }
      return true;
    },
    signOut() {
      try { if (tok) google.accounts.oauth2.revoke(tok, () => {}); } catch { /* nada */ }
      tok = null; exp = 0; auth.user = null; rootCache = null;
      try { localStorage.removeItem('gst_google'); } catch { /* nada */ }
    },
  });

  async function api(url, opts = {}) {
    if (!auth.connected() && !(await auth.connect(false))) throw Object.assign(new Error('La sesión de Google venció.'), { auth: true });
    const r = await fetch(url, { method: opts.method || 'GET',
      headers: { Authorization: 'Bearer ' + tok, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined });
    if (r.status === 401) { tok = null; throw Object.assign(new Error('La sesión de Google venció.'), { auth: true }); }
    const text = await r.text(), j = text ? JSON.parse(text) : {};
    if (!r.ok || j.error) throw new Error((j.error && j.error.message) || `Google respondió ${r.status}`);
    return j;
  }
  const q = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const list = (query, fields) => api(`${DRIVE}/files?q=${encodeURIComponent(query + ' and trashed=false')}&fields=${encodeURIComponent(`files(${fields})`)}&pageSize=200&orderBy=createdTime desc`).then((j) => j.files || []);
  const range = (name, a1) => encodeURIComponent(`'${name}'!${a1}`);
  const parse = (s, d) => { try { return JSON.parse(s) || d; } catch { return d; } };

  const D = (G.drive = {
    folderUrl: (id) => `https://drive.google.com/drive/folders/${id}`,
    sheetUrl: (id) => `https://docs.google.com/spreadsheets/d/${id}/edit`,
    // Carpeta raíz «Gestionado Archivos»; su descripción guarda la configuración de la cuenta (conector).
    // Se guarda la promesa (no el resultado) para que dos pedidos simultáneos no creen dos carpetas.
    root() {
      if (!rootCache) {
        rootCache = (async () => {
          const name = G.cfg.ROOT_FOLDER || 'Gestionado Archivos';
          const found = await list(`name='${q(name)}' and mimeType='${FOLDER}' and appProperties has { key='gst' and value='root' }`, 'id,name,description');
          const f = found[0] || await api(`${DRIVE}/files?fields=id,name,description`, { method: 'POST', body: { name, mimeType: FOLDER, appProperties: { gst: 'root' } } });
          return { id: f.id, settings: parse(f.description, {}) };
        })();
        rootCache.catch(() => { rootCache = null; });
      }
      return rootCache;
    },
    async saveSettings(patch) {
      const root = await D.root();
      Object.assign(root.settings, patch);
      await api(`${DRIVE}/files/${root.id}?fields=id`, { method: 'PATCH', body: { description: JSON.stringify(root.settings) } });
    },
    async projects() { return list(`'${(await D.root()).id}' in parents and mimeType='${FOLDER}'`, 'id,name,description'); },
    async project(id) { return api(`${DRIVE}/files/${id}?fields=id,name,description`); },
    async createProject(name, description) {
      return api(`${DRIVE}/files?fields=id`, { method: 'POST', body: { name, description, mimeType: FOLDER, parents: [(await D.root()).id], appProperties: { gst: 'p' } } });
    },
    modules: (projectId) => list(`${projectId ? `'${q(projectId)}' in parents and ` : ''}mimeType='${SHEET}' and appProperties has { key='gst' and value='m' }`, 'id,name,parents,appProperties'),
    readSheet: (id, name) => api(`${SHEETS}/${id}/values/${range(name, 'A:ZZ')}`).then((j) => j.values || []),
    async writeSheet(id, name, rows) {
      await api(`${SHEETS}/${id}/values/${range(name, 'A:ZZ')}:clear`, { method: 'POST', body: {} });
      if (rows.length) await api(`${SHEETS}/${id}/values/${range(name, 'A1')}?valueInputOption=RAW`, { method: 'PUT', body: { values: rows } });
    },
    // Da acceso de edición al conector central sobre esta hoja (y solo esta), sin enviar correo de aviso.
    async share(id) {
      if (!G.cfg.CONNECTOR_EMAIL) return;
      try { await api(`${DRIVE}/files/${id}/permissions?sendNotificationEmail=false`, { method: 'POST', body: { type: 'user', role: 'writer', emailAddress: G.cfg.CONNECTOR_EMAIL } }); }
      catch (err) { throw new Error('No pudimos compartir la hoja con el servicio de Gestionado. Si tu cuenta es de una institución, puede que no permita compartir archivos fuera de ella. Detalle: ' + err.message); }
    },
    addSheet: (id, title, hidden) => api(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: { requests: [{ addSheet: { properties: { title, hidden: Boolean(hidden) } } }] } }),
    // Un módulo es una hoja de cálculo: la hoja de datos + la hoja oculta «_gestionado» con su configuración.
    async createModule(projectId, meta) {
      const f = await api(`${DRIVE}/files?fields=id`, { method: 'POST', body: { name: meta.title, mimeType: SHEET, parents: [projectId], appProperties: { gst: 'm', type: meta.type, status: meta.status } } });
      await api(`${SHEETS}/${f.id}:batchUpdate`, { method: 'POST', body: { requests: [
        { updateSheetProperties: { properties: { sheetId: 0, title: G.TYPE_META[meta.type].sheet }, fields: 'title' } },
        { addSheet: { properties: { title: '_gestionado', hidden: true } } }] } });
      await D.saveMeta(f.id, meta, true);
      await D.share(f.id);
      return f.id;
    },
    async module(id) {
      const [file, cell] = await Promise.all([api(`${DRIVE}/files/${id}?fields=id,name,parents`), api(`${SHEETS}/${id}/values/${range('_gestionado', 'A1')}`)]);
      const meta = parse(((cell.values || [[]])[0] || [])[0], null);
      if (!meta) throw new Error('Esta hoja no es una herramienta de Gestionado.');
      meta.config = meta.config || {};
      return { id, projectId: (file.parents || [])[0], meta };
    },
    async saveMeta(id, meta, writeHeaders) {
      await api(`${SHEETS}/${id}/values/${range('_gestionado', 'A1')}?valueInputOption=RAW`, { method: 'PUT', body: { values: [[JSON.stringify(meta)]] } });
      await api(`${DRIVE}/files/${id}?fields=id`, { method: 'PATCH', body: { name: meta.title, appProperties: { gst: 'm', type: meta.type, status: meta.status } } });
      if (writeHeaders && meta.type !== 'votacion') await D.writeSheet(id, 'Respuestas', [G.headers(meta.type, meta.config)]);
    },
  });
})();
