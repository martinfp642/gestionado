// Modo directo: el espacio de una institución SIN conector. El navegador de cada miembro pide permiso a Google
// y lee y escribe las hojas de cálculo que la institución ya tenía (pestañas «Inventario», «Categorias»,
// «AltasBajas», «Solicitudes» y «Usuarios» en la hoja de cada laboratorio, y «Bitacora» en una hoja compartida).
// La estructura de esas hojas no se toca: mismas pestañas, mismas columnas, mismos formatos.
//
// IMPORTANTE (seguridad): acá no hay servidor. Los roles (Docente, Preparador, Admin) y los laboratorios se
// controlan SOLO en esta interfaz: cualquier miembro tiene permiso de edición sobre las hojas en Google y podría
// cambiarlas a mano. Es un límite aceptado del modo directo; para que las reglas se cumplan sí o sí está el conector.
//
// La columna «Password» de la pestaña «Usuarios» (herencia del sistema anterior) nunca se pide, se muestra ni se
// escribe: se leen solo las columnas A:C y E:F, y en las filas nuevas queda vacía.
(function () {
  'use strict';
  const G = window.G;
  const SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file email';
  const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/', DRIVE = 'https://www.googleapis.com/drive/v3/';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files', USERINFO = 'https://www.googleapis.com/oauth2/v3/userinfo';
  const FOLDER = 'application/vnd.google-apps.folder';
  const ROLES = ['Admin', 'Preparador', 'Docente'], BAJA = 'Dado de baja';
  const ID = /^[\w-]{20,100}$/, HASH = /^[0-9a-f]{64}$/, MAIL = /^[^\s@<>,;:"'()]+@[^\s@<>,;:"'()]+\.[^\s@<>,;:"'()]+$/;
  // Encabezados del sistema anterior. Solo se usan para crear una pestaña que falte (el sistema anterior también las creaba).
  const HEAD = {
    Inventario: ['ID', 'Nombre', 'Cantidad', 'Estado', 'Categoria', 'Descripcion', 'Foto', 'Ubicacion', 'FotoUbicacion'], // la columna J guarda la distribución por estado (JSON), sin título
    Categorias: ['ID', 'Nombre'],
    AltasBajas: ['ID', 'Fecha', 'Tipo', 'ElementoID', 'ElementoNombre', 'Cantidad', 'Motivo', 'Usuario'],
    Solicitudes: ['ID', 'Nombre', 'FechaInicio', 'FechaFin', 'FechaNecesaria', 'Materiales', 'MaterialesExtra', 'Docente', 'DocenteEmail', 'Estado', 'FotoPreparada', 'ObservacionesPreparador', 'Laboratorio', 'DocumentoPractica', 'ImagenesPractica'],
    Usuarios: ['ID', 'Nombre', 'Email', 'Password', 'Rol', 'Laboratorios'],
    Bitacora: ['ID', 'Fecha', 'Tipo', 'Practica', 'Items', 'Usuario', 'Observaciones', 'Preparador', 'Laboratorio'],
  };
  const HOURS = ['', '1ra', '2da', '3ra', '4ta', '5ta', '6ta', '7ma', '8va', '9na', '10ma'];

  const fail = (message, code) => Object.assign(new Error(message), { code: code || null });
  const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 500);
  const num = (v) => { const n = parseInt(v, 10); return isNaN(n) || n < 0 ? 0 : Math.min(n, 1000000); };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
  const pad = (n) => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const link = (v) => { v = str(v, 600); return /^https:\/\//.test(v) ? v : ''; };
  const labList = (v) => String(v == null ? '' : v).split(',').map((x) => x.trim()).filter(Boolean);

  // Lo que se escribe: nunca una fórmula. Se escribe con valueInputOption=RAW (Sheets no interpreta nada) y, además,
  // el texto que empieza con = + - @ se guarda con un apóstrofo delante, por si la hoja se exporta o se reimporta.
  const safe = (v) => (typeof v === 'number' ? v : (/^[=+\-@\t\r]/.test(String(v == null ? '' : v)) ? "'" : '') + String(v == null ? '' : v));
  // Lo que se lee: siempre texto (o número), nunca HTML; se quita el apóstrofo que agregó safe().
  const txt = (v) => { const s = String(v == null ? '' : v); return /^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s; };
  // Las fechas pueden venir como número de serie de Sheets, como dd/mm/aaaa o como aaaa-mm-dd.
  function isoDate(v, time) {
    if (typeof v === 'number' && isFinite(v) && v > 0) { const s = new Date(Math.round((v - 25569) * 86400000)).toISOString(); return time && v % 1 ? s.slice(0, 16).replace('T', ' ') : s.slice(0, 10); }
    const s = str(txt(v), 30), m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
    if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, time ? 16 : 10) : s;
  }
  const dmy = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; };
  // «FechaNecesaria»: el sistema anterior guardaba «2026-03-05:1,2|2026-03-06:3» (o fechas separadas por comas).
  function diasOut(v) {
    if (typeof v === 'number') return dmy(isoDate(v));
    return txt(v).split('|').map((p) => { p = p.trim(); const m = /^(\d{4}-\d{2}-\d{2})\s*:\s*([\d,\s]+)$/.exec(p);
      if (m) return `${dmy(m[1])}: ${m[2].split(',').map((h) => HOURS[parseInt(h, 10)] || h.trim()).filter(Boolean).join(', ')}`;
      return /^\d{4}-\d{2}-\d{2}(\s*,\s*\d{4}-\d{2}-\d{2})*$/.test(p) ? p.split(',').map((d) => dmy(d.trim())).join('\n') : p; }).filter(Boolean).join('\n');
  }
  async function sha256(text) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  function mailto(to, subject, body) {
    const list = [...new Set(to.map((x) => str(x, 200).toLowerCase()).filter((x) => MAIL.test(x)))].slice(0, 20);
    if (body.length > 1400) body = body.slice(0, 1400) + '…';
    return { to: list.length, href: 'mailto:' + list.map((x) => encodeURIComponent(x).replace(/%40/g, '@')).join(',') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body) };
  }

  // ---------- ficha de instituciones.json ----------
  /** Valida la ficha de una institución en modo directo. Devuelve null si algo no cierra. */
  function parse(it) {
    try {
      if (!it || typeof it !== 'object' || it.modo !== 'directo') return null;
      const name = str(it.nombre, 100), labs = Array.isArray(it.laboratorios) ? it.laboratorios.map((l) => str(l, 60)) : [];
      const h = it.hojas && typeof it.hojas === 'object' ? it.hojas : {};
      if (!name || !labs.length || labs.length > 10 || new Set(labs).size !== labs.length || labs.some((l) => !l || l.includes(',') || l === 'bitacora')) return null;
      const sheets = {};
      for (const l of labs) { if (!Object.prototype.hasOwnProperty.call(h, l) || !ID.test(h[l])) return null; sheets[l] = h[l]; }
      const bit = Object.prototype.hasOwnProperty.call(h, 'bitacora') ? h.bitacora : '', users = it.usuarios == null ? sheets[labs[0]] : it.usuarios;
      if ((bit && !ID.test(bit)) || !ID.test(users)) return null;
      const members = {}, src = it.miembros && typeof it.miembros === 'object' ? it.miembros : {};
      for (const k of Object.keys(src)) {
        const m = src[k]; if (!HASH.test(k) || !m || typeof m !== 'object') continue;
        members[k] = { rol: ROLES.includes(m.rol) ? m.rol : 'Docente', labs: (Array.isArray(m.laboratorios) ? m.laboratorios : []).filter((l) => labs.includes(l)) };
      }
      const mod = it.modulos && typeof it.modulos === 'object' ? it.modulos : {};
      const folder = typeof it.carpeta === 'string' && ID.test(it.carpeta) ? it.carpeta : '';
      return { name, labs, sheets, bit, users, members, folder, modules: { inventario: mod.inventario !== false, solicitudes: mod.solicitudes !== false, bitacora: !!bit && mod.bitacora !== false } };
    } catch { return null; }
  }

  function create(cfg, slug) {
    const flag = 'gst-directo:' + (slug || cfg.name);
    let token = '', expires = 0, me = null, cachedUsers = [], folderId = '', queue = Promise.resolve();

    // ---------- sesión con Google (cliente de tokens; el token vive solo en memoria) ----------
    function loadGsi() {
      if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
      return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => ok();
        s.onerror = () => bad(fail('No pudimos cargar el inicio de sesión de Google. Revisá tu conexión e intentá de nuevo.')); document.head.appendChild(s); });
    }
    async function request(prompt) {
      await loadGsi();
      return new Promise((ok, bad) => {
        const client = google.accounts.oauth2.initTokenClient({ client_id: G.cfg.GOOGLE_CLIENT_ID, scope: SCOPES,
          callback: (r) => {
            if (!r || r.error || !r.access_token) return bad(fail(r && r.error === 'access_denied' ? 'No aceptaste los permisos. Sin ellos no podemos abrir las hojas del laboratorio.' : 'Google no completó el inicio de sesión. Probá de nuevo.', 'google'));
            if (r.scope && !['/auth/spreadsheets', '/auth/drive.file'].every((s) => String(r.scope).split(' ').some((x) => x.endsWith(s)))) return bad(fail('Faltó marcar algún permiso. Volvé a entrar y dejá marcadas todas las casillas que muestra Google.', 'google'));
            ok({ token: r.access_token, expires: Date.now() + (Math.max(120, Number(r.expires_in) || 3600) - 60) * 1000 });
          },
          error_callback: (x) => bad(fail(x && x.type === 'popup_closed' ? 'Cerraste la ventana de Google antes de terminar.' : 'El navegador no dejó abrir la ventana de Google. Tocá el botón para continuar.', 'popup')) });
        client.requestAccessToken({ prompt: prompt || '' });
      });
    }
    // Renovación silenciosa. Si el navegador bloquea la ventana (no hubo un clic reciente), se pide un clic sin perder lo que la persona estaba haciendo.
    async function renew() {
      token = '';
      const take = (t) => { token = t.token; expires = t.expires; };
      try { take(await request('')); }
      catch (err) {
        if (err.code !== 'popup' || typeof document === 'undefined' || !document.body) throw fail('Tu sesión de Google venció. Volvé a entrar.', 'auth');
        await new Promise((ok, bad) => {
          const box = document.createElement('div'); box.className = 'gst-modal'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.style.zIndex = '2000';
          box.innerHTML = '<div class="modal-content"><div class="modal-body text-center py-4"><h3>Tu sesión de Google venció</h3><p class="text-secondary">Tocá «Continuar» para renovarla. No se pierde lo que estabas haciendo.</p><button type="button" class="btn btn-primary" data-go>Continuar</button> <button type="button" class="btn btn-link link-secondary" data-no>Salir</button></div></div>';
          document.body.appendChild(box);
          box.querySelector('[data-go]').onclick = () => request('').then((t) => { take(t); box.remove(); ok(); }, () => { /* puede volver a intentar */ });
          box.querySelector('[data-no]').onclick = () => { box.remove(); bad(fail('Tu sesión de Google venció. Volvé a entrar.', 'auth')); };
        });
      }
    }
    const shareMsg = () => `Tu cuenta ${me ? me.email : ''} está habilitada, pero todavía no puede abrir las hojas de cálculo del laboratorio. Pedile a quien administra que las comparta con ${me ? me.email : 'tu cuenta'} (con permiso para editar) y volvé a entrar.`;
    async function api(method, url, body, type) {
      if (!token || Date.now() > expires) await renew();
      const send = () => fetch(url, { method, headers: Object.assign({ Authorization: 'Bearer ' + token }, body == null ? {} : { 'Content-Type': type || 'application/json' }), body: body == null ? undefined : (type ? body : JSON.stringify(body)) });
      let r;
      try { r = await send(); if (r.status === 401) { await renew(); r = await send(); } }
      catch (err) { if (err && err.code) throw err; throw fail('No pudimos conectar con Google. Revisá tu conexión a internet e intentá de nuevo.'); }
      let j = {}; try { j = await r.json(); } catch { /* respuesta vacía */ }
      if (r.ok) return j;
      const msg = (j && j.error && j.error.message) || '';
      if (r.status === 401) throw fail('Tu sesión de Google venció. Volvé a entrar.', 'auth');
      if (url.startsWith(SHEETS)) {
        if (r.status === 403 || r.status === 404) throw fail(shareMsg(), 'share');
        if (r.status === 400 && /unable to parse range|no grid with id|not found/i.test(msg)) throw fail('Falta una pestaña en la hoja de cálculo.', 'missing');
      }
      if (r.status === 429) throw fail('Google está recibiendo demasiados pedidos. Esperá un minuto y probá de nuevo.');
      throw fail('Google no pudo completar la operación. Probá de nuevo en unos minutos.');
    }

    // ---------- hojas ----------
    const rangeUrl = (id, a1) => SHEETS + id + '/values/' + encodeURIComponent(a1);
    /** Lee varios rangos de una hoja. Una pestaña que no existe se devuelve como null (leer nunca crea nada). */
    async function read(id, ranges) {
      const one = async (list) => (await api('GET', SHEETS + id + '/values:batchGet?' + list.map((r) => 'ranges=' + encodeURIComponent(r)).join('&') + '&valueRenderOption=UNFORMATTED_VALUE&majorDimension=ROWS')).valueRanges.map((v) => v.values || []);
      try { return await one(ranges); }
      catch (err) {
        if (err.code !== 'missing') throw err;
        const out = [];
        for (const r of ranges) { try { out.push((await one([r]))[0]); } catch (x) { if (x.code !== 'missing') throw x; out.push(null); } }
        return out;
      }
    }
    /** Filas con datos (sin el encabezado), cada una con su número de fila en la hoja. */
    const rows = (values) => (values || []).slice(1).map((r, i) => ({ n: i + 2, r })).filter((x) => txt(x.r[0]).trim() !== '');
    const col = (r, i) => txt(r[i]);
    const colName = (n) => String.fromCharCode(64 + n);
    async function ensure(id, sheet) { // la pestaña falta: se crea con los títulos de siempre, como hacía el sistema anterior
      try { await api('POST', SHEETS + id + ':batchUpdate', { requests: [{ addSheet: { properties: { title: sheet } } }] }); } catch (err) { if (err.code) throw err; /* otra persona la creó recién */ }
      await api('PUT', rangeUrl(id, `${sheet}!A1:${colName(HEAD[sheet].length)}1`) + '?valueInputOption=RAW', { values: [HEAD[sheet]] });
    }
    async function append(id, sheet, list) {
      const go = () => api('POST', rangeUrl(id, `${sheet}!A:${colName(Math.max(HEAD[sheet].length, list[0].length))}`) + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { values: list.map((r) => r.map(safe)) });
      try { await go(); } catch (err) { if (err.code !== 'missing') throw err; await ensure(id, sheet); await go(); }
    }
    const put = (id, a1, values) => api('PUT', rangeUrl(id, a1) + '?valueInputOption=RAW', { values: values.map((r) => r.map(safe)) });
    const putMany = (id, data) => (data.length ? api('POST', SHEETS + id + '/values:batchUpdate', { valueInputOption: 'RAW', data: data.map((d) => ({ range: d.range, values: d.values.map((r) => r.map(safe)) })) }) : null);
    /** Busca la fila por su ID justo antes de escribir: mientras tanto otra persona pudo agregar o borrar filas. */
    async function find(id, sheet, lastCol, rowId, what) {
      const [v] = await read(id, [`${sheet}!A:${lastCol}`]), f = rows(v).find((x) => col(x.r, 0) === rowId);
      if (!rowId || !f) throw fail(`No encontramos ${what}. Puede que otra persona lo haya cambiado recién: actualizá la página.`);
      return f;
    }
    async function removeRow(id, sheet, lastCol, pred, what) {
      const meta = await api('GET', SHEETS + id + '?fields=' + encodeURIComponent('sheets.properties(sheetId,title)'));
      const sh = (meta.sheets || []).map((s) => s.properties).find((p) => p.title === sheet);
      const [v] = sh ? await read(id, [`${sheet}!A:${lastCol}`]) : [null], f = rows(v).find(pred);
      if (!f) throw fail(`No encontramos ${what}.`);
      await api('POST', SHEETS + id + ':batchUpdate', { requests: [{ deleteDimension: { range: { sheetId: sh.sheetId, dimension: 'ROWS', startIndex: f.n - 1, endIndex: f.n } } }] });
    }

    // ---------- fotos: al Drive de quien las sube, en «Gestionado Archivos/Laboratorio» ----------
    async function folder() {
      const get = async (name, parent) => {
        const q = `name='${name.replace(/['\\]/g, '\\$&')}' and mimeType='${FOLDER}' and '${parent}' in parents and trashed=false`;
        const r = await api('GET', DRIVE + 'files?q=' + encodeURIComponent(q) + '&fields=' + encodeURIComponent('files(id)') + '&spaces=drive');
        return r.files && r.files[0] ? r.files[0].id : (await api('POST', DRIVE + 'files?fields=id', { name, mimeType: FOLDER, parents: [parent] })).id;
      };
      return folderId || (folderId = await get('Laboratorio', await get(G.cfg.ROOT_FOLDER || 'Gestionado Archivos', 'root')));
    }
    /** Sube la foto y devuelve su dirección con el mismo formato que usaba el sistema anterior (miniatura de Drive). */
    async function upload(data, name) {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(data || ''));
      if (!m) return '';
      if (m[2].length > 4000000) throw fail('La foto es demasiado grande.');
      const b = 'gst' + uuid().replace(/-/g, '');
      const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [await folder()] })}\r\n--${b}\r\nContent-Type: ${m[1]}\r\nContent-Transfer-Encoding: base64\r\n\r\n${m[2]}\r\n--${b}--`;
      let f;
      try { f = await api('POST', UPLOAD + '?uploadType=multipart&fields=id', body, 'multipart/related; boundary=' + b); }
      catch (err) { if (err.code === 'auth') throw err; throw fail('No pudimos guardar la foto en tu Google Drive. Probá de nuevo o guardá sin foto.'); }
      if (!f || !/^[\w-]{10,}$/.test(f.id || '')) throw fail('No pudimos guardar la foto en tu Google Drive. Probá de nuevo o guardá sin foto.');
      try { await api('POST', DRIVE + 'files/' + f.id + '/permissions', { role: 'reader', type: 'anyone' }); } catch (err) { if (err.code === 'auth') throw err; /* el dominio no permite compartir por enlace */ }
      return 'https://drive.google.com/thumbnail?id=' + f.id + '&sz=w400';
    }

    // ---------- quién es quién ----------
    /** Pestaña «Usuarios» SIN la columna D (Password): se piden por separado A:C y E:F. */
    async function usersRead() {
      const [a, b] = await read(cfg.users, ['Usuarios!A:C', 'Usuarios!E:F']);
      const out = [];
      (a || []).forEach((r, i) => { if (!i) return; const email = str(col(r, 2), 200).toLowerCase(), e2 = (b && b[i]) || []; if (!str(col(r, 0), 100) && !email) return;
        out.push({ n: i + 1, id: str(col(r, 0), 100), nombre: str(col(r, 1), 80), email, rol: str(col(e2, 0), 20), labs: labList(col(e2, 1)) }); });
      return (cachedUsers = out);
    }
    /** Miembro efectivo: la ficha del sitio (por huella del correo), y encima lo que diga su fila en «Usuarios». */
    async function resolve(email) {
      const reg = cfg.members[await sha256(email)] || null;
      let users = null;
      try { users = await usersRead(); } catch (err) { if (err.code !== 'share') throw err; }
      const row = users && users.find((u) => u.email === email);
      if (!row && !reg) throw fail(`Tu cuenta ${email} no está habilitada en ${cfg.name}. Pedile acceso a quien administra${users ? '' : ' (tiene que agregarte y compartirte las hojas de cálculo)'}.`, 'denied');
      if (!users) throw fail(`Tu cuenta ${email} está habilitada, pero todavía no puede abrir las hojas de cálculo del laboratorio. Pedile a quien administra que las comparta con ${email} (con permiso para editar) y volvé a entrar.`, 'share');
      const role = reg && reg.rol === 'Admin' ? 'Admin' : row && ROLES.includes(row.rol) ? row.rol : (reg ? reg.rol : 'Docente'), own = reg && reg.rol === 'Admin' ? reg.labs : row && row.labs.length ? row.labs : (reg ? reg.labs : []); // el Admin del registro administra siempre: la hoja no lo puede degradar
      return { email, name: (row && row.nombre) || email.split('@')[0], role, labs: role === 'Admin' ? cfg.labs.slice() : cfg.labs.filter((l) => own.includes(l)) };
    }
    const view = () => ({ me: Object.assign({}, me, { labs: me.labs.slice() }), inst: { name: cfg.name, labs: cfg.labs.slice(), modules: Object.assign({}, cfg.modules) } });
    let turn = 0; // si se pisan dos inicios de sesión (el silencioso y el del botón), vale el último que se pidió
    async function signIn(interactive) {
      const mine = ++turn, stale = () => { if (mine !== turn) throw fail('Se inició otra sesión.', 'stale'); };
      const t = await request(interactive ? 'select_account' : '');
      stale(); me = null; token = t.token; expires = t.expires;
      const u = await api('GET', USERINFO), email = str(u && u.email, 200).toLowerCase();
      stale();
      if (!MAIL.test(email) || String(u.email_verified) === 'false') { token = ''; throw fail('Google no nos confirmó el correo de esa cuenta. Probá con otra.', 'denied'); }
      let who;
      try { who = await resolve(email); } catch (err) { stale(); token = ''; if (err.code === 'denied') { try { localStorage.removeItem(flag); } catch { /* sin almacenamiento */ } } throw err; }
      stale(); me = who;
      try { localStorage.setItem(flag, '1'); } catch { /* sin almacenamiento */ } // solo una marca: el token nunca se guarda
      return view();
    }
    function signOut() { turn++; token = ''; expires = 0; me = null; cachedUsers = []; try { localStorage.removeItem(flag); } catch { /* sin almacenamiento */ } }
    const remembered = () => { try { return localStorage.getItem(flag) === '1'; } catch { return false; } };

    // ---------- operaciones (mismas respuestas que el conector) ----------
    const estadoOut = (v) => (/repar|fuera/i.test(v) ? 'Reparación' : 'Funcionamiento');
    function itemOut(x) {
      const r = x.r, cantidad = num(r[2]); let d = {}, b = '', g = '', f = '';
      try { d = JSON.parse(col(r, 9) || '{}') || {}; } catch { d = {}; }
      if (d && typeof d === 'object') Object.keys(d).forEach((k) => { const p = k.toLowerCase(); if (p.startsWith('bueno')) b = num(d[k]); else if (p.startsWith('regular')) g = num(d[k]); else if (p.startsWith('fuera')) f = num(d[k]); });
      const dist = (b !== '' || g !== '' || f !== '') && num(b) + num(g) + num(f) === cantidad;
      return { id: col(r, 0), nombre: col(r, 1), cantidad, estado: estadoOut(col(r, 3)), categoria: col(r, 4), descripcion: col(r, 5), ubicacion: col(r, 7), foto: link(col(r, 6)),
        bueno: dist ? num(b) : null, regular: dist ? num(g) : null, fuera: dist ? num(f) : null };
    }
    const catsOf = (v) => [...new Set(rows(v).map((x) => col(x.r, 1).trim()).filter(Boolean))];
    const addMov = (c, tipo, id, nombre, cantidad, motivo) => append(c.id, 'AltasBajas', [[uuid(), today(), tipo, id, nombre, cantidad, motivo, me.name]]);
    const invRow = (id, it, estado, foto, fotoUbic) => { const dist = it.bueno != null && it.bueno !== '';
      return [id, str(it.nombre, 200), num(it.cantidad), estado, str(it.categoria, 100), str(it.descripcion, 1000), foto, str(it.ubicacion, 200), fotoUbic,
        dist ? JSON.stringify({ Bueno: num(it.bueno), Regular: num(it.regular), 'Fuera de servicio': num(it.fuera) }) : '']; };
    function solOut(x, lab) {
      const r = x.r, docs = [col(r, 13), col(r, 14)].join('|||').split('|||').map(link).filter(Boolean), desde = isoDate(r[2]);
      return { id: col(r, 0), fecha: '', lab: col(r, 12).trim() || lab, practica: col(r, 1), desde, hasta: isoDate(r[3]) || desde, dias: diasOut(r[4]), materiales: col(r, 5),
        extra: (col(r, 6) + (docs.length ? '\nArchivos adjuntos:\n' + docs.join('\n') : '')).trim(), docente: col(r, 7), correo: col(r, 8).trim().toLowerCase(),
        estado: /prepar|lista|complet/i.test(col(r, 9)) ? 'Preparada' : 'Pendiente', observaciones: col(r, 11), preparador: '', foto: link(col(r, 10)) };
    }
    const bitLab = (x) => col(x.r, 8).trim() || cfg.labs[0];
    const TIPO_OLD = 'Práctica Preparada', TIPO_NEW = 'Práctica preparada'; // el sistema anterior lo escribía con mayúscula

    const OPS = {
      // --- inventario ---
      inv: { module: 'inventario', run: async (c) => {
        const [inv, cats] = await read(c.id, ['Inventario!A:J', 'Categorias!A:B']);
        return { items: rows(inv).filter((x) => col(x.r, 3) !== BAJA).map(itemOut), cats: catsOf(cats) };
      } },
      invSave: { module: 'inventario', prep: true, write: true, run: async (c, req) => {
        const it = req.item || {}, id = str(it.id, 100), cantidad = num(it.cantidad), dist = it.bueno != null && it.bueno !== '';
        if (!str(it.nombre, 200)) throw fail('El nombre es obligatorio.');
        const [cats] = await read(c.id, ['Categorias!A:B']);
        if (!catsOf(cats).includes(str(it.categoria, 100))) throw fail('Elegí una categoría de la lista.');
        if (dist && num(it.bueno) + num(it.regular) + num(it.fuera) !== cantidad) throw fail('La suma por estado de conservación tiene que coincidir con la cantidad total.');
        const estado = it.estado === 'Reparación' ? 'Reparación' : 'Funcionamiento', data = String(it.foto || '');
        const nueva = data.startsWith('data:') ? await upload(data, 'elemento_' + Date.now() + '.jpg') : null;
        if (id) {
          const f = await find(c.id, 'Inventario', 'J', id, 'ese elemento'), old = col(f.r, 3);
          const foto = nueva != null ? nueva : (data === '' ? '' : col(f.r, 6));
          await put(c.id, `Inventario!A${f.n}:J${f.n}`, [invRow(id, it, old && old !== BAJA && estadoOut(old) === estado ? old : estado, foto, col(f.r, 8))]);
          return { id };
        }
        const nid = uuid(), row = invRow(nid, it, estado, nueva || '', '');
        await append(c.id, 'Inventario', [row]);
        if (row[2] > 0) await addMov(c, 'Alta', nid, row[1], row[2], 'Alta inicial en el inventario');
        return { id: nid };
      } },
      invDelete: { module: 'inventario', prep: true, write: true, run: async (c, req) => {
        const f = await find(c.id, 'Inventario', 'J', str(req.id, 100), 'ese elemento');
        await put(c.id, `Inventario!D${f.n}`, [[BAJA]]);
        await addMov(c, 'Baja', col(f.r, 0), col(f.r, 1), num(f.r[2]), 'Dado de baja desde el inventario');
        return {};
      } },
      invImport: { module: 'inventario', prep: true, write: true, run: async (c, req) => {
        const list = (req.rows || []).slice(0, 500), [inv, cats] = await read(c.id, ['Inventario!A:J', 'Categorias!A:B']);
        const known = catsOf(cats), have = rows(inv), newCats = [], add = [], upd = []; let n = 0;
        list.forEach((it) => {
          const nombre = str(it.nombre, 200); if (!nombre) return;
          const categoria = str(it.categoria, 100) || 'Otros', estado = it.estado === 'Reparación' ? 'Reparación' : 'Funcionamiento';
          if (!known.includes(categoria)) { known.push(categoria); newCats.push([uuid(), categoria]); }
          const item = { nombre, cantidad: it.cantidad, categoria, descripcion: it.descripcion, ubicacion: it.ubicacion };
          const f = have.find((x) => col(x.r, 1).trim().toLowerCase() === nombre.toLowerCase()), mine = add.find((r) => r[1].toLowerCase() === nombre.toLowerCase());
          if (f) upd.push({ range: `Inventario!A${f.n}:J${f.n}`, values: [invRow(col(f.r, 0), item, estado, col(f.r, 6), col(f.r, 8))] });
          else if (mine) Object.assign(mine, invRow(mine[0], item, estado, '', ''));
          else add.push(invRow(uuid(), item, estado, '', ''));
          n++;
        });
        if (newCats.length) await append(c.id, 'Categorias', newCats);
        await putMany(c.id, upd);
        if (add.length) await append(c.id, 'Inventario', add);
        return { count: n };
      } },
      // --- categorías ---
      catSave: { module: 'inventario', prep: true, write: true, run: async (c, req) => {
        const name = str(req.name, 100), old = str(req.old, 100);
        if (!name) throw fail('Escribí el nombre de la categoría.');
        const [cats, inv] = await read(c.id, ['Categorias!A:B', 'Inventario!A:E']);
        if (catsOf(cats).includes(name)) throw fail('Ya existe una categoría con ese nombre.');
        if (!old) { await append(c.id, 'Categorias', [[uuid(), name]]); return {}; }
        const f = rows(cats).find((x) => col(x.r, 1).trim() === old);
        if (!f) throw fail('No encontramos esa categoría.');
        await putMany(c.id, [{ range: `Categorias!B${f.n}`, values: [[name]] }].concat(rows(inv).filter((x) => col(x.r, 4).trim() === old).map((x) => ({ range: `Inventario!E${x.n}`, values: [[name]] }))));
        return {};
      } },
      catDelete: { module: 'inventario', prep: true, write: true, run: async (c, req) => {
        const name = str(req.name, 100), [inv] = await read(c.id, ['Inventario!A:E']);
        if (rows(inv).some((x) => col(x.r, 4).trim() === name && col(x.r, 3) !== BAJA)) throw fail('Hay elementos que usan esa categoría. Cambiales la categoría antes de eliminarla.');
        await removeRow(c.id, 'Categorias', 'B', (x) => col(x.r, 1).trim() === name, 'esa categoría');
        return {};
      } },
      // --- altas y bajas ---
      movs: { module: 'inventario', prep: true, run: async (c) => {
        const [v] = await read(c.id, ['AltasBajas!A:H']);
        return { movs: rows(v).map((x) => ({ id: col(x.r, 0), fecha: isoDate(x.r[1], true), tipo: /baja/i.test(col(x.r, 2)) ? 'Baja' : 'Alta', elemento: col(x.r, 4), cantidad: num(x.r[5]), motivo: col(x.r, 6), usuario: col(x.r, 7) })).reverse() };
      } },
      movAdd: { module: 'inventario', prep: true, write: true, run: async (c, req) => {
        const tipo = req.tipo === 'Baja' ? 'Baja' : 'Alta', n = num(req.cantidad), motivo = str(req.motivo, 500);
        if (n < 1) throw fail('La cantidad tiene que ser mayor que cero.');
        if (!motivo) throw fail('Escribí el motivo.');
        const f = await find(c.id, 'Inventario', 'J', str(req.id, 100), 'ese elemento'), actual = num(f.r[2]);
        if (col(f.r, 3) === BAJA) throw fail('No encontramos ese elemento.');
        if (tipo === 'Baja' && n > actual) throw fail(`No se pueden dar de baja ${n}: solo hay ${actual}.`);
        const cantidad = tipo === 'Alta' ? actual + n : actual - n;
        // la distribución por estado deja de coincidir: se vuelve a cargar al editar
        await putMany(c.id, [{ range: `Inventario!C${f.n}`, values: [[cantidad]] }, { range: `Inventario!J${f.n}`, values: [['']] }]);
        await addMov(c, tipo, col(f.r, 0), col(f.r, 1), n, motivo);
        return { cantidad };
      } },
      // --- solicitudes de práctica ---
      sols: { module: 'solicitudes', run: async (c) => {
        const [v] = await read(c.id, ['Solicitudes!A:O']);
        const all = rows(v).map((x) => solOut(x, c.lab)).filter((s) => s.lab === c.lab).reverse();
        return { sols: me.role === 'Docente' ? all.filter((s) => s.correo === me.email) : all };
      } },
      solSave: { module: 'solicitudes', write: true, run: async (c, req) => {
        const s = req.sol || {}, practica = str(s.practica, 200), desde = str(s.desde, 10), hasta = str(s.hasta, 10);
        const dias = str(s.dias, 3000), materiales = str(s.materiales, 4000), extra = str(s.extra, 2000);
        if (!practica) throw fail('Escribí el nombre de la práctica.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || desde > hasta) throw fail('Revisá las fechas: la de inicio tiene que ser anterior a la de fin.');
        if (!dias) throw fail('Elegí al menos un día con sus horas.');
        if (!materiales && !extra) throw fail('Indicá al menos un material.');
        const id = uuid();
        await append(c.id, 'Solicitudes', [[id, practica, desde, hasta, dias.replace(/\s*\n\s*/g, ' | '), materiales, extra, me.name, me.email, 'Pendiente', '', '', c.lab, '', '']]);
        // Sin servidor no se pueden mandar correos: se devuelve un enlace mailto: para que la persona avise desde su programa de correo.
        let users = cachedUsers; try { users = await usersRead(); } catch { /* se usa la última lista leída */ }
        const to = users.filter((u) => u.rol === 'Preparador' && u.labs.includes(c.lab) && u.email !== me.email).map((u) => u.email);
        return { id, mail: false, aviso: mailto(to, 'Nueva solicitud de práctica: ' + practica,
          `Hay una nueva solicitud de materiales para el laboratorio ${c.lab}.\n\nPráctica: ${practica}\nDocente: ${me.name}\nPeríodo: ${dmy(desde)} a ${dmy(hasta)}\nDías y horas:\n${dias}\n\nMateriales:\n${materiales || '—'}${extra ? '\n\nMateriales adicionales:\n' + extra : ''}\n\nCuando esté lista, marcala como preparada en Gestionado.`) };
      } },
      solReady: { module: 'solicitudes', prep: true, write: true, run: async (c, req) => {
        const id = str(req.id, 100), obs = str(req.obs, 2000);
        const foto = await upload(req.foto, 'preparacion_' + Date.now() + '.jpg');
        const f = await find(c.id, 'Solicitudes', 'O', id, 'esa solicitud'), s = solOut(f, c.lab);
        if (s.lab !== c.lab) throw fail('No encontramos esa solicitud.');
        if (s.estado === 'Preparada') throw fail('Esa solicitud ya estaba marcada como preparada.');
        await put(c.id, `Solicitudes!J${f.n}:L${f.n}`, [['Preparada', foto, obs]]);
        if (cfg.bit) await append(cfg.bit, 'Bitacora', [[uuid(), today(), TIPO_OLD, s.practica, s.materiales, s.docente, obs || 'Solicitud preparada', me.name, c.lab]]);
        return { mail: false, aviso: mailto(s.correo === me.email ? [] : [s.correo], 'Práctica preparada: ' + s.practica,
          `Hola, ${s.docente}.\n\nLos materiales de tu solicitud ya están preparados.\n\nPráctica: ${s.practica}\nLaboratorio: ${c.lab}\nDías y horas:\n${s.dias}\n\nMateriales:\n${s.materiales || '—'}\n\nObservaciones de quien preparó:\n${obs || 'Sin observaciones'}\n\nPreparó: ${me.name}`) };
      } },
      // --- bitácora (una sola hoja para todos los laboratorios) ---
      bits: { module: 'bitacora', prep: true, run: async (c) => {
        const [v] = await read(cfg.bit, ['Bitacora!A:I']);
        return { bits: rows(v).filter((x) => bitLab(x) === c.lab).map((x) => { const tipo = col(x.r, 2).trim() || TIPO_NEW;
          return { id: col(x.r, 0), fecha: isoDate(x.r[1]), tipo: tipo === TIPO_OLD ? TIPO_NEW : tipo, tarea: col(x.r, 3), items: col(x.r, 4), responsable: col(x.r, 5), observaciones: col(x.r, 6), autor: col(x.r, 7) }; })
          .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0)) };
      } },
      bitSave: { module: 'bitacora', prep: true, write: true, run: async (c, req) => {
        const b = req.bit || {}, fecha = str(b.fecha, 10), tarea = str(b.tarea, 300), responsable = str(b.responsable, 200), id = str(b.id, 100), tipo = str(b.tipo, 60) || 'Otro';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw fail('Elegí la fecha.');
        if (!tarea || !responsable) throw fail('Completá la tarea y el responsable.');
        const v = [id || uuid(), fecha, tipo === TIPO_NEW ? TIPO_OLD : tipo, tarea, str(b.items, 3000), responsable, str(b.observaciones, 3000), me.name, c.lab];
        if (id) { const f = await find(cfg.bit, 'Bitacora', 'I', id, 'esa entrada'); if (bitLab(f) !== c.lab) throw fail('No encontramos esa entrada.'); await put(cfg.bit, `Bitacora!A${f.n}:I${f.n}`, [v]); }
        else await append(cfg.bit, 'Bitacora', [v]);
        return { id: v[0] };
      } },
      bitDelete: { module: 'bitacora', prep: true, write: true, run: async (c, req) => {
        const id = str(req.id, 100);
        await removeRow(cfg.bit, 'Bitacora', 'I', (x) => col(x.r, 0) === id && bitLab(x) === c.lab, 'esa entrada');
        return {};
      } },
      // --- usuarios (solo Admin): filas de la pestaña «Usuarios», sin tocar jamás la columna Password ---
      users: { admin: true, run: async () => ({ users: (await usersRead()).map((u) => ({ id: u.id, nombre: u.nombre, email: u.email, rol: ROLES.includes(u.rol) ? u.rol : 'Docente', labs: u.labs.filter((l) => cfg.labs.includes(l)) })),
        fijos: Object.keys(cfg.members).length, hojas: links() }) },
      userSave: { admin: true, write: true, run: async (c, req) => {
        const u = req.user || {}, id = str(u.id, 100), nombre = str(u.nombre, 80), email = str(u.email, 200).toLowerCase(), rol = ROLES.includes(u.rol) ? u.rol : '';
        const labs = (Array.isArray(u.labs) ? u.labs : []).filter((l) => cfg.labs.includes(l));
        if (!nombre) throw fail('Escribí el nombre.');
        if (!MAIL.test(email)) throw fail('Revisá el correo: tiene que ser la cuenta de Google de la persona.');
        if (!rol) throw fail('Elegí un rol.');
        if (rol !== 'Admin' && !labs.length) throw fail('Elegí al menos un laboratorio.');
        const all = await usersRead();
        if (all.some((x) => x.email === email && x.id !== id)) throw fail('Ya hay una persona con ese correo.');
        const own = (rol === 'Admin' ? cfg.labs : labs).join(',');
        if (!id) { await append(cfg.users, 'Usuarios', [[uuid(), nombre, email, '', rol, own]]); return {}; } // Password queda vacía
        const f = all.find((x) => x.id === id);
        if (!f) throw fail('No encontramos a esa persona. Puede que otra persona haya cambiado la lista recién: actualizá la página.');
        if (f.email === me.email && rol !== 'Admin') throw fail('No podés quitarte a vos el rol de Admin.');
        await putMany(cfg.users, [{ range: `Usuarios!A${f.n}:C${f.n}`, values: [[id, nombre, email]] }, { range: `Usuarios!E${f.n}:F${f.n}`, values: [[rol, own]] }]);
        return {};
      } },
      userDelete: { admin: true, write: true, run: async (c, req) => {
        const id = str(req.id, 100), all = await usersRead(), f = all.find((x) => x.id === id);
        if (!id || !f) throw fail('No encontramos a esa persona.');
        if (f.email === me.email) throw fail('No podés quitar tu propia cuenta.');
        await removeRow(cfg.users, 'Usuarios', 'A', (x) => col(x.r, 0) === id, 'a esa persona');
        return {};
      } },
    };
    function links() {
      // si todo vive en una carpeta, alcanza con compartir la carpeta: las hojas heredan el acceso
      if (cfg.folder) return [{ label: 'Carpeta del laboratorio', url: 'https://drive.google.com/drive/folders/' + cfg.folder, carpeta: true }];
      const out = cfg.labs.map((l) => ({ label: 'Hoja de ' + l, id: cfg.sheets[l] }));
      if (cfg.bit && !out.some((x) => x.id === cfg.bit)) out.push({ label: 'Bitácora', id: cfg.bit });
      if (!out.some((x) => x.id === cfg.users)) out.push({ label: 'Usuarios', id: cfg.users });
      return out.map((x) => ({ label: x.label, url: 'https://docs.google.com/spreadsheets/d/' + x.id + '/edit' }));
    }
    /** Mismas reglas que el conector (módulo, laboratorio, rol), pero aplicadas acá, en el navegador: ver la nota de arriba. */
    function call(op, lab, extra) {
      const o = Object.prototype.hasOwnProperty.call(OPS, op) ? OPS[op] : null;
      const run = async () => {
        if (!me) throw fail('Tu sesión venció. Volvé a entrar.', 'auth');
        if (!o) throw fail('Acción desconocida.');
        if (o.admin) { if (me.role !== 'Admin') throw fail('Solo quien administra puede hacer eso.'); return o.run({}, extra || {}); }
        if (!cfg.modules[o.module]) throw fail('Ese módulo no está habilitado en tu institución.');
        lab = str(lab, 100);
        if (!me.labs.includes(lab)) throw fail('No tenés acceso a ese laboratorio.');
        if (o.prep && me.role === 'Docente') throw fail('Tu rol no permite hacer eso.');
        return o.run({ lab, id: cfg.sheets[lab] }, extra || {});
      };
      if (!o || !o.write) return run();
      const p = queue.then(run, run); queue = p.catch(() => {}); return p; // las escrituras de esta pestaña van de a una
    }
    return { direct: true, name: cfg.name, signIn, signOut, remembered, call };
  }

  G.directo = { parse, create, sha256, safe, SCOPES };
})();
