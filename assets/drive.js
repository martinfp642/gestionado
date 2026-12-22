// Sesión de Google en el navegador y acceso a Drive / Sheets (sin servidor).
// Con el permiso drive.file, Gestionado solo ve los archivos que él mismo creó.
(function () {
  'use strict';
  const G = window.G, SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const DRIVE = 'https://www.googleapis.com/drive/v3', SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
  const FOLDER = 'application/vnd.google-apps.folder', SHEET = 'application/vnd.google-apps.spreadsheet';
  let tok = null, exp = 0, client = null, pending = null, rootCache = null, imgFolder = null;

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
    token: () => tok,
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
      tok = null; exp = 0; auth.user = null; rootCache = null; imgFolder = null;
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
    async projects() { return list(`'${(await D.root()).id}' in parents and mimeType='${FOLDER}' and appProperties has { key='gst' and value='p' }`, 'id,name,description'); },
    async project(id) { return api(`${DRIVE}/files/${id}?fields=id,name,description`); },
    async createProject(name, description) {
      return api(`${DRIVE}/files?fields=id`, { method: 'POST', body: { name, description, mimeType: FOLDER, parents: [(await D.root()).id], appProperties: { gst: 'p' } } });
    },
    updateProject: (id, name, description) => api(`${DRIVE}/files/${id}?fields=id`, { method: 'PATCH', body: { name, description } }),
    // Eliminar = enviar a la papelera de Drive (se puede recuperar desde ahí durante 30 días).
    trash: (id) => api(`${DRIVE}/files/${id}?fields=id`, { method: 'PATCH', body: { trashed: true } }),

    // ---------- imágenes públicas (firmas de correo) ----------
    // Dirección directa de la imagen: la miniatura de drive.google.com no se muestra dentro de un correo.
    imageUrl: (id) => `https://lh3.googleusercontent.com/d/${id}`,
    async imagesFolder() {
      if (!imgFolder) {
        imgFolder = (async () => {
          const root = await D.root();
          const found = await list(`'${root.id}' in parents and mimeType='${FOLDER}' and appProperties has { key='gst' and value='firmas' }`, 'id');
          return (found[0] || await api(`${DRIVE}/files?fields=id`, { method: 'POST', body: { name: 'Imágenes de firmas', mimeType: FOLDER, parents: [root.id], appProperties: { gst: 'firmas' } } })).id;
        })();
        imgFolder.catch(() => { imgFolder = null; });
      }
      return imgFolder;
    },
    async listImages() {
      const files = await list(`'${await D.imagesFolder()}' in parents and mimeType contains 'image/'`, 'id,name,size');
      return files.map((f) => ({ id: f.id, name: f.name, size: Number(f.size) || 0, url: D.imageUrl(f.id) }));
    },
    /** Sube una imagen (data URL) y la deja visible para cualquiera con el enlace. Si ya hay una con ese nombre, la reutiliza. */
    async uploadImage(data, name) {
      const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''));
      if (!m) throw new Error('Formato de imagen no admitido.');
      if (m[2].length > 4000000) throw new Error('La imagen es demasiado grande.');
      const folder = await D.imagesFolder();
      const had = (await list(`'${folder}' in parents and name='${q(name)}'`, 'id,name,size'))[0];
      let id = had && had.id;
      if (!id) {
        if (!auth.connected() && !(await auth.connect(false))) throw Object.assign(new Error('La sesión de Google venció.'), { auth: true });
        const b = 'gst' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder] })}\r\n--${b}\r\nContent-Type: ${m[1]}\r\nContent-Transfer-Encoding: base64\r\n\r\n${m[2]}\r\n--${b}--`;
        const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'multipart/related; boundary=' + b }, body });
        if (r.status === 401) { tok = null; throw Object.assign(new Error('La sesión de Google venció.'), { auth: true }); }
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.id) throw new Error((j.error && j.error.message) || `Google respondió ${r.status}`);
        id = j.id;
      }
      // Sin este permiso la imagen no se ve fuera de la cuenta: si el dominio lo impide, se avisa en vez de dejar una firma rota.
      try { await api(`${DRIVE}/files/${id}/permissions`, { method: 'POST', body: { role: 'reader', type: 'anyone' } }); }
      catch (e) { if (e.auth) throw e; if (!had) { try { await D.trash(id); } catch { /* queda en Drive, sin usar */ } } throw Object.assign(new Error(e.message), { share: true }); }
      return { id, name, url: D.imageUrl(id), existed: Boolean(had) };
    },
    modules: (projectId) => list(`${projectId ? `'${q(projectId)}' in parents and ` : ''}mimeType='${SHEET}' and appProperties has { key='gst' and value='m' }`, 'id,name,parents,appProperties'),
    readSheet: (id, name) => api(`${SHEETS}/${id}/values/${range(name, 'A:ZZ')}`).then((j) => j.values || []),
    async writeSheet(id, name, rows) {
      await api(`${SHEETS}/${id}/values/${range(name, 'A:ZZ')}:clear`, { method: 'POST', body: {} });
      if (rows.length) await api(`${SHEETS}/${id}/values/${range(name, 'A1')}?valueInputOption=RAW`, { method: 'PUT', body: { values: rows } });
    },
    /** Borra una fila de respuestas. Antes comprueba que la fila siga siendo la misma que se vio en pantalla. */
    async deleteRow(id, name, n, expected) {
      const [now, info] = await Promise.all([api(`${SHEETS}/${id}/values/${range(name, `A${n}:B${n}`)}`), api(`${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`)]);
      const row = (now.values || [[]])[0] || [], sheet = (info.sheets || []).find((x) => x.properties.title === name);
      if (!sheet || String(row[0] || '') !== String(expected[0] || '') || String(row[1] || '') !== String(expected[1] || '')) { const err = new Error('La hoja cambió mientras tanto. Actualizamos la lista: probá de nuevo.'); err.user = true; throw err; }
      await api(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: { requests: [{ deleteDimension: { range: { sheetId: sheet.properties.sheetId, dimension: 'ROWS', startIndex: n - 1, endIndex: n } } }] } });
    },
    addSheet: (id, title, hidden) => api(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: { requests: [{ addSheet: { properties: { title, hidden: Boolean(hidden) } } }] } }),
    // Un módulo es una hoja de cálculo: la hoja de datos + la hoja oculta «_gestionado» con su configuración.
    async createModule(projectId, meta) {
      const f = await api(`${DRIVE}/files?fields=id`, { method: 'POST', body: { name: meta.title, mimeType: SHEET, parents: [projectId], appProperties: { gst: 'm', type: meta.type, status: meta.status } } });
      await api(`${SHEETS}/${f.id}:batchUpdate`, { method: 'POST', body: { requests: [
        { updateSheetProperties: { properties: { sheetId: 0, title: G.TYPE_META[meta.type].sheet }, fields: 'title' } },
        { addSheet: { properties: { title: '_gestionado', hidden: true } } }] } });
      await D.saveMeta(f.id, meta, true);
      return f.id;
    },
    async module(id) {
      const [file, cell] = await Promise.all([api(`${DRIVE}/files/${id}?fields=id,name,parents`), api(`${SHEETS}/${id}/values/${range('_gestionado', 'A1')}`)]);
      const meta = parse(((cell.values || [[]])[0] || [])[0], null);
      if (!meta) throw new Error('Esta hoja no es una herramienta de Gestionado.');
      meta.config = meta.config || {};
      return { id, projectId: (file.parents || [])[0], meta };
    },
    // Institución: una por cuenta. Vive en «Gestionado Archivos/Institución/» como una hoja con sus miembros
    // y su configuración; el conector crea las demás hojas (inventario, solicitudes, bitácora) cuando hacen falta.
    async inst() {
      const f = (await list(`mimeType='${SHEET}' and appProperties has { key='gst' and value='i' }`, 'id,name,parents'))[0];
      if (!f) return null;
      const [cell, rows] = await Promise.all([api(`${SHEETS}/${f.id}/values/${range('_gestionado', 'A1')}`), D.readSheet(f.id, 'Miembros')]);
      const meta = parse(((cell.values || [[]])[0] || [])[0], null);
      if (!meta) return null;
      meta.labs = meta.labs || []; meta.modules = meta.modules || {};
      const members = rows.slice(1).filter((r) => r[0]).map((r) => ({ email: String(r[0]).trim(), name: r[1] || '', role: G.ROLES[r[2]] ? r[2] : 'Docente', labs: String(r[3] || '').split(',').map((x) => x.trim()).filter(Boolean) }));
      return { id: f.id, folder: (f.parents || [])[0], meta, members };
    },
    async createInst(name, labs) {
      const dir = await api(`${DRIVE}/files?fields=id`, { method: 'POST', body: { name: 'Institución', mimeType: FOLDER, parents: [(await D.root()).id], appProperties: { gst: 'if' } } });
      const f = await api(`${DRIVE}/files?fields=id`, { method: 'POST', body: { name, mimeType: SHEET, parents: [dir.id], appProperties: { gst: 'i' } } });
      await api(`${SHEETS}/${f.id}:batchUpdate`, { method: 'POST', body: { requests: [
        { updateSheetProperties: { properties: { sheetId: 0, title: 'Miembros' }, fields: 'title' } },
        { addSheet: { properties: { title: '_gestionado', hidden: true } } }] } });
      await D.saveInst(f.id, { type: 'inst', name, slug: '', labs, modules: { inventario: true, solicitudes: true, bitacora: true } });
      await D.saveMembers(f.id, []);
      return f.id;
    },
    async saveInst(id, meta) {
      await api(`${SHEETS}/${id}/values/${range('_gestionado', 'A1')}?valueInputOption=RAW`, { method: 'PUT', body: { values: [[JSON.stringify(meta)]] } });
      await api(`${DRIVE}/files/${id}?fields=id`, { method: 'PATCH', body: { name: meta.name } });
    },
    // Pestañas de datos de la institución (las crea el conector cuando hacen falta; acá, al importar una copia).
    async instSheets(id) { return ((await api(`${SHEETS}/${id}?fields=sheets.properties.title`)).sheets || []).map((s) => s.properties.title); },
    instId: async () => ((await list(`mimeType='${SHEET}' and appProperties has { key='gst' and value='i' }`, 'id'))[0] || {}).id || null,
    saveMembers: (id, members) => D.writeSheet(id, 'Miembros', [['Correo', 'Nombre', 'Rol', 'Laboratorios'], ...members.map((m) => [m.email, m.name, m.role, m.labs.join(', ')])]),
    // Reacomoda «Respuestas» cuando cambian los campos de una herramienta que ya tiene respuestas.
    // origins[i] dice qué posición tenía antes el campo i (null si es nuevo); fixed son las columnas previas a los campos.
    // Si se quita un campo que tenía datos, primero se guarda una copia de la hoja. Devuelve el nombre de esa copia.
    async reshape(id, meta, fixed, origins, oldCount) {
      const rows = await D.readSheet(id, 'Respuestas'), data = rows.slice(1), cell = (r, i) => (r[i] == null ? '' : r[i]);
      const removed = [...Array(oldCount).keys()].filter((i) => !origins.includes(i));
      let backup = '';
      if (removed.some((i) => data.some((r) => String(cell(r, fixed + i)) !== ''))) {
        backup = 'Respaldo ' + new Date().toLocaleString('sv').replace(/:/g, '.');
        await D.addSheet(id, backup);
        await api(`${SHEETS}/${id}/values/${range(backup, 'A1')}?valueInputOption=RAW`, { method: 'PUT', body: { values: rows } });
      }
      // Una sola escritura, sin vaciar antes: si falla, la hoja queda como estaba.
      const width = fixed + Math.max(oldCount, origins.length), pad = (r) => r.concat(Array(Math.max(0, width - r.length)).fill(''));
      const out = [pad(G.headers(meta.type, meta.config)), ...data.map((r) => pad([...Array(fixed).keys()].map((i) => cell(r, i)).concat(origins.map((o) => (o == null ? '' : cell(r, fixed + o))))))];
      await api(`${SHEETS}/${id}/values/${range('Respuestas', 'A1')}?valueInputOption=RAW`, { method: 'PUT', body: { values: out } });
      return backup;
    },
    async saveMeta(id, meta, writeHeaders) {
      await api(`${SHEETS}/${id}/values/${range('_gestionado', 'A1')}?valueInputOption=RAW`, { method: 'PUT', body: { values: [[JSON.stringify(meta)]] } });
      await api(`${DRIVE}/files/${id}?fields=id`, { method: 'PATCH', body: { name: meta.title, appProperties: { gst: 'm', type: meta.type, status: meta.status } } });
      if (writeHeaders && meta.type !== 'votacion') await D.writeSheet(id, 'Respuestas', [G.headers(meta.type, meta.config)]);
    },
  });
})();
