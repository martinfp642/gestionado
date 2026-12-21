// Gestionado · IT: inventarios, entregas y devoluciones sobre una hoja de cálculo de la institución.
// No hay servidor: el navegador de cada persona habla con Google con su propia cuenta.
// SPDX-License-Identifier: GPL-3.0-or-later
(function () {
  'use strict';
  const G = window.G, D = window.ItDatos, e = G.esc, $ = (s, el) => (el || document).querySelector(s), view = $('#view');
  const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/', SCOPES = 'https://www.googleapis.com/auth/spreadsheets email', MAILSCOPE = 'https://www.googleapis.com/auth/gmail.send';
  const slug = (new URLSearchParams(location.search).get('k') || '').toLowerCase();
  const S = { cfg: null, name: '', me: '', data: {}, tab: 'inicio', q: '', f: {}, busy: false };
  const tokens = {}; // por permiso; viven solo en memoria
  const fail = (m, code) => Object.assign(new Error(m), { code });

  // ───── Google
  function gsi() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = () => ok(); s.onerror = () => bad(fail('No pudimos cargar el inicio de sesión de Google. Revisá tu conexión.')); document.head.appendChild(s); });
  }
  async function token(scope, prompt) {
    const t = tokens[scope]; if (t && Date.now() < t.until) return t.value;
    await gsi();
    return new Promise((ok, bad) => {
      google.accounts.oauth2.initTokenClient({ client_id: G.cfg.GOOGLE_CLIENT_ID, scope, hint: S.me || undefined,
        callback: (r) => {
          if (!r || r.error || !r.access_token) return bad(fail(r && r.error === 'access_denied' ? 'No aceptaste el permiso.' : 'Google no completó el pedido. Probá de nuevo.', 'google'));
          const need = scope.split(' ').filter((x) => x.startsWith('https://'));
          if (r.scope && !need.every((x) => String(r.scope).split(' ').includes(x))) return bad(fail('Faltó marcar un permiso en la ventana de Google. Probá de nuevo y dejá marcadas todas las casillas.', 'google'));
          tokens[scope] = { value: r.access_token, until: Date.now() + (Math.max(120, Number(r.expires_in) || 3600) - 60) * 1000 }; ok(r.access_token);
        },
        error_callback: () => bad(fail('El navegador no dejó abrir la ventana de Google. Tocá el botón de nuevo.', 'popup')) }).requestAccessToken({ prompt: prompt || '' });
    });
  }
  async function api(method, url, body, scope) {
    const send = async () => fetch(url, { method, headers: Object.assign({ Authorization: 'Bearer ' + await token(scope || SCOPES) }, body == null ? {} : { 'Content-Type': 'application/json' }), body: body == null ? undefined : JSON.stringify(body) });
    let r; try { r = await send(); if (r.status === 401) { delete tokens[scope || SCOPES]; r = await send(); } } catch (err) { if (err.code) throw err; throw fail('No pudimos conectar con Google. Revisá tu conexión.'); }
    let j = {}; try { j = await r.json(); } catch { /* vacío */ }
    if (r.ok) return j;
    if (url.startsWith(SHEETS) && (r.status === 403 || r.status === 404)) throw fail(`Tu cuenta ${S.me} está habilitada, pero todavía no puede abrir la planilla. Pedí que te compartan la carpeta de IT con permiso para editar y volvé a entrar.`, 'share');
    if (r.status === 429) throw fail('Google está recibiendo demasiados pedidos. Esperá un minuto y probá de nuevo.');
    throw fail((scope === MAILSCOPE ? 'Gmail' : 'Google') + ' no pudo completar la operación.', 'api');
  }
  const batchGet = async (id, ranges) => (await api('GET', SHEETS + id + '/values:batchGet?' + ranges.map((r) => 'ranges=' + encodeURIComponent(r)).join('&') + '&valueRenderOption=UNFORMATTED_VALUE')).valueRanges.map((v) => v.values || []);
  const tabs = Object.keys(D.TABLES);
  async function load() { const v = await batchGet(S.cfg.hoja, tabs.map((t) => D.range(t))); tabs.forEach((t, i) => { S.data[t] = D.fromRows(t, v[i]); }); }
  /** Parámetros de la red (pestaña Config: Clave, Valor). Si la pestaña no existe, se usan los valores por defecto. */
  async function loadNet() { try { const v = (await batchGet(S.cfg.hoja, ['Config!A1:B40']))[0]; S.net = Object.fromEntries(v.slice(1).map((r) => [D.txt(r[0]).trim(), D.txt(r[1]).trim()]).filter((r) => r[0])); } catch (err) { if (err.code !== 'api') throw err; S.net = S.net || {}; } }
  async function saveNet(n) {
    const values = [['Clave', 'Valor'], ...['prefijo', 'puerta', 'dns1', 'dns2'].map((k) => [k, D.safe(n[k])])], put = () => api('PUT', SHEETS + S.cfg.hoja + '/values/' + encodeURIComponent('Config!A1:B5') + '?valueInputOption=RAW', { values });
    try { await put(); } catch (err) { if (err.code !== 'api') throw err; await api('POST', SHEETS + S.cfg.hoja + ':batchUpdate', { requests: [{ addSheet: { properties: { title: 'Config' } } }] }); await put(); }
    S.net = n;
  }
  /** Escribe varias filas de una vez (control por salón). Ubica cada fila por su ID justo antes. */
  async function updateMany(t, list) {
    if (!list.length) return;
    const col = (await batchGet(S.cfg.hoja, [`${t}!A1:A5000`]))[0], at = new Map(col.map((r, n) => [D.txt(r[0]).trim(), n + 1]));
    const data = list.map((o) => { const n = at.get(o.ID); if (!n || n < 2) throw fail('Algún equipo ya no está en la planilla. Actualizá la página y probá de nuevo.', 'gone'); return { range: D.range(t, n), values: [D.toRow(t, o)] }; });
    await api('POST', SHEETS + S.cfg.hoja + '/values:batchUpdate', { valueInputOption: 'RAW', data });
  }
  async function append(t, list) {
    if (!list.length) return;
    await api('POST', SHEETS + S.cfg.hoja + '/values/' + encodeURIComponent(D.range(t)) + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { values: list.map((o) => D.toRow(t, o)) });
  }
  /** Busca la fila por ID justo antes de escribir, por si otra persona movió filas. */
  async function rowOf(t, id) { const col = (await batchGet(S.cfg.hoja, [`${t}!A1:A5000`]))[0]; const i = col.findIndex((r, n) => n > 0 && D.txt(r[0]).trim() === id); if (i < 0) throw fail('Ese registro ya no está en la planilla. Actualizá la página.', 'gone'); return i + 1; }
  async function update(t, o) { const n = await rowOf(t, o.ID); await api('PUT', SHEETS + S.cfg.hoja + '/values/' + encodeURIComponent(D.range(t, n)) + '?valueInputOption=RAW', { values: [D.toRow(t, o)] }); }
  async function remove(t, id) { const n = await rowOf(t, id); await api('POST', SHEETS + S.cfg.hoja + '/values/' + encodeURIComponent(D.range(t, n)) + ':clear', {}); }
  async function sendMail(to, subject, text) { await api('POST', 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { raw: D.mime(to, subject, text) }, MAILSCOPE); }

  // ───── utilidades de pantalla
  function toast(text, bad) { document.querySelectorAll('.it-toast').forEach((x) => x.remove()); const el = document.createElement('div'); el.className = 'alert alert-' + (bad ? 'danger' : 'success') + ' it-toast'; el.setAttribute('role', 'status'); el.textContent = text; document.body.appendChild(el); setTimeout(() => el.remove(), bad ? 9000 : 5000); }
  function modal(title, body, foot) {
    const root = $('#modal-root'); root.innerHTML = `<div class="gst-modal" role="dialog" aria-modal="true" aria-label="${e(title)}"><div class="modal-content"><div class="modal-header"><h5 class="modal-title">${e(title)}</h5><button type="button" class="btn-close" data-close aria-label="Cerrar"></button></div><form id="mform"><div class="modal-body">${body}</div><div class="modal-footer">${foot || ''}</div></form></div></div>`;
    const first = $('input:not([type=hidden]),select,textarea', root); if (first) first.focus();
    return root;
  }
  const closeModal = () => { $('#modal-root').innerHTML = ''; };
  async function run(fn, btn) {
    if (S.busy) return; S.busy = true; const old = btn && btn.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Un momento…'; }
    try { await fn(); } catch (err) { toast(err && err.code ? err.message : 'Algo salió mal. Probá de nuevo.', true); if (!(err && err.code)) console.error(err); }
    finally { S.busy = false; if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; } }
  }
  const badge = (v) => { const c = { 'En el salón': 'green', Guardado: 'blue', Entregado: 'orange', 'En reparación': 'red', 'De baja': 'secondary', OK: 'green', Roto: 'red', Abierta: 'red', 'En curso': 'orange', Resuelta: 'green' }[v]; return v ? `<span class="badge bg-${c || 'secondary'}-lt">${e(v)}</span>` : ''; };
  const field = (c, v, id) => { const name = `f-${c.k}`, lab = `<label class="form-label ${c.req ? 'required' : ''}" for="${id || name}">${e(c.k)}</label>`, hint = c.hint ? `<div class="form-hint">${e(c.hint)}</div>` : '';
    if (c.opt) { const opts = c.opt.includes(v) || !v ? c.opt : [v, ...c.opt]; return `<div class="col-md-6 mb-3">${lab}<select class="form-select" name="${e(c.k)}" id="${id || name}" ${c.req ? 'required' : ''}><option value="">—</option>${opts.map((o) => `<option ${o === v ? 'selected' : ''}>${e(o)}</option>`).join('')}</select>${hint}</div>`; }
    if (c.long) return `<div class="col-12 mb-3">${lab}<textarea class="form-control" rows="2" name="${e(c.k)}" id="${id || name}" maxlength="3000">${e(v)}</textarea>${hint}</div>`;
    return `<div class="col-md-6 mb-3">${lab}<input class="form-control" type="${c.type || 'text'}" name="${e(c.k)}" id="${id || name}" value="${e(v)}" maxlength="300" ${c.req ? 'required' : ''}>${hint}</div>`; };
  const formData = () => Object.fromEntries([...new FormData($('#mform'))].map(([k, v]) => [k, String(v).trim()]));

  // ───── pantallas
  const NAV = [['inicio', 'home', 'Inicio'], ['Equipos', 'device-laptop', 'Equipos'], ['entregas', 'arrows-exchange', 'Entregas'], ['Red', 'network', 'Red'], ['Salones', 'door', 'Salones'], ['Incidencias', 'alert-triangle', 'Incidencias'], ['Cuentas', 'users', 'Cuentas']];
  function shell(inner) {
    view.innerHTML = `<div class="container-xl py-3"><div class="d-flex flex-wrap align-items-center gap-2 mb-3 d-print-none"><div class="me-auto"><div class="page-pretitle">${e(S.name)}</div><h1 class="page-title">IT</h1></div><span class="text-secondary small">${e(S.me)}</span><button class="btn btn-sm" data-act="salir">Salir</button></div>
      <ul class="nav nav-pills mb-3 d-print-none it-nav">${NAV.map(([k, i, t]) => `<li class="nav-item"><a class="nav-link ${S.tab === k ? 'active' : ''}" href="#/${k}" ${S.tab === k ? 'aria-current="page"' : ''}><i class="ti ti-${i} me-1"></i>${t}</a></li>`).join('')}</ul>${inner}</div><div id="acta" class="d-none d-print-block"></div>`;
  }
  function render() { if (S.tab === 'inicio') return vInicio(); if (S.tab === 'entregas') return vEntregas(); if (S.tab === 'Equipos') return S.modo === 'lista' ? vLista() : vSalon(); if (D.TABLES[S.tab]) return vTabla(S.tab); S.tab = 'inicio'; vInicio(); }
  const count = (t, fn) => S.data[t].filter(fn).length;
  const emptyBase = () => ['Equipos', 'Red', 'Salones', 'Cuentas'].every((t) => !S.data[t].length);

  function vInicio() {
    const out = count('Equipos', (x) => x.Estado === 'Entregado'), rep = count('Equipos', (x) => x.Estado === 'En reparación'), open = count('Incidencias', (x) => x.Estado !== 'Resuelta');
    const big = (act, icon, title, text) => `<div class="col-md-6 col-lg-3"><button class="card card-link it-big w-100 text-start h-100" data-act="${act}"><div class="card-body"><i class="ti ti-${icon} it-ico"></i><div class="h3 mb-1">${title}</div><div class="text-secondary">${text}</div></div></button></div>`;
    shell(`${emptyBase() && S.cfg.origen ? `<div class="card mb-3 border-primary"><div class="card-body"><h3 class="card-title">Primer paso: traer lo que ya tenías</h3><p class="text-secondary">La base está vacía. Podemos copiar a la base nueva los equipos Ceibal, las computadoras de gestión, la red, los salones y las cuentas que están en las planillas de la carpeta de IT. Las planillas viejas no se tocan y las contraseñas no se copian.</p><button class="btn btn-primary" data-act="importar"><i class="ti ti-download me-2"></i>Traer los datos</button></div></div>` : ''}
      <div class="row row-cards mb-3">${G.stat('Equipos', S.data.Equipos.length, 'en el inventario')}${G.stat('Entregados', out, out ? 'en manos de alguien' : 'todo devuelto')}${G.stat('En reparación', rep, '')}${G.stat('Incidencias abiertas', open, '')}</div>
      <h2 class="h3">¿Qué querés hacer?</h2>
      <div class="row row-cards mb-3">${big('entregar', 'arrow-up-right', 'Entregar un equipo', 'Queda registrado y la persona recibe un comprobante por correo.')}${big('recibir', 'arrow-down-left', 'Recibir una devolución', 'Se guarda el estado en que vuelve y se manda la constancia.')}${big('nueva-incidencia', 'alert-triangle', 'Anotar un problema', 'Algo no anda en un salón o en una oficina.')}${big('ir-equipos', 'search', 'Buscar un equipo', 'Dónde está, quién lo tiene y su historial.')}</div>
      <p class="text-secondary small">Los datos están en una hoja de cálculo de la institución: <a href="https://docs.google.com/spreadsheets/d/${e(S.cfg.hoja)}/edit" target="_blank" rel="noopener">abrir la base</a>${S.cfg.carpeta ? ` · <a href="https://drive.google.com/drive/folders/${e(S.cfg.carpeta)}" target="_blank" rel="noopener">carpeta de IT</a>` : ''}.</p>`);
  }

  // ───── Equipos por salón: ver un salón y tildar rápido qué está guardado y qué tiene cargador
  const modos = () => `<div class="btn-group mb-3 d-print-none" role="group" aria-label="Cómo ver los equipos"><button class="btn ${S.modo !== 'lista' ? 'btn-primary' : ''}" data-act="modo" data-id="salon"><i class="ti ti-door me-1"></i>Por salón</button><button class="btn ${S.modo === 'lista' ? 'btn-primary' : ''}" data-act="modo" data-id="lista"><i class="ti ti-list me-1"></i>Lista completa</button></div>`;
  const pend = () => (S.pend = S.pend || {});
  const now = (x) => Object.assign({}, x, pend()[x.ID] || {});
  function stage(x, change) { const p = Object.assign({}, pend()[x.ID] || {}, change); for (const k of Object.keys(p)) if (p[k] === x[k]) delete p[k]; if (Object.keys(p).length) pend()[x.ID] = p; else delete pend()[x.ID]; }
  const seg = (id, k, v, text, on, cls) => `<button type="button" class="btn btn-sm ${on ? cls : ''}" data-act="tick" data-id="${e(id)}" data-k="${k}" data-v="${e(v)}" aria-pressed="${on}">${text}</button>`;
  /** Las celdas de un equipo que se tildan: nombre, dónde está y cargador. */
  function ticks(x, serie) {
    const c = D.charger(x.Cargador), fixed = !['Guardado', 'En el salón'].includes(x.Estado);
    return `<td><button type="button" class="btn btn-link p-0 fw-medium text-start" data-act="abrir" data-id="${e(x.ID)}" title="Abrir la ficha completa">${e(x.Nombre)}</button>${serie && x.Serie ? `<div class="text-secondary small">${e(x.Serie)}</div>` : ''}</td>
        <td>${fixed ? `${badge(x.Estado)}${x.Responsable ? `<div class="text-secondary small">${e(x.Responsable)}</div>` : ''}` : `<div class="btn-group">${seg(x.ID, 'Estado', 'Guardado', 'Guardada', x.Estado === 'Guardado', 'btn-success')}${seg(x.ID, 'Estado', 'En el salón', 'En el salón', x.Estado === 'En el salón', 'btn-primary')}</div>`}</td>
        <td><div class="btn-group">${seg(x.ID, 'Cargador', 'Sí', 'Con cargador', c === 'si', 'btn-success')}${seg(x.ID, 'Cargador', 'No', 'Sin cargador', c === 'no', 'btn-danger')}</div>${c === '' ? '<div class="text-secondary small">sin anotar</div>' : ''}</td>`;
  }
  const massBtns = () => `<div class="btn-group d-print-none"><button class="btn btn-sm" data-act="todos" data-k="Estado" data-v="Guardado">Guardadas</button><button class="btn btn-sm" data-act="todos" data-k="Estado" data-v="En el salón">En el salón</button></div>
          <div class="btn-group d-print-none"><button class="btn btn-sm" data-act="todos" data-k="Cargador" data-v="Sí">Con cargador</button><button class="btn btn-sm" data-act="todos" data-k="Cargador" data-v="No">Sin cargador</button></div>`;
  const saveBar = () => { const n = Object.keys(pend()).length; return n ? `<div class="it-save d-print-none"><span><b>${n}</b> ${n === 1 ? 'equipo con cambios' : 'equipos con cambios'} sin guardar</span><button class="btn" data-act="descartar">Descartar</button><button class="btn btn-primary" data-act="guardar-salon"><i class="ti ti-device-floppy me-1"></i>Guardar</button></div>` : ''; };
  /** Lista completa de equipos, ordenada por salón: se tilda en la misma fila y se puede marcar de a muchas. */
  function vLista() {
    const q = D.norm(S.q), f = S.f.Equipos || {}, F = D.TABLES.Equipos.filters, all = S.data.Equipos.map(now);
    const rows = all.filter((o) => (!q || D.norm(Object.keys(o).filter((k) => k !== '_n' && k !== 'Grupo').map((k) => o[k]).join(' ')).includes(q)) && F.every((k) => !f[k] || o[k] === f[k]))
      .sort((a, b) => (!a['Salón']) - (!b['Salón']) || String(a['Salón']).localeCompare(String(b['Salón']), 'es', { numeric: true }) || a.Nombre.localeCompare(b.Nombre, 'es', { numeric: true }));
    const values = (k) => [...new Set(S.data.Equipos.map((o) => o[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    S.sel = new Set([...(S.sel || [])].filter((id) => rows.some((o) => o.ID === id))); const picked = S.sel.size;
    S.scope = (picked ? rows.filter((o) => S.sel.has(o.ID)) : rows).map((o) => o.ID); S.shown = rows.map((o) => o.ID);
    shell(`${modos()}<p class="text-secondary">Todas las computadoras y dispositivos, ordenados por salón. Tildá en la misma fila; para cambiar varias, marcá sus casilleros y usá «Marcar».</p>
      <div class="d-flex flex-wrap gap-2 mb-3 d-print-none"><input class="form-control it-search" type="search" id="q" placeholder="Buscar…" value="${e(S.q)}" aria-label="Buscar">
        ${F.map((k) => `<select class="form-select w-auto" data-filter="${e(k)}" aria-label="${e(k)}"><option value="">${e(k)}: todos</option>${values(k).map((v) => `<option ${f[k] === v ? 'selected' : ''}>${e(v)}</option>`).join('')}</select>`).join('')}
        <button class="btn btn-primary ms-auto" data-act="nuevo"><i class="ti ti-plus me-1"></i>Agregar equipo</button></div>
      <div class="card"><div class="card-header flex-wrap gap-2"><span class="me-auto">${picked ? `<b>${picked}</b> ${picked === 1 ? 'seleccionada' : 'seleccionadas'}` : `<span class="text-secondary">Ninguna seleccionada: «Marcar» cambia las ${rows.length} de la lista</span>`}</span><span class="text-secondary small d-print-none">Marcar:</span>${massBtns()}</div>
        <div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th class="w-1"><input class="form-check-input" type="checkbox" data-pick="*" ${rows.length && picked === rows.length ? 'checked' : ''} aria-label="Seleccionar todas"></th><th>Salón</th><th>Equipo</th><th>¿Dónde está?</th><th>Cargador</th></tr></thead><tbody>
        ${rows.map((x) => `<tr class="${pend()[x.ID] ? 'it-pend' : ''}"><td><input class="form-check-input" type="checkbox" data-pick="${e(x.ID)}" ${S.sel.has(x.ID) ? 'checked' : ''} aria-label="Seleccionar ${e(x.Nombre)}"></td><td class="fw-medium text-nowrap">${e(x['Salón'] || '—')}</td>${ticks(x, false)}</tr>`).join('') || `<tr><td colspan="5" class="text-secondary text-center py-4">${S.data.Equipos.length ? 'Nada coincide con la búsqueda.' : 'Todavía no hay nada cargado.'}</td></tr>`}</tbody></table></div>
        <div class="card-footer text-secondary small">${rows.length} de ${S.data.Equipos.length}. «Marcar» no cambia dónde están las entregadas, en reparación o de baja.</div></div>${saveBar()}`);
  }
  function vSalon() {
    const rooms = D.rooms(S.data.Equipos.map(now)), names = rooms.map((r) => r.room);
    if (S.salon != null && !names.includes(S.salon)) S.salon = null;
    const R = S.salon == null ? null : rooms.find((r) => r.room === S.salon), label = (r) => (r.room ? 'Salón ' + r.room : 'Sin salón');
    const sum = (r) => [r.stored ? r.stored + (r.stored === 1 ? ' guardada' : ' guardadas') : '', r.inRoom ? r.inRoom + ' en el salón' : '', r.other ? r.other + ' en otro estado' : ''].filter(Boolean).join(' · ');
    S.scope = R ? R.items.map((x) => x.ID) : [];
    const row = (x) => `<tr class="${pend()[x.ID] ? 'it-pend' : ''}">${ticks(x, true)}</tr>`;
    shell(`${modos()}<p class="text-secondary">Elegí un salón y tildá cómo está cada computadora. Los cambios se guardan todos juntos con «Guardar».</p>
      <div class="it-rooms mb-3 d-print-none">${rooms.map((r) => `<button type="button" class="it-room ${R === r ? 'on' : ''}" data-act="salon" data-id="${e(r.room)}"><b>${e(label(r))}</b><span>${r.total} ${r.total === 1 ? 'equipo' : 'equipos'}</span><span class="small">${e(sum(r))}</span>${r.noCharger ? `<span class="badge bg-red-lt">${r.noCharger} sin cargador</span>` : ''}${r.unknown ? `<span class="badge bg-secondary-lt">${r.unknown} sin anotar</span>` : ''}</button>`).join('') || '<div class="text-secondary">Todavía no hay equipos. Agregalos desde «Lista completa».</div>'}</div>
      ${R ? `<div class="card"><div class="card-header flex-wrap gap-2"><h3 class="card-title me-auto">${e(label(R))} <span class="text-secondary fw-normal">· ${R.total} ${R.total === 1 ? 'equipo' : 'equipos'}</span></h3>
          <span class="text-secondary small d-print-none">Marcar todas:</span>${massBtns()}</div>
        <div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Equipo</th><th>¿Dónde está?</th><th>Cargador</th></tr></thead><tbody>${R.items.map(row).join('')}</tbody></table></div>
        <div class="card-footer text-secondary small">${e(sum(R))}${R.noCharger ? ' · ' + R.noCharger + ' sin cargador' : ''}${R.unknown ? ' · ' + R.unknown + ' con el cargador sin anotar' : ''}. «Marcar todas» no toca las entregadas ni las que están en reparación.</div></div>` : rooms.length ? '<div class="text-secondary">Tocá un salón para ver sus computadoras.</div>' : ''}
      ${saveBar()}`);
  }
  async function porSalon() {
    const list = D.renameByRoom(S.data.Equipos).map((x) => { const o = Object.assign({}, x); delete o._n; return o; }); if (!list.length) return;
    try { await updateMany('Equipos', list); await load(); setTimeout(() => toast(`${list.length} ${list.length === 1 ? 'equipo pasó' : 'equipos pasaron'} a llamarse por su salón.`), 300); } catch { /* queda para la próxima vez que se entre */ }
  }
  async function guardarSalon() {
    const list = S.data.Equipos.filter((x) => pend()[x.ID]).map((x) => { const o = Object.assign({}, x, pend()[x.ID], { Actualizado: D.stamp() }); delete o._n; return o; });
    await updateMany('Equipos', list); S.pend = {}; await load(); render(); toast(list.length === 1 ? 'Guardado: 1 equipo.' : `Guardado: ${list.length} equipos.`);
  }

  const quick = (k) => /estado/i.test(k);
  const quickSel = (t, o, k) => { const c = D.TABLES[t].cols.find((x) => x.k === k), opts = !c || !c.opt ? null : c.opt.includes(o[k]) || !o[k] ? c.opt : [o[k], ...c.opt];
    return opts ? `<select class="form-select form-select-sm w-auto it-quick" data-quick="${e(k)}" data-id="${e(o.ID)}" aria-label="${e(k)}"><option value="">—</option>${opts.map((v) => `<option ${v === o[k] ? 'selected' : ''}>${e(v)}</option>`).join('')}</select>` : badge(o[k]); };
  function vTabla(t) {
    const T = D.TABLES[t], q = D.norm(S.q), f = S.f[t] || {};
    const rows = S.data[t].filter((o) => (!q || D.norm(Object.values(o).join(' ')).includes(q)) && T.filters.every((k) => !f[k] || o[k] === f[k]));
    const values = (k) => [...new Set(S.data[t].map((o) => o[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    shell(`<p class="text-secondary">${e(T.intro)}${T.list.some(quick) ? ' El estado se cambia desde la misma lista.' : ''}</p>
      <div class="d-flex flex-wrap gap-2 mb-3 d-print-none"><input class="form-control it-search" type="search" id="q" placeholder="Buscar…" value="${e(S.q)}" aria-label="Buscar">
        ${T.filters.map((k) => `<select class="form-select w-auto" data-filter="${e(k)}" aria-label="${e(k)}"><option value="">${e(k)}: todos</option>${values(k).map((v) => `<option ${f[k] === v ? 'selected' : ''}>${e(v)}</option>`).join('')}</select>`).join('')}
        <button class="btn btn-primary ms-auto" data-act="nuevo"><i class="ti ti-plus me-1"></i>Agregar ${e(T.one)}</button></div>
      <div class="card"><div class="table-responsive"><table class="table table-vcenter card-table table-hover"><thead><tr>${T.list.map((k) => `<th>${e(k)}</th>`).join('')}</tr></thead><tbody>
        ${rows.map((o) => `<tr class="it-row" data-id="${e(o.ID)}" tabindex="0">${T.list.map((k, i) => `<td class="${i ? '' : 'fw-medium'}">${quick(k) ? quickSel(t, o, k) : k === 'Fecha' ? e(D.nice(o[k])) : e(o[k].length > 90 ? o[k].slice(0, 90) + '…' : o[k])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${T.list.length}" class="text-secondary text-center py-4">${S.data[t].length ? 'Nada coincide con la búsqueda.' : 'Todavía no hay nada cargado.'}</td></tr>`}</tbody></table></div>
        <div class="card-footer text-secondary small">${rows.length} de ${S.data[t].length}</div></div>`);
  }

  function editar(t, o) {
    const T = D.TABLES[t], isNew = !o; o = o || { Estado: t === 'Equipos' ? 'Guardado' : t === 'Incidencias' ? 'Abierta' : '' };
    const hist = t === 'Equipos' && !isNew ? S.data.Movimientos.filter((m) => m.EquipoID === o.ID).sort((a, b) => b.Fecha.localeCompare(a.Fecha)) : [];
    const ipBtn = !isNew && (t === 'Red' || t === 'Equipos') && D.ipv4(o.IP) ? `<button type="button" class="btn" data-act="ip" data-id="${e(o.ID)}"><i class="ti ti-download me-2"></i>Descargar configuración de IP fija</button>` : '';
    const acts = t === 'Equipos' && !isNew ? `<div class="mb-3 d-flex flex-wrap gap-2">${o.Estado === 'Entregado' ? `<button type="button" class="btn btn-primary" data-act="recibir" data-id="${e(o.ID)}">Recibir devolución</button>` : `<button type="button" class="btn btn-primary" data-act="entregar" data-id="${e(o.ID)}">Entregar a alguien</button>`}${ipBtn}</div>` : ipBtn ? `<div class="mb-3">${ipBtn}</div>` : '';
    modal(isNew ? 'Agregar ' + T.one : o[T.list[0]] || T.title, `${acts}<div class="row">${T.cols.filter((c) => c.k !== 'ID' && !c.auto && !c.hide).map((c) => field(c, o[c.k] || '')).join('')}</div>
      ${hist.length ? `<h4>Historial de entregas</h4><ul class="list-unstyled small mb-0">${hist.map((m) => `<li class="mb-1">${e(D.nice(m.Fecha))} · <b>${e(m.Tipo)}</b> · ${e(m.Persona)}${m.Observaciones ? ' · ' + e(m.Observaciones) : ''}</li>`).join('')}</ul>` : ''}`,
      `${isNew ? '' : '<button type="button" class="btn btn-ghost-danger me-auto" data-act="borrar">Borrar</button>'}<button type="button" class="btn" data-close>Cancelar</button><button class="btn btn-primary" type="submit">Guardar</button>`);
    $('#mform').onsubmit = (ev) => { ev.preventDefault(); run(async () => {
      const d = Object.assign({}, o, formData()); delete d._n;
      if (t === 'Equipos') d.Actualizado = D.stamp();
      if (t === 'Incidencias') { if (isNew) d.Fecha = D.stamp(); d.Cerrada = d.Estado === 'Resuelta' ? o.Cerrada || D.stamp() : ''; if (isNew && !d['Reportó']) d['Reportó'] = S.me; }
      if (isNew) { d.ID = D.uid(t[0].toLowerCase()); await append(t, [d]); } else await update(t, d);
      await load(); closeModal(); render(); toast('Guardado.');
    }, $('#mform [type=submit]')); };
    const del = $('#mform [data-act=borrar]'); if (del) del.onclick = () => { if (confirm('¿Borrar este registro? No se puede deshacer.')) run(async () => { await remove(t, o.ID); await load(); closeModal(); render(); toast('Borrado.'); }, del); };
  }

  function vEntregas() {
    const out = S.data.Equipos.filter((x) => x.Estado === 'Entregado'), last = (id) => S.data.Movimientos.filter((m) => m.EquipoID === id && m.Tipo === 'Entrega').sort((a, b) => b.Fecha.localeCompare(a.Fecha))[0];
    const now = String(new Date().getFullYear()), years = [...new Set([now, ...S.data.Movimientos.map(D.yearOf)])].filter(Boolean).sort().reverse(), year = years.includes(S.year) ? S.year : now, rows = D.yearRows(S.data.Movimientos, year);
    const who = (m) => (m ? `${e(D.nice(m.Fecha))}<div class="text-secondary small">${e(m['Registró'])}</div>` : '');
    shell(`<div class="card mb-3 border-primary d-print-none"><div class="card-body"><h3 class="card-title mb-1"><i class="ti ti-bolt me-1"></i>Entrega o devolución rápida</h3>
        <input class="form-control form-control-lg" id="fast" autocomplete="off" placeholder="Escribí el nombre, la serie o la etiqueta del equipo" aria-label="Buscar el equipo">
        <datalist id="fast-people">${[...people().keys()].sort((a, b) => a.localeCompare(b, 'es')).map((n) => `<option value="${e(n)}">`).join('')}</datalist><div id="fast-out" class="mt-2"></div>
        <div class="mt-3 pt-2 border-top d-flex flex-wrap align-items-center gap-2"><span class="text-secondary small me-auto">¿Querés mandar el comprobante por correo o anotar accesorios, estado y observaciones?</span><button class="btn btn-sm" data-act="entregar">Entrega con detalle</button><button class="btn btn-sm" data-act="recibir">Devolución con detalle</button></div></div></div>
      <div class="card mb-3"><div class="card-header"><h3 class="card-title">Equipos entregados ahora (${out.length})</h3></div><div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Equipo</th><th>Lo tiene</th><th>Desde</th><th></th></tr></thead><tbody>
        ${out.map((x) => { const m = last(x.ID); return `<tr><td class="fw-medium">${e(x.Nombre)}</td><td>${e(x.Responsable)}<div class="text-secondary small">${e(x.Correo)}</div></td><td>${e(m ? D.nice(m.Fecha) : '')}</td><td class="text-end"><button class="btn btn-sm" data-act="recibir" data-id="${e(x.ID)}">Recibir</button></td></tr>`; }).join('') || '<tr><td colspan="4" class="text-secondary text-center py-4">No hay equipos entregados: está todo devuelto.</td></tr>'}</tbody></table></div></div>
      <div class="card"><div class="card-header"><h3 class="card-title me-auto">Registro del año</h3><select class="form-select w-auto d-print-none" id="year" aria-label="Año">${years.map((y) => `<option ${y === year ? 'selected' : ''}>${e(y)}</option>`).join('')}</select><button class="btn ms-2 d-print-none" data-act="imprimir"><i class="ti ti-printer me-1"></i>Imprimir</button></div>
        <div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Equipo</th><th>Persona</th><th>Entrega · quién entregó</th><th>Devolución · quién recibió</th><th class="d-print-none"></th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td class="fw-medium">${e(r.equipo)}</td><td>${e(r.persona)}</td><td>${r.entrega ? who(r.entrega) : '<span class="text-secondary">Sin registro</span>'}</td><td>${r.devolucion ? who(r.devolucion) : '<span class="badge bg-orange-lt">Sin devolver</span>'}</td>
          <td class="text-end d-print-none">${[r.entrega, r.devolucion].filter(Boolean).map((m) => `<button class="btn btn-sm btn-ghost-secondary" data-act="acta" data-id="${e(m.ID)}" title="Imprimir ${m.Tipo === 'Entrega' ? 'el acta de entrega' : 'la constancia de devolución'}"><i class="ti ti-printer"></i><span class="visually-hidden">Imprimir ${e(m.Tipo)}</span></button>`).join('')}</td></tr>`).join('') || `<tr><td colspan="5" class="text-secondary text-center py-4">No hay entregas ni devoluciones anotadas en ${e(year)}.</td></tr>`}</tbody></table></div>
        <div class="card-footer text-secondary small">${rows.length} en ${e(year)} · ${rows.filter((r) => !r.devolucion).length} sin devolver</div></div>`);
    fastShow();
  }

  /** Script de IP fija para una computadora: muestra qué va a poner, deja ajustar la red y lo descarga. */
  function ipFija(id) {
    const dev = S.data[S.tab].find((o) => o.ID === id); if (!dev) return;
    run(async () => {
      await loadNet(); const n = D.network(S.net, dev.IP), dup = [...S.data.Red, ...S.data.Equipos].filter((o) => o.ID !== dev.ID && D.ipv4(o.IP) === D.ipv4(dev.IP)).map((o) => o.Nombre);
      const inp = (k, label, hint) => `<div class="col-md-6 mb-3"><label class="form-label" for="n-${k}">${label}</label><input class="form-control" id="n-${k}" name="${k}" value="${e(n[k])}" maxlength="15" inputmode="decimal">${hint ? `<div class="form-hint">${hint}</div>` : ''}</div>`;
      modal('IP fija para ' + dev.Nombre, `<p>Vas a descargar un archivo que deja esta computadora con la IP <b>${e(D.ipv4(dev.IP))}</b>${D.mac(dev.MAC) ? '' : ' (no tiene MAC anotada: el archivo va a usar la placa de red que esté conectada)'}.</p>
        ${dup.length ? `<div class="alert alert-warning" role="alert">Esa misma IP también está anotada en: ${e(dup.join(', '))}. Dos equipos no pueden usar la misma.</div>` : ''}
        <h4>Datos de la red</h4><div class="row">${inp('puerta', 'Puerta de enlace', 'La dirección del router.')}${inp('prefijo', 'Prefijo', '24 equivale a la máscara 255.255.255.0.')}${inp('dns1', 'DNS principal')}${inp('dns2', 'DNS secundario')}</div>
        <p class="form-hint">Se guardan para la próxima vez; son los mismos para todas las computadoras.</p>
        <h4>Cómo se usa</h4><ol class="mb-0"><li>Pasá el archivo a esa computadora (pendrive o Drive).</li><li>Doble clic. Windows pide permiso de administrador: aceptá.</li><li>Te muestra lo que va a cambiar; escribí <b>S</b> y Enter.</li><li>Al terminar prueba la conexión. Si no hay, te ofrece volver a como estaba.</li></ol>`,
        `<button type="button" class="btn me-auto" data-act="ip-auto">Descargar «volver a automática»</button><button type="button" class="btn" data-close>Cancelar</button><button class="btn btn-primary" type="submit"><i class="ti ti-download me-2"></i>Descargar</button>`);
      $('#mform').onsubmit = (ev) => { ev.preventDefault(); run(async () => {
        const d = formData(); for (const k of ['puerta', 'dns1']) if (!D.ipv4(d[k])) throw fail('Revisá «' + (k === 'puerta' ? 'Puerta de enlace' : 'DNS principal') + '»: tiene que ser una dirección como 192.168.1.1.', 'form');
        if (d.dns2 && !D.ipv4(d.dns2)) throw fail('Revisá el DNS secundario, o dejalo vacío.', 'form');
        const net = D.network(d, dev.IP), same = ['prefijo', 'puerta', 'dns1', 'dns2'].every((k) => (S.net[k] || '') === net[k]); if (!same) await saveNet(net);
        const sc = D.ipScript(dev, net); G.download(sc.name, sc.text, 'application/x-bat'); closeModal(); toast('Descargado: ' + sc.name);
      }, $('#mform [type=submit]')); };
    });
  }

  /** Entrega o devolución, en un solo formulario guiado. */
  /** Anota una entrega o una devolución: el movimiento, el correo y el estado del equipo. */
  async function registrar(tipo, eq, d) {
      const back = tipo === 'Devolución', year = String(new Date().getFullYear());
      const m = { ID: D.uid('m'), Fecha: D.stamp(), Tipo: tipo, EquipoID: eq.ID, Equipo: eq.Nombre, Persona: d.Persona, Correo: d.Correo, Documento: d.Documento || '', Accesorios: d.Accesorios, 'Estado del equipo': d['Estado del equipo'], Observaciones: d.Observaciones, 'Registró': S.me, Aviso: '', 'Año': /^\d{4}$/.test(d['Año']) ? d['Año'] : year };
      const want = d.mail === 'on' && d.Correo, r = D.receipt(m, S.name);
      // El permiso de Gmail se pide primero, mientras el clic todavía vale para abrir la ventana de Google.
      let can = false; if (want) { try { await token(MAILSCOPE); can = true; } catch { can = false; } }
      if (can) { try { await sendMail(d.Correo, r.subject, r.text); m.Aviso = 'Enviado'; } catch { m.Aviso = 'No se pudo enviar'; } } else m.Aviso = want ? 'No se pudo enviar' : 'Sin correo';
      await append('Movimientos', [m]);
      const next = Object.assign({}, eq, back ? { Estado: d.destino, Responsable: '', Correo: '' } : { Estado: 'Entregado', Responsable: d.Persona, Correo: d.Correo }, { Actualizado: m.Fecha }); delete next._n;
      if (d.Observaciones) next.Historial = [eq.Historial, `${D.nice(m.Fecha)} · ${tipo} (${d.Persona}): ${d.Observaciones}`].filter(Boolean).join('\n');
      await update('Equipos', next); await load(); render();
      return { m, want, r };
  }
  // ───── modo rápido: buscar el equipo y resolver con un clic
  const people = () => { const m = new Map(); for (const x of [...S.data.Movimientos, ...S.data.Equipos.map((q) => ({ Persona: q.Responsable, Correo: q.Correo }))]) if (x.Persona && (!m.has(x.Persona) || x.Correo)) m.set(x.Persona, x.Correo || m.get(x.Persona) || ''); return m; };
  const fastFind = (q) => { const n = D.norm(q); if (n.length < 2) return []; return S.data.Equipos.filter((x) => x.Estado !== 'De baja' && D.norm(Object.keys(x).filter((k) => k !== 'Historial' && k !== '_n').map((k) => x[k]).join(' ')).includes(n)).sort((a, b) => a.Nombre.localeCompare(b.Nombre, 'es', { numeric: true })); };
  function fastShow() {
    const box = $('#fast-out'), q = $('#fast'); if (!box || !q) return; const all = fastFind(q.value), list = all.slice(0, 6);
    box.innerHTML = D.norm(q.value).length < 2 ? '<div class="text-secondary small">Escribí al menos dos letras o números. Si el equipo está entregado te ofrece <b>recibirlo</b>; si no, <b>entregarlo</b>.</div>'
      : !list.length ? '<div class="text-secondary">No hay ningún equipo con eso. Revisá cómo está escrito o agregalo en «Equipos».</div>'
      : list.map((x) => (x.Estado === 'Entregado'
        ? `<div class="it-fast"><div class="me-auto"><b>${e(x.Nombre)}</b><div class="text-secondary small">Lo tiene ${e(x.Responsable || 'alguien')}</div></div><button class="btn btn-primary" data-act="fast-in" data-id="${e(x.ID)}"><i class="ti ti-arrow-down-left me-1"></i>Recibir</button></div>`
        : `<form class="it-fast" data-fast="${e(x.ID)}"><div class="me-auto"><b>${e(x.Nombre)}</b><div class="text-secondary small">${e(x.Estado || 'Disponible')}${x['Salón'] ? ' · salón ' + e(x['Salón']) : ''}</div></div>
          <input class="form-control" name="per" list="fast-people" required maxlength="120" placeholder="¿A quién?" aria-label="A quién se entrega ${e(x.Nombre)}">
          <button class="btn btn-primary"><i class="ti ti-arrow-up-right me-1"></i>Entregar</button></form>`)).join('') + (all.length > list.length ? `<div class="text-secondary small mt-1">Hay ${all.length - list.length} más: escribí algo más para afinar.</div>` : '');
  }
  function fast(tipo, id, per, btn) {
    const eq = S.data.Equipos.find((x) => x.ID === id); if (!eq) return;
    return run(async () => {
      // En el modo rápido no se pide ni se manda correo: el comprobante se imprime desde el registro si hace falta.
      const { m } = await registrar(tipo, eq, { Persona: per, Correo: '', Documento: '', Accesorios: '', 'Estado del equipo': '', Observaciones: '', 'Año': '', mail: '', destino: 'Guardado' });
      toast(`${tipo === 'Entrega' ? 'Entregado' : 'Recibido'}: ${eq.Nombre}${tipo === 'Entrega' ? ' → ' + per : ''}. Comprobante ${D.receiptNo(m)}.`);
      const q = $('#fast'); if (q) q.focus();
    }, btn);
  }

  function movimiento(tipo, id) {
    const back = tipo === 'Devolución', list = S.data.Equipos.filter((x) => x.Estado !== 'De baja' && (back || x.Estado !== 'Entregado')).sort((a, b) => a.Nombre.localeCompare(b.Nombre, 'es', { numeric: true }));
    if (!list.length) return toast(back ? 'Todavía no hay equipos cargados. Agregalos en «Equipos».' : 'No hay equipos disponibles para entregar. Agregalos en «Equipos».', true);
    const pick = list.find((x) => x.ID === id) || null, year = String(new Date().getFullYear());
    modal(back ? 'Recibir una devolución' : 'Entregar un equipo', `
      <div class="mb-3"><label class="form-label required" for="m-eq">1. ¿Qué equipo?</label><select class="form-select" id="m-eq" name="eq" required><option value="">Elegí…</option>${list.map((x) => `<option value="${e(x.ID)}" ${pick && pick.ID === x.ID ? 'selected' : ''}>${e(x.Nombre)}${x['Salón'] ? ' · salón ' + e(x['Salón']) : ''}${back && x.Estado === 'Entregado' ? ' · lo tiene ' + e(x.Responsable) : ''}</option>`).join('')}</select>${back ? '<div class="form-hint">Podés recibir cualquier equipo, aunque su entrega no esté anotada acá.</div>' : ''}</div>
      <div class="row"><div class="col-md-6 mb-3"><label class="form-label required" for="m-per">2. ¿${back ? 'Quién lo devuelve' : 'A quién se lo das'}?</label><input class="form-control" id="m-per" name="Persona" required maxlength="120" value="${e(pick && back ? pick.Responsable : '')}" placeholder="Nombre y apellido"></div>
        <div class="col-md-6 mb-3"><label class="form-label" for="m-mail">Su correo</label><input class="form-control" type="email" id="m-mail" name="Correo" maxlength="200" value="${e(pick && back ? pick.Correo : '')}" placeholder="para mandarle el comprobante"></div></div>
      <div class="row"><div class="col-md-6 mb-3"><label class="form-label required" for="m-year">Año lectivo</label><input class="form-control" type="number" id="m-year" name="Año" min="2000" max="2100" required value="${year}"><div class="form-hint">El registro se guarda por año.</div></div>${back ? '' : '<div class="col-md-6 mb-3"><label class="form-label" for="m-doc">Cédula (opcional)</label><input class="form-control" id="m-doc" name="Documento" maxlength="20"></div>'}</div>
      <div class="row"><div class="col-md-6 mb-3"><label class="form-label" for="m-acc">3. ¿${back ? 'Qué accesorios vuelven' : 'Con qué accesorios'}?</label><input class="form-control" id="m-acc" name="Accesorios" maxlength="200" value="Cargador"></div>
        <div class="col-md-6 mb-3"><label class="form-label" for="m-est">¿En qué estado ${back ? 'vuelve' : 'está'}?</label><select class="form-select" id="m-est" name="Estado del equipo"><option>Bueno</option><option>Con detalles</option><option>Dañado</option></select></div></div>
      <div class="mb-3"><label class="form-label" for="m-obs">Observaciones</label><textarea class="form-control" id="m-obs" name="Observaciones" rows="2" maxlength="1000" placeholder="${back ? 'Por ejemplo: falta el cargador, tecla floja…' : 'Por ejemplo: para usar en el salón 12 hasta fin de año.'}"></textarea></div>
      ${back ? `<div class="mb-3"><label class="form-label" for="m-dest">4. ¿Dónde queda ahora?</label><select class="form-select" id="m-dest" name="destino"><option>Guardado</option><option>En el salón</option><option>En reparación</option></select></div>` : ''}
      <label class="form-check"><input class="form-check-input" type="checkbox" name="mail" checked><span class="form-check-label">Mandarle el comprobante por correo</span></label>
      <div class="form-hint">Sale desde tu cuenta de Gmail. La primera vez Google te pide permiso para enviar correos.</div>`,
      `<button type="button" class="btn" data-close>Cancelar</button><button class="btn btn-primary" type="submit">${back ? 'Registrar la devolución' : 'Registrar la entrega'}</button>`);
    const sel = $('#m-eq'); if (back) sel.onchange = () => { const x = list.find((y) => y.ID === sel.value); if (x) { $('#m-per').value = x.Responsable; $('#m-mail').value = x.Correo; } };
    $('#mform').onsubmit = (ev) => { ev.preventDefault(); run(async () => {
      const d = formData(), eq = list.find((x) => x.ID === d.eq); if (!eq) throw fail('Elegí el equipo.', 'form');
      if (d.Correo && !D.MAIL.test(d.Correo)) throw fail('Revisá el correo: no parece una dirección válida.', 'form');
      const { m, want, r } = await registrar(tipo, eq, d);
      const href = 'mailto:' + encodeURIComponent(d.Correo).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(r.subject) + '&body=' + encodeURIComponent(r.text);
      modal(back ? 'Devolución registrada' : 'Entrega registrada', `<div class="text-center py-2"><i class="ti ti-circle-check it-ok"></i><p class="h3 mt-2">${e(eq.Nombre)}</p><p>Comprobante <b>${e(D.receiptNo(m))}</b></p>
        ${m.Aviso === 'Enviado' ? `<p class="text-success">El comprobante se envió a ${e(d.Correo)}.</p>` : want ? `<p class="text-danger">No pudimos enviar el correo desde tu cuenta.</p><a class="btn" href="${e(href)}">Abrir el correo para enviarlo a mano</a>` : '<p class="text-secondary">No se envió correo.</p>'}</div>`,
        `<button type="button" class="btn" data-act="acta" data-id="${e(m.ID)}"><i class="ti ti-printer me-2"></i>Imprimir el acta</button><button type="button" class="btn btn-primary" data-close>Listo</button>`);
    }, $('#mform [type=submit]')); };
  }

  function acta(id) {
    const m = S.data.Movimientos.find((x) => x.ID === id); if (!m) return; const back = m.Tipo === 'Devolución';
    const el = $('#acta') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'acta', className: 'd-none d-print-block' }));
    el.innerHTML = `<div class="it-acta"><h1>${back ? 'Constancia de devolución' : 'Acta de entrega'} de equipo</h1><p class="text-secondary">${e(S.name)} · Comprobante ${e(D.receiptNo(m))} · Año lectivo ${e(D.yearOf(m))}</p>
      <p>Montevideo, ${e(D.nice(m.Fecha))}.</p><p>${back ? `Se deja constancia de que <b>${e(m.Persona)}</b> devolvió el siguiente equipo:` : `Se deja constancia de la entrega del siguiente equipo a <b>${e(m.Persona)}</b>${m.Documento ? ', cédula de identidad ' + e(m.Documento) : ''}:`}</p>
      <table class="table"><tr><th>Equipo</th><td>${e(m.Equipo)}</td></tr><tr><th>Accesorios</th><td>${e(m.Accesorios)}</td></tr><tr><th>Estado</th><td>${e(m['Estado del equipo'])}</td></tr>${m.Observaciones ? `<tr><th>Observaciones</th><td>${e(m.Observaciones)}</td></tr>` : ''}</table>
      ${back ? '<p>Con esta devolución el equipo deja de estar a cargo de quien lo devuelve.</p>' : `<ul>${D.TERMS.map((t) => `<li>${e(t)}</li>`).join('')}</ul>`}
      <div class="it-firmas"><div>Firma de quien ${back ? 'devuelve' : 'recibe'}<br><br><br>Aclaración:</div><div>Firma por la institución<br><br><br>${e(m['Registró'])}</div></div></div>`;
    document.body.classList.add('it-printing'); window.print(); setTimeout(() => document.body.classList.remove('it-printing'), 500);
  }

  async function importar(btn) {
    if (!confirm('Se van a copiar los datos de las planillas viejas a la base nueva. Las planillas viejas no se modifican. ¿Seguimos?')) return;
    await run(async () => {
      const src = {}, miss = [];
      for (const k of Object.keys(D.SOURCES)) { const id = S.cfg.origen[k]; if (!id) continue; try { src[k] = await batchGet(id, D.SOURCES[k]); } catch (err) { if (err.code === 'popup' || err.code === 'google') throw err; miss.push(k); } }
      await load(); const rows = D.importAll(src), done = [];
      for (const t of Object.keys(rows)) if (!S.data[t].length && rows[t].length) { await append(t, rows[t]); done.push(`${rows[t].length} en ${D.TABLES[t].title}`); }
      await load(); render(); toast(done.length ? 'Listo: ' + done.join(', ') + '.' + (miss.length ? ' No pudimos leer: ' + miss.join(', ') + '.' : '') : 'No había nada nuevo para traer.', !done.length);
    }, btn);
  }

  // ───── eventos
  document.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-close]') || ev.target.classList.contains('gst-modal')) return closeModal();
    const a = ev.target.closest('[data-act]');
    if (a) { const act = a.dataset.act, id = a.dataset.id;
      if (act === 'salir') { for (const k of Object.keys(tokens)) { try { google.accounts.oauth2.revoke(tokens[k].value); } catch { /* da igual */ } delete tokens[k]; } S.me = ''; return entrada(); }
      if (act === 'fast-in') { const x = S.data.Equipos.find((q) => q.ID === id); return x && fast('Devolución', id, x.Responsable || 'Sin anotar', a); }
      if (act === 'modo') { S.modo = id; return render(); } if (act === 'salon') { S.salon = S.salon === id ? null : id; return render(); }
      if (act === 'abrir') return editar('Equipos', S.data.Equipos.find((o) => o.ID === id));
      if (act === 'tick') { const x = S.data.Equipos.find((o) => o.ID === id); if (x) stage(x, { [a.dataset.k]: a.dataset.v }); const y = window.scrollY; render(); return window.scrollTo(0, y); }
      if (act === 'todos') { const k = a.dataset.k, v = a.dataset.v, ids = new Set(S.scope || []); for (const x of S.data.Equipos) { const c = now(x); if (!ids.has(x.ID)) continue; if (k === 'Estado' && !['Guardado', 'En el salón'].includes(c.Estado)) continue; stage(x, { [k]: v }); } const y = window.scrollY; render(); return window.scrollTo(0, y); }
      if (act === 'descartar') { S.pend = {}; return render(); } if (act === 'guardar-salon') return run(guardarSalon, a);
      if (act === 'entregar') return movimiento('Entrega', id); if (act === 'recibir') return movimiento('Devolución', id);
      if (act === 'ip') return ipFija(id); if (act === 'ip-auto') { const sc = D.dhcpScript(); return G.download(sc.name, sc.text, 'application/x-bat'); } if (act === 'acta') return acta(id); if (act === 'imprimir') return window.print(); if (act === 'importar') return importar(a);
      if (act === 'nuevo') return editar(S.tab); if (act === 'nueva-incidencia') { location.hash = '#/Incidencias'; S.tab = 'Incidencias'; render(); return editar('Incidencias'); }
      if (act === 'ir-equipos') { location.hash = '#/Equipos'; return; }
      if (act === 'entrar') return run(entrar, a);
      return; }
    if (ev.target.closest('select, input, button, a')) return;
    const row = ev.target.closest('.it-row'); if (row) editar(S.tab, S.data[S.tab].find((o) => o.ID === row.dataset.id));
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeModal(); if (ev.key === 'Enter' && ev.target.classList && ev.target.classList.contains('it-row')) ev.target.click();
    if (ev.key === 'Enter' && ev.target.id === 'fast') { const one = document.querySelectorAll('#fast-out .it-fast'); if (one.length === 1) { const i = one[0].querySelector('input[name=per]'); if (i) i.focus(); else one[0].querySelector('button').click(); } } });
  document.addEventListener('submit', (ev) => { const f = ev.target.closest('form[data-fast]'); if (!f) return; ev.preventDefault(); fast('Entrega', f.dataset.fast, f.elements.per.value.trim(), f.querySelector('button')); });
  document.addEventListener('input', (ev) => { if (ev.target.id === 'fast') return fastShow(); if (ev.target.id !== 'q') return; S.q = ev.target.value; render(); const q = $('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); });
  document.addEventListener('change', (ev) => { if (ev.target.id === 'year') { S.year = ev.target.value; return render(); }
    const pick = ev.target.dataset && ev.target.dataset.pick;
    if (pick) { S.sel = S.sel || new Set(); if (pick === '*') S.sel = new Set(ev.target.checked ? S.shown || [] : []); else if (ev.target.checked) S.sel.add(pick); else S.sel.delete(pick); const y = window.scrollY; render(); return window.scrollTo(0, y); }
    const qk = ev.target.dataset && ev.target.dataset.quick;
    if (qk) { const t = S.tab, o = S.data[t].find((x) => x.ID === ev.target.dataset.id), val = ev.target.value; if (!o) return; ev.target.disabled = true;
      return run(async () => { const d = Object.assign({}, o, { [qk]: val }); delete d._n; if (t === 'Incidencias') d.Cerrada = d.Estado === 'Resuelta' ? o.Cerrada || D.stamp() : '';
        await update(t, d); await load(); const y = window.scrollY; render(); window.scrollTo(0, y); toast('Guardado.'); }).then(() => { if (ev.target.isConnected) { ev.target.disabled = false; ev.target.value = o[qk] || ''; } }); } const k = ev.target.dataset && ev.target.dataset.filter; if (!k) return; (S.f[S.tab] = S.f[S.tab] || {})[k] = ev.target.value; render(); });
  window.addEventListener('hashchange', () => { if (!S.me) return; S.tab = decodeURIComponent(location.hash.replace(/^#\/?/, '')) || 'inicio'; S.q = ''; closeModal(); render(); });

  // ───── entrada
  function entrada(msg) {
    view.innerHTML = `<div class="container-tight py-5"><div class="card card-md"><div class="card-body text-center py-5"><h1 class="mb-1">IT</h1><p class="text-secondary mb-4">${e(S.name)}</p>
      ${msg ? `<div class="alert alert-danger text-start" role="alert">${e(msg)}</div>` : ''}<button class="btn btn-primary btn-lg" data-act="entrar"><i class="ti ti-brand-google me-2"></i>Entrar con Google</button>
      <p class="text-secondary small mt-4 mb-0">Solo para las cuentas habilitadas del equipo de IT. Google te va a pedir permiso para ver y editar tus hojas de cálculo: se usa únicamente para la base de IT.</p></div></div></div>`;
  }
  async function entrar() {
    try {
      const t = await token(SCOPES, 'select_account');
      const u = await (await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + t } })).json();
      const mail = String((u && u.email) || '').toLowerCase(); if (!mail) throw fail('Google no nos dijo con qué cuenta entraste. Probá de nuevo.', 'google');
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mail)))).map((x) => x.toString(16).padStart(2, '0')).join('');
      if (!S.cfg.miembros.includes(hash)) { delete tokens[SCOPES]; throw fail(`La cuenta ${mail} no está habilitada para IT. Si entraste con otra cuenta sin querer, probá de nuevo y elegí la correcta.`, 'member'); }
      S.me = mail; await load(); await porSalon(); S.tab = decodeURIComponent(location.hash.replace(/^#\/?/, '')) || 'inicio'; render();
    } catch (err) { S.me = ''; entrada(err && err.code ? err.message : 'No pudimos entrar. Probá de nuevo.'); }
  }
  (async function start() {
    try {
      const list = await (await fetch('../../instituciones.json', { cache: 'no-store' })).json(), inst = Object.prototype.hasOwnProperty.call(list, slug) ? list[slug] : null, it = inst && inst.it;
      if (!it || !/^[\w-]{20,}$/.test(it.hoja || '') || !Array.isArray(it.miembros)) throw 0;
      S.cfg = { hoja: it.hoja, carpeta: /^[\w-]{10,}$/.test(it.carpeta || '') ? it.carpeta : '', miembros: it.miembros.map(String), origen: it.origen && typeof it.origen === 'object' ? Object.fromEntries(Object.entries(it.origen).filter(([k, v]) => D.SOURCES[k] && /^[\w-]{20,}$/.test(v))) : null };
      S.name = String(it.nombre || inst.nombre || '').slice(0, 80); document.title = 'IT · ' + S.name; entrada();
    } catch { view.innerHTML = G.message('alert-circle', 'secondary', 'No encontramos esa página', 'Revisá la dirección.'); }
  })();
})();
