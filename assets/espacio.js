// Espacio de una institución: sus miembros entran con Google y usan el inventario,
// las solicitudes de práctica y la bitácora según su rol. Los datos pasan por el conector o, si la ficha de la
// institución dice «modo directo», por assets/directo.js (el navegador habla con las hojas de Google, sin conector).
(function () {
  'use strict';
  const G = window.G, e = G.esc, $ = G.$, $$ = G.$$, view = $('#view');
  const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'], HOURS = ['1ra', '2da', '3ra', '4ta', '5ta', '6ta', '7ma', '8va', '9na', '10ma'];
  const BIT_TYPES = ['Práctica preparada', 'Reparación', 'Mantenimiento', 'Orden y limpieza', 'Compra o recepción', 'Otro'];
  const SUGGESTED = ['Vidrio', 'Instrumentos', 'Equipos', 'Reactivos', 'Seguridad', 'Otros'];
  let dep = null, inst = null, S = null, lab = '', sys = '', D = null; // D: respaldo directo (sin conector), si corresponde
  const key = () => 'gst-e:' + inst;
  const prep = () => S.me.role !== 'Docente';
  const has = (m) => !!S.inst.modules[m];
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const fdate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s)); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s || ''); };
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const busy = (btn, on) => { if (btn) { btn.disabled = on; btn.classList.toggle('btn-loading', on); } };
  const loading = () => { view.innerHTML = '<div class="gst-loading"><div class="spinner-border text-secondary" role="status"><span class="visually-hidden">Cargando…</span></div></div>'; };
  const header = (title, actions = '') => `<div class="page-header d-print-none"><div class="container-xl"><div class="row g-2 align-items-center">
    <div class="col"><div class="page-pretitle">${e(S.inst.name)} · ${e(lab)}</div><h2 class="page-title">${title}</h2></div><div class="col-auto ms-auto btn-list">${actions}</div></div></div></div>`;
  let flash = '', flashMail = null; // flashMail: { href: 'mailto:…', label } para avisar por correo desde el programa de la persona
  const page = (head, body) => { const f = flash, a = flashMail && /^mailto:/.test(flashMail.href) ? flashMail : null; flash = ''; flashMail = null;
    return `${head}<div class="page-body"><div class="container-xl">${f ? `<div class="alert alert-success d-flex align-items-center flex-wrap gap-2" role="alert"><div class="me-auto"><i class="ti ti-circle-check me-2"></i>${e(f)}</div>${a ? `<a class="btn btn-primary" id="flash-mail" href="${e(a.href)}"><i class="ti ti-mail me-1"></i>${e(a.label)}</a>` : ''}</div>` : ''}${body}</div></div>`; };
  // En modo directo no hay quién mande correos: se ofrece un botón que abre el programa de correo con el aviso ya escrito.
  const aviso = (r, label) => (r && r.aviso && r.aviso.to > 0 ? { href: r.aviso.href, label } : null);
  const empty = (icon, title, text) => `<div class="card"><div class="card-body text-center py-5"><span class="avatar avatar-xl rounded-circle bg-primary-lt mb-3"><i class="ti ti-${icon} fs-1"></i></span><h3>${e(title)}</h3><p class="text-secondary mb-0">${text}</p></div></div>`;
  const photo = (url, cls = 'thumb') => (/^https:\/\//.test(url || '') ? `<a href="${e(url)}" target="_blank" rel="noopener"><img class="${cls}" src="${e(url)}" alt="Foto" loading="lazy" referrerpolicy="no-referrer"></a>` : (cls === 'thumb' ? '<span class="thumb thumb-empty"><i class="ti ti-photo-off"></i></span>' : ''));

  async function call(op, extra) {
    try { return D ? await D.call(op, lab, extra) : await G.script(dep, { a: 'lab', t: S.t, op, lab, ...extra }); }
    catch (err) { if (err.code === 'auth') { signOut(err.message); err.handled = true; } throw err; }
  }

  // ---------- ventanas ----------
  function modal({ title, body, submit = 'Guardar', danger = false, wide = false, onSubmit, onOpen }) {
    const root = $('#modal-root'), last = document.activeElement;
    root.innerHTML = `<div class="gst-modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${e(title)}"><form class="modal-content">
      <div class="modal-header"><h5 class="modal-title">${e(title)}</h5><button type="button" class="btn-close" data-close aria-label="Cerrar"></button></div>
      <div class="modal-body">${body}<div class="text-danger mt-2" data-error role="alert"></div></div>
      <div class="modal-footer"><button type="button" class="btn btn-link link-secondary me-auto" data-close>Cancelar</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-submit>${e(submit)}</button></div></form></div>`;
    const box = root.firstElementChild, form = $('form', box);
    const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', esc); document.body.style.overflow = ''; if (last && last.focus) last.focus(); };
    const esc = (ev) => { if (ev.key === 'Escape') close(); };
    document.addEventListener('keydown', esc); document.body.style.overflow = 'hidden';
    box.addEventListener('click', (ev) => { if (ev.target.closest('[data-close]')) close(); });
    form.onsubmit = async (ev) => {
      ev.preventDefault(); const btn = $('[data-submit]', form), err = $('[data-error]', form); err.textContent = ''; busy(btn, true);
      try { if ((await onSubmit(form)) !== false) close(); else busy(btn, false); }
      catch (x) { if (x.handled) return close(); busy(btn, false); err.textContent = x.message || 'No se pudo guardar.'; }
    };
    if (onOpen) onOpen(form);
    const first = $('input:not([type=hidden]),select,textarea', form); if (first) first.focus();
  }
  const confirmBox = (title, text, submit, run) => modal({ title, body: `<p class="mb-0">${text}</p>`, submit, danger: true, onSubmit: run });

  // Achica la foto en el navegador: una foto de celular pasa de varios MB a unos 150 KB.
  function compress(file) {
    return new Promise((ok, bad) => {
      if (!file) return ok('');
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, 1100 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => { URL.revokeObjectURL(url); bad(new Error('No pudimos leer esa imagen. Probá con una foto JPG o PNG.')); };
      img.src = url;
    });
  }
  function parseCsv(text) {
    text = String(text).replace(/^﻿/, '');
    const first = text.split(/\r?\n/)[0] || '', sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
  }
  const exportCsv = (name, rows) => G.download(`${name}-${norm(lab).replace(/[^a-z0-9]+/g, '-')}-${today()}.csv`, G.toCsv(rows), 'text/csv;charset=utf-8');

  // ---------- acceso ----------
  function message(icon, tone, title, text) { document.body.classList.add('anon'); view.innerHTML = `<div class="container container-tight py-5">${G.message(icon, tone, title, text)}</div>`; }
  function loadGoogle() {
    if (window.google && google.accounts && google.accounts.id) return Promise.resolve();
    return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => ok(); s.onerror = () => bad(new Error('No pudimos cargar el inicio de sesión de Google.')); document.head.appendChild(s); });
  }
  // Modo directo: un solo botón. Google muestra su ventana, pide los permisos y la persona cae en su sistema.
  function viewLoginDirect(name, note) {
    view.innerHTML = `<div class="container container-tight py-5"><div class="card card-md"><div class="card-body text-center py-5">
      <div class="page-pretitle mb-2">Espacio de trabajo</div><h1 class="h1 mb-3">${e(name)}</h1>
      ${note ? `<div class="alert alert-warning text-start" role="alert">${e(note)}</div>` : ''}
      <button class="btn btn-primary btn-lg w-100" id="d-login" type="button"><i class="ti ti-brand-google me-2"></i>Entrar con Google</button>
      <div id="login-msg" class="text-secondary small mt-2" aria-live="polite"></div>
      <p class="text-secondary small mt-4 mb-0">Google te va a pedir permiso para abrir las hojas de cálculo del laboratorio y para guardar en tu Drive las fotos que subas. No usamos contraseñas propias.</p></div></div></div>`;
    $('#d-login').onclick = async (ev) => {
      busy(ev.currentTarget, true); $('#login-msg').textContent = 'Esperando a Google…';
      try { S = await D.signIn(true); start(); } catch (err) { if (!S && err.code !== 'stale') viewLoginDirect(name, err.message); }
    };
  }
  async function viewLogin(name, note) {
    document.body.classList.add('anon'); $$('.user-box').forEach((b) => { b.innerHTML = ''; });
    document.title = name + ' · Gestionado';
    if (D) return viewLoginDirect(name, note);
    view.innerHTML = `<div class="container container-tight py-5"><div class="card card-md"><div class="card-body text-center py-5">
      <div class="page-pretitle mb-2">Espacio de trabajo</div><h1 class="h1 mb-2">${e(name)}</h1>
      <p class="text-secondary">Entrá con tu cuenta de Google. Solo pasan los correos que la institución habilitó.</p>
      ${note ? `<div class="alert alert-warning text-start" role="alert">${e(note)}</div>` : ''}
      <div id="g-btn" class="d-flex justify-content-center my-3" style="min-height:44px"></div><div id="login-msg" class="text-secondary small" aria-live="polite"></div>
      <p class="text-secondary small mt-4 mb-0">Google solo nos confirma tu correo y tu nombre. No usamos contraseñas propias.</p></div></div></div>`;
    try {
      await loadGoogle();
      google.accounts.id.initialize({ client_id: G.cfg.GOOGLE_CLIENT_ID, callback: async (r) => {
        const msg = $('#login-msg'); if (msg) msg.textContent = 'Comprobando tu cuenta…';
        try { const res = await G.script(dep, { a: 'instLogin', i: inst, credential: r.credential }); S = { t: res.t, me: res.me, inst: res.inst }; sessionStorage.setItem(key(), JSON.stringify(S)); start(); }
        catch (err) { viewLogin(name, err.message); }
      } });
      google.accounts.id.renderButton($('#g-btn'), { theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular', locale: 'es' });
    } catch (err) { $('#login-msg').textContent = err.message; }
  }
  function signOut(note) {
    const name = (S && S.inst.name) || (D && D.name) || 'Institución'; sessionStorage.removeItem(key()); S = null; $('#modal-root').innerHTML = ''; document.body.style.overflow = '';
    if (D) { D.signOut(); return viewLogin(name, note); }
    try { google.accounts.id.disableAutoSelect(); } catch { /* sin Google cargado */ }
    viewLogin(name, note);
  }

  // ---------- armazón ----------
  function sysItems(s) {
    const items = [];
    if (s === 'inv' && has('inventario')) { items.push(['inventario', 'box-seam', 'Inventario']); if (prep()) items.push(['categorias', 'tags', 'Categorías'], ['movimientos', 'arrows-up-down', 'Altas y bajas']); }
    if (s === 'lab' && has('solicitudes')) items.push(['solicitudes', 'clipboard-list', prep() ? 'Solicitudes' : 'Mis solicitudes']);
    if (s === 'lab' && has('bitacora') && prep()) items.push(['bitacora', 'notebook', 'Bitácora']);
    if (D && S.me.role === 'Admin' && items.length) items.push(['usuarios', 'users', 'Usuarios']);
    return items;
  }
  const nav = () => sysItems(sys);
  const systems = () => Object.keys(G.SYSTEMS).filter((s) => sysItems(s).length);
  const sysUrl = (s) => { const u = new URL(location.href); u.hash = ''; if (s) u.searchParams.set('s', s); else u.searchParams.delete('s'); return u.href; };
  function userBox() {
    $$('.user-box').forEach((box) => { box.innerHTML = `<div class="nav-item dropdown"><a href="#" class="nav-link d-flex lh-1 p-0" data-bs-toggle="dropdown" aria-label="Menú de usuario">
      <span class="avatar avatar-sm bg-primary-lt">${e((S.me.name || '?').charAt(0).toUpperCase())}</span><div class="d-none d-md-block ps-2"><div>${e(S.me.name)}</div><div class="mt-1 small text-secondary">${e(S.me.role)} · ${e(S.me.email)}</div></div></a>
      <div class="dropdown-menu dropdown-menu-end"><button class="dropdown-item sign-out"><i class="ti ti-logout me-2"></i>Cerrar sesión</button></div></div>`; });
    $$('.sign-out').forEach((b) => { b.onclick = () => signOut(); });
  }
  // Portada: elegir qué sistema abrir.
  function viewHome(avail) {
    document.body.classList.add('anon'); document.title = S.inst.name + ' · Gestionado'; userBox();
    view.innerHTML = `<div class="container py-5" style="max-width:52rem"><div class="text-center mb-4"><div class="page-pretitle mb-1">Espacio de trabajo</div><h1 class="h1">${e(S.inst.name)}</h1><p class="text-secondary">Elegí qué querés abrir.</p></div>
      <div class="row row-cards justify-content-center">${avail.map((s) => `<div class="col-md-6"><a class="card card-link h-100 text-reset text-decoration-none" data-sys="${s}" href="${e(sysUrl(s))}"><div class="card-body text-center py-5">
        <span class="avatar avatar-xl bg-primary-lt mb-3"><i class="ti ti-${G.SYSTEMS[s].icon} fs-1"></i></span><h2 class="h2 mb-2">${G.SYSTEMS[s].label}</h2><p class="text-secondary mb-0">${G.SYSTEMS[s].text}</p></div></a></div>`).join('')}
        ${itHere().map((x) => `<div class="col-md-6"><a class="card card-link h-100 text-reset text-decoration-none" data-it="${e(x.slug)}" href="${e(x.url)}"><div class="card-body text-center py-5">
        <span class="avatar avatar-xl bg-primary-lt mb-3"><i class="ti ti-device-desktop fs-1"></i></span><h2 class="h2 mb-2">IT</h2><p class="text-secondary mb-0">Inventarios de equipos, entregas y devoluciones, red y salones.</p></div></a></div>`).join('')}</div></div>`;
  }
  function chrome() {
    document.body.classList.remove('anon'); document.title = `${G.SYSTEMS[sys].label} · ${S.inst.name}`;
    const here = location.hash.replace(/^#\/?/, '').split('/')[0] || (nav()[0] || [''])[0];
    $('#lab-box').innerHTML = `<div class="page-pretitle">${e(S.inst.name)}</div><div class="fw-bold fs-3"><i class="ti ti-${G.SYSTEMS[sys].icon} me-1"></i>${G.SYSTEMS[sys].label}</div>${S.me.labs.length > 1 ? `<label class="form-label small text-secondary mt-2 mb-1" for="lab-pick">Laboratorio</label><select class="form-select" id="lab-pick">${S.me.labs.map((l) => `<option ${l === lab ? 'selected' : ''}>${e(l)}</option>`).join('')}</select>`
      : `<div class="text-secondary small">${e(lab)}</div>`}`;
    const pick = $('#lab-pick'); if (pick) pick.onchange = () => { lab = pick.value; localStorage.setItem(key() + ':lab', lab); route(); };
    $('#side-nav').innerHTML = nav().map(([p, icon, label]) => `<li class="nav-item"><a class="nav-link ${p === here ? 'active' : ''}" href="#/${p}" ${p === here ? 'aria-current="page"' : ''}><span class="nav-link-icon"><i class="ti ti-${icon}"></i></span><span class="nav-link-title">${label}</span></a></li>`).join('');
    const others = systems().filter((x) => x !== sys);
    $('#side-nav').insertAdjacentHTML('beforeend', others.length ? `<li class="nav-section">Otros sistemas</li>${others.map((x) => `<li class="nav-item"><a class="nav-link" data-sys="${x}" href="${e(sysUrl(x))}"><span class="nav-link-icon"><i class="ti ti-${G.SYSTEMS[x].icon}"></i></span><span class="nav-link-title">${G.SYSTEMS[x].label}</span></a></li>`).join('')}` : '');
    $('#side-nav').insertAdjacentHTML('beforeend', itHere().map((x) => `<li class="nav-item"><a class="nav-link" data-it="${e(x.slug)}" href="${e(x.url)}"><span class="nav-link-icon"><i class="ti ti-device-desktop"></i></span><span class="nav-link-title">IT</span></a></li>`).join(''));
    $('#side-menu').classList.remove('show'); userBox();
  }
  const VIEWS = {};
  async function route() {
    if (!S) return;
    if (!S.me.labs.includes(lab)) lab = S.me.labs[0] || '';
    if (!lab) return message('lock', 'warning', 'Todavía no tenés laboratorios asignados', 'Pedile a quien administra la institución que te asigne al menos uno.');
    const avail = systems();
    if (!avail.length) return message('apps-off', 'secondary', 'No hay módulos habilitados', 'La institución todavía no habilitó ninguna función para tu rol.');
    if (!avail.includes(sys)) { if (avail.length === 1 && !sys && !itHere().length) sys = avail[0]; else return viewHome(avail); }
    const items = nav();
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean), name = parts[0] || items[0][0];
    if (!items.some((x) => x[0] === name)) { location.hash = '#/' + items[0][0]; return; }
    chrome(); loading();
    try { await VIEWS[name](parts[1]); }
    catch (err) { if (err.handled) return; console.error(err); view.innerHTML = `<div class="container container-tight py-5">${G.message('alert-triangle', 'danger', 'Algo salió mal', err.message || 'Probá de nuevo en unos minutos.')}<div class="text-center mt-3"><button class="btn" id="retry">Reintentar</button></div></div>`; $('#retry').onclick = route; }
    window.scrollTo(0, 0);
  }
  const done = (text) => { flash = text; route(); };

  // ---------- inventario ----------
  const estadoBadge = (s) => `<span class="badge bg-${s === 'Reparación' ? 'orange' : 'green'}-lt">${s === 'Reparación' ? 'En reparación' : 'En funcionamiento'}</span>`;
  function itemForm(it, cats) {
    const dist = it && it.bueno != null;
    modal({ title: it ? 'Editar elemento' : 'Nuevo elemento', wide: true, body: `<div class="row g-3">
      <div class="col-md-8"><label class="form-label required" for="f-nombre">Nombre</label><input class="form-control" id="f-nombre" maxlength="200" value="${e(it ? it.nombre : '')}" required></div>
      <div class="col-md-4"><label class="form-label required" for="f-cant">Cantidad</label><input class="form-control" id="f-cant" type="number" min="0" step="1" value="${it ? it.cantidad : 1}" required></div>
      <div class="col-md-6"><label class="form-label required" for="f-cat">Categoría</label><select class="form-select" id="f-cat" required><option value="">Elegí una…</option>${cats.map((c) => `<option ${it && it.categoria === c ? 'selected' : ''}>${e(c)}</option>`).join('')}</select></div>
      <div class="col-md-6"><label class="form-label" for="f-estado">Estado</label><select class="form-select" id="f-estado"><option value="Funcionamiento">En funcionamiento</option><option value="Reparación" ${it && it.estado === 'Reparación' ? 'selected' : ''}>En reparación</option></select></div>
      <div class="col-12"><label class="form-label" for="f-ubic">Ubicación</label><input class="form-control" id="f-ubic" maxlength="200" value="${e(it ? it.ubicacion : '')}" placeholder="Armario 2, estante B"></div>
      <div class="col-12"><label class="form-label" for="f-desc">Descripción</label><textarea class="form-control" id="f-desc" rows="2" maxlength="1000">${e(it ? it.descripcion : '')}</textarea></div>
      <div class="col-12"><label class="form-check"><input class="form-check-input" type="checkbox" id="f-dist" ${dist ? 'checked' : ''}><span class="form-check-label">Detallar el estado de conservación</span></label>
        <div class="row g-2 ${dist ? '' : 'd-none'}" id="f-dist-box">${[['bueno', 'Bueno'], ['regular', 'Regular'], ['fuera', 'Fuera de servicio']].map(([k, l]) => `<div class="col-4"><label class="form-label small" for="f-${k}">${l}</label><input class="form-control" id="f-${k}" type="number" min="0" step="1" value="${dist ? it[k] : 0}"></div>`).join('')}
          <div class="col-12 form-hint">Los tres números tienen que sumar la cantidad total.</div></div></div>
      <div class="col-12"><label class="form-label" for="f-foto">Foto</label>${it && it.foto ? `<div class="d-flex align-items-center gap-3 mb-2">${photo(it.foto)}<label class="form-check mb-0"><input class="form-check-input" type="checkbox" id="f-nofoto"><span class="form-check-label">Quitar la foto actual</span></label></div>` : ''}
        <input class="form-control" id="f-foto" type="file" accept="image/jpeg,image/png,image/webp"><div class="form-hint">${D ? 'Se achica antes de subir. Queda en tu Google Drive, en la carpeta «Gestionado Archivos/Laboratorio».' : 'Se achica antes de subir. Queda en la carpeta de la institución.'}</div></div></div>`,
    onOpen: (f) => { $('#f-dist', f).onchange = (ev) => $('#f-dist-box', f).classList.toggle('d-none', !ev.target.checked); },
    onSubmit: async (f) => {
      const v = (id) => $('#f-' + id, f).value.trim(), file = $('#f-foto', f).files[0], no = $('#f-nofoto', f);
      const item = { id: it ? it.id : '', nombre: v('nombre'), cantidad: v('cant'), categoria: v('cat'), estado: v('estado'), ubicacion: v('ubic'), descripcion: v('desc'),
        foto: file ? await compress(file) : (no && no.checked ? '' : (it ? it.foto : '')) };
      if ($('#f-dist', f).checked) Object.assign(item, { bueno: v('bueno') || 0, regular: v('regular') || 0, fuera: v('fuera') || 0 });
      await call('invSave', { item }); done(it ? 'Elemento actualizado.' : 'Elemento agregado al inventario.');
    } });
  }
  const movForm = (it) => modal({ title: 'Alta o baja de unidades', submit: 'Registrar', body: `<p>Elemento: <strong>${e(it.nombre)}</strong> · hay ${it.cantidad}.</p>
    <div class="mb-3"><div class="form-selectgroup w-100"><label class="form-selectgroup-item flex-fill"><input type="radio" name="tipo" value="Alta" class="form-selectgroup-input" checked><span class="form-selectgroup-label"><i class="ti ti-plus me-1"></i>Alta (entran)</span></label>
      <label class="form-selectgroup-item flex-fill"><input type="radio" name="tipo" value="Baja" class="form-selectgroup-input"><span class="form-selectgroup-label"><i class="ti ti-minus me-1"></i>Baja (salen)</span></label></div></div>
    <div class="mb-3"><label class="form-label required" for="mv-n">Cantidad</label><input class="form-control" id="mv-n" type="number" min="1" step="1" value="1" required></div>
    <div><label class="form-label required" for="mv-m">Motivo</label><input class="form-control" id="mv-m" maxlength="500" placeholder="Compra, rotura, donación…" required></div>`,
  onSubmit: async (f) => { const tipo = new FormData(f).get('tipo'); await call('movAdd', { id: it.id, tipo, cantidad: $('#mv-n', f).value, motivo: $('#mv-m', f).value.trim() }); done(`${tipo} registrada.`); } });
  function importForm() {
    let rows = [];
    modal({ title: 'Importar desde CSV', submit: 'Importar', body: `<p>Subí un archivo CSV (se exporta desde Excel o Google Sheets) con una fila de títulos. Se reconocen estas columnas: <strong>Nombre</strong>, Cantidad, Estado, Categoría, Descripción, Ubicación.</p>
      <p class="text-secondary small">Si un elemento ya existe con el mismo nombre, se actualiza. Las categorías que falten se crean solas.</p>
      <input class="form-control" id="csv-file" type="file" accept=".csv,text/csv" required><div class="mt-2" id="csv-info" aria-live="polite"></div>`,
    onOpen: (f) => { $('#csv-file', f).onchange = async (ev) => {
      const file = ev.target.files[0]; rows = []; if (!file) return;
      const all = parseCsv(await file.text()), head = (all[0] || []).map(norm), col = (...names) => head.findIndex((h) => names.includes(h.trim()));
      const ix = { nombre: col('nombre', 'elemento'), cantidad: col('cantidad'), estado: col('estado'), categoria: col('categoria'), descripcion: col('descripcion'), ubicacion: col('ubicacion') };
      if (ix.nombre < 0) { $('#csv-info', f).innerHTML = '<span class="text-danger">No encontramos una columna «Nombre» en la primera fila.</span>'; return; }
      rows = all.slice(1).map((r) => ({ nombre: (r[ix.nombre] || '').trim(), cantidad: (r[ix.cantidad] || '0').trim(), estado: /repar/i.test(r[ix.estado] || '') ? 'Reparación' : 'Funcionamiento',
        categoria: (r[ix.categoria] || '').trim(), descripcion: (r[ix.descripcion] || '').trim(), ubicacion: (r[ix.ubicacion] || '').trim() })).filter((r) => r.nombre);
      $('#csv-info', f).innerHTML = `Se van a importar <strong>${rows.length}</strong> ${rows.length === 1 ? 'elemento' : 'elementos'}.`;
    }; },
    onSubmit: async () => {
      if (!rows.length) throw new Error('Elegí un archivo con al menos un elemento.');
      let n = 0; for (let i = 0; i < rows.length; i += 200) n += (await call('invImport', { rows: rows.slice(i, i + 200) })).count;
      done(`Se importaron ${n} ${n === 1 ? 'elemento' : 'elementos'}.`);
    } });
  }
  VIEWS.inventario = async () => {
    const { items, cats } = await call('inv'), can = prep();
    items.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const actions = `${items.length ? '<button class="btn" id="inv-export"><i class="ti ti-download me-1"></i>Exportar</button>' : ''}${can ? `<button class="btn" id="inv-import"><i class="ti ti-upload me-1"></i>Importar</button><button class="btn btn-primary" id="inv-new" ${cats.length ? '' : 'disabled'}><i class="ti ti-plus me-1"></i>Nuevo elemento</button>` : ''}`;
    const noCats = can && !cats.length ? `<div class="alert alert-info d-flex align-items-center flex-wrap gap-2"><div class="me-auto"><strong>Primero hacen falta categorías.</strong> Cada elemento va dentro de una. Podés empezar con las sugeridas (${SUGGESTED.join(', ')}) o crear las tuyas.</div>
      <button class="btn btn-primary" id="cats-suggest">Usar las sugeridas</button><a class="btn" href="#/categorias">Crear las mías</a></div>` : '';
    view.innerHTML = page(header('Inventario', actions), `${noCats}<div class="row row-cards mb-3">
      ${G.stat('Elementos', items.length, 'distintos')}${G.stat('Unidades', items.reduce((a, x) => a + x.cantidad, 0), 'en total')}${G.stat('En reparación', items.filter((x) => x.estado === 'Reparación').length, 'elementos')}${G.stat('Categorías', cats.length, '')}</div>
      ${!items.length ? empty('box-seam', 'El inventario está vacío', can ? 'Agregá el primer elemento o importá una planilla.' : 'Todavía no se cargaron elementos en este laboratorio.') : `<div class="card"><div class="card-body border-bottom"><div class="row g-2">
        <div class="col-md-6"><input class="form-control" id="q" type="search" placeholder="Buscar por nombre, descripción o ubicación…" aria-label="Buscar"></div>
        <div class="col-6 col-md-3"><select class="form-select" id="q-cat" aria-label="Categoría"><option value="">Todas las categorías</option>${cats.map((c) => `<option>${e(c)}</option>`).join('')}</select></div>
        <div class="col-6 col-md-3"><select class="form-select" id="q-est" aria-label="Estado"><option value="">Todos los estados</option><option value="Funcionamiento">En funcionamiento</option><option value="Reparación">En reparación</option></select></div></div></div>
        <div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th class="w-1"></th><th>Elemento</th><th>Categoría</th><th>Ubicación</th><th class="text-end">Cantidad</th><th>Estado</th>${can ? '<th class="w-1"></th>' : ''}</tr></thead><tbody id="inv-rows"></tbody></table></div>
        <div class="card-footer text-secondary small" id="inv-count"></div></div>`}`);
    const byId = (id) => items.find((x) => x.id === id);
    const draw = () => {
      const q = norm($('#q').value), c = $('#q-cat').value, s = $('#q-est').value;
      const list = items.filter((x) => (!c || x.categoria === c) && (!s || x.estado === s) && (!q || norm(`${x.nombre} ${x.descripcion} ${x.ubicacion}`).includes(q)));
      $('#inv-rows').innerHTML = list.map((x) => `<tr data-id="${e(x.id)}"><td>${photo(x.foto)}</td><td><div class="fw-medium">${e(x.nombre)}</div>${x.descripcion ? `<div class="text-secondary small">${e(x.descripcion)}</div>` : ''}</td>
        <td>${e(x.categoria)}</td><td>${e(x.ubicacion) || '<span class="text-secondary">—</span>'}</td>
        <td class="text-end"><strong>${x.cantidad}</strong>${x.bueno != null ? `<div class="text-secondary small text-nowrap" title="Bueno · Regular · Fuera de servicio">B ${x.bueno} · R ${x.regular} · F ${x.fuera}</div>` : ''}</td><td>${estadoBadge(x.estado)}</td>
        ${can ? `<td><div class="btn-list flex-nowrap"><button class="btn btn-sm" data-act="edit">Editar</button><button class="btn btn-sm" data-act="mov" title="Registrar un alta o una baja de unidades">Alta / baja</button><button class="btn btn-sm btn-icon" data-act="del" aria-label="Dar de baja ${e(x.nombre)}" title="Dar de baja"><i class="ti ti-trash"></i></button></div></td>` : ''}</tr>`).join('')
        || `<tr><td colspan="7" class="text-center text-secondary py-4">Nada coincide con la búsqueda.</td></tr>`;
      $('#inv-count').textContent = `${list.length} de ${items.length} elementos`;
    };
    if (items.length) {
      draw(); $('#q').oninput = draw; $('#q-cat').onchange = draw; $('#q-est').onchange = draw;
      $('#inv-rows').onclick = (ev) => {
        const b = ev.target.closest('[data-act]'); if (!b) return; const it = byId(b.closest('tr').dataset.id);
        if (b.dataset.act === 'edit') itemForm(it, cats); else if (b.dataset.act === 'mov') movForm(it);
        else confirmBox('Dar de baja el elemento', `Vas a dar de baja <strong>${e(it.nombre)}</strong> (${it.cantidad} ${it.cantidad === 1 ? 'unidad' : 'unidades'}). Deja de verse en el inventario y queda registrado en «Altas y bajas».`, 'Dar de baja', async () => { await call('invDelete', { id: it.id }); done('Elemento dado de baja.'); });
      };
      $('#inv-export').onclick = () => exportCsv('inventario', [['Nombre', 'Cantidad', 'Estado', 'Categoría', 'Descripción', 'Ubicación', 'Bueno', 'Regular', 'Fuera de servicio'], ...items.map((x) => [x.nombre, x.cantidad, x.estado, x.categoria, x.descripcion, x.ubicacion, x.bueno == null ? '' : x.bueno, x.regular == null ? '' : x.regular, x.fuera == null ? '' : x.fuera])]);
    }
    if (can) { $('#inv-new').onclick = () => itemForm(null, cats); $('#inv-import').onclick = importForm; }
    const sug = $('#cats-suggest'); if (sug) sug.onclick = async () => { busy(sug, true); try { for (const name of SUGGESTED) await call('catSave', { name }); done('Categorías creadas. Ya podés cargar elementos.'); } catch (err) { if (!err.handled) { busy(sug, false); alert(err.message); } } };
  };

  // ---------- categorías ----------
  VIEWS.categorias = async () => {
    const { items, cats } = await call('inv');
    const catForm = (old) => modal({ title: old ? 'Cambiar el nombre' : 'Nueva categoría', body: `<label class="form-label required" for="c-name">Nombre</label><input class="form-control" id="c-name" maxlength="100" value="${e(old || '')}" required>
      ${old ? '<div class="form-hint">Los elementos de esta categoría pasan al nombre nuevo.</div>' : ''}`, onSubmit: async (f) => { await call('catSave', { name: $('#c-name', f).value.trim(), old: old || '' }); done(old ? 'Categoría renombrada.' : 'Categoría creada.'); } });
    view.innerHTML = page(header('Categorías', '<button class="btn btn-primary" id="cat-new"><i class="ti ti-plus me-1"></i>Nueva categoría</button>'),
      !cats.length ? empty('tags', 'Sin categorías', 'Creá la primera para poder cargar elementos.') : `<div class="card"><div class="list-group list-group-flush" id="cat-list">${cats.map((c) => { const n = items.filter((x) => x.categoria === c).length;
        return `<div class="list-group-item d-flex align-items-center" data-cat="${e(c)}"><div class="me-auto"><div class="fw-medium">${e(c)}</div><div class="text-secondary small">${n} ${n === 1 ? 'elemento' : 'elementos'}</div></div>
          <div class="btn-list"><button class="btn btn-sm" data-act="ren">Renombrar</button><button class="btn btn-sm btn-icon" data-act="del" aria-label="Eliminar ${e(c)}" title="Eliminar"><i class="ti ti-trash"></i></button></div></div>`; }).join('')}</div></div>`);
    $('#cat-new').onclick = () => catForm(null);
    const list = $('#cat-list'); if (list) list.onclick = (ev) => {
      const b = ev.target.closest('[data-act]'); if (!b) return; const c = b.closest('[data-cat]').dataset.cat;
      if (b.dataset.act === 'ren') catForm(c); else confirmBox('Eliminar la categoría', `Vas a eliminar la categoría <strong>${e(c)}</strong>. Solo se puede si ningún elemento la usa.`, 'Eliminar', async () => { await call('catDelete', { name: c }); done('Categoría eliminada.'); });
    };
  };

  // ---------- altas y bajas ----------
  VIEWS.movimientos = async () => {
    const { movs } = await call('movs');
    view.innerHTML = page(header('Altas y bajas', movs.length ? '<button class="btn" id="mov-export"><i class="ti ti-download me-1"></i>Exportar</button>' : ''),
      !movs.length ? empty('arrows-up-down', 'Sin movimientos', 'Acá queda el registro de cada alta y cada baja del inventario.') : `<div class="card"><div class="card-body border-bottom"><div class="row g-2">
        <div class="col-md-8"><input class="form-control" id="q" type="search" placeholder="Buscar por elemento, motivo o persona…" aria-label="Buscar"></div>
        <div class="col-md-4"><select class="form-select" id="q-tipo" aria-label="Tipo"><option value="">Altas y bajas</option><option>Alta</option><option>Baja</option></select></div></div></div>
        <div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Elemento</th><th class="text-end">Cantidad</th><th>Motivo</th><th>Registró</th></tr></thead><tbody id="mov-rows"></tbody></table></div></div>`);
    if (!movs.length) return;
    const draw = () => { const q = norm($('#q').value), t = $('#q-tipo').value;
      $('#mov-rows').innerHTML = movs.filter((x) => (!t || x.tipo === t) && (!q || norm(`${x.elemento} ${x.motivo} ${x.usuario}`).includes(q))).map((x) => `<tr><td class="text-nowrap">${e(fdate(x.fecha))}</td><td><span class="badge bg-${x.tipo === 'Alta' ? 'green' : 'red'}-lt">${e(x.tipo)}</span></td>
        <td>${e(x.elemento)}</td><td class="text-end">${x.tipo === 'Alta' ? '+' : '−'}${x.cantidad}</td><td>${e(x.motivo)}</td><td>${e(x.usuario)}</td></tr>`).join('') || '<tr><td colspan="6" class="text-center text-secondary py-4">Nada coincide con la búsqueda.</td></tr>'; };
    draw(); $('#q').oninput = draw; $('#q-tipo').onchange = draw;
    $('#mov-export').onclick = () => exportCsv('altas-y-bajas', [['Fecha', 'Tipo', 'Elemento', 'Cantidad', 'Motivo', 'Registró'], ...movs.map((x) => [x.fecha, x.tipo, x.elemento, x.cantidad, x.motivo, x.usuario])]);
  };

  // ---------- solicitudes de práctica ----------
  async function viewNewSol() {
    const items = has('inventario') ? (await call('inv')).items.filter((x) => x.cantidad > 0 && x.estado !== 'Reparación').sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : [];
    const chosen = new Map();
    view.innerHTML = page(header('Nueva solicitud de práctica'), `<form class="card" id="sol-form"><div class="card-body">
      <div class="row g-3"><div class="col-md-6"><label class="form-label required" for="s-prac">Nombre de la práctica</label><input class="form-control" id="s-prac" maxlength="200" required></div>
        <div class="col-6 col-md-3"><label class="form-label required" for="s-desde">Desde</label><input class="form-control" id="s-desde" type="date" min="${today()}" value="${today()}" required></div>
        <div class="col-6 col-md-3"><label class="form-label required" for="s-hasta">Hasta</label><input class="form-control" id="s-hasta" type="date" min="${today()}" value="${today()}" required></div></div>
      <h3 class="card-title mt-4 mb-1">Días y horas</h3><p class="text-secondary small">Marcá en qué horas de clase vas a usar el laboratorio.</p>
      <div class="table-responsive"><table class="table table-sm hours-table"><thead><tr><th></th>${HOURS.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>
        ${DAYS.map((d) => `<tr><th scope="row">${d}</th>${HOURS.map((h) => `<td><input class="form-check-input" type="checkbox" data-day="${d}" value="${h}" aria-label="${d}, ${h} hora"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <h3 class="card-title mt-4 mb-1">Materiales</h3>
      ${items.length ? `<p class="text-secondary small">Buscá en el inventario de ${e(lab)} y escribí cuántas unidades necesitás.</p>
        <input class="form-control mb-2" id="mat-q" type="search" placeholder="Buscar material…" aria-label="Buscar material"><div class="mat-list" id="mat-list"></div><div class="mt-2 small" id="mat-sum" aria-live="polite"></div>` : ''}
      <div class="mt-3"><label class="form-label" for="s-extra">${items.length ? 'Materiales que no están en el inventario u otras indicaciones' : 'Materiales que necesitás'}</label><textarea class="form-control" id="s-extra" rows="3" maxlength="2000"></textarea></div>
      <div class="text-danger mt-3" id="sol-err" role="alert"></div></div>
      <div class="card-footer d-flex"><a class="btn btn-link link-secondary me-auto" href="#/solicitudes">Cancelar</a><button class="btn btn-primary">Enviar solicitud</button></div></form>`);
    const drawMats = () => {
      const q = norm($('#mat-q').value), list = items.filter((x) => !q || norm(x.nombre + ' ' + x.categoria).includes(q) || chosen.has(x.id)).slice(0, 150);
      $('#mat-list').innerHTML = list.map((x) => `<label class="mat-row mb-0 ${chosen.has(x.id) ? 'on' : ''}"><div class="flex-fill"><div>${e(x.nombre)}</div><div class="text-secondary small">${e(x.categoria)} · hay ${x.cantidad}</div></div>
        <input class="form-control form-control-sm" type="number" min="0" max="${x.cantidad}" step="1" data-mat="${e(x.id)}" value="${chosen.get(x.id) || ''}" placeholder="0" aria-label="Cantidad de ${e(x.nombre)}"></label>`).join('') || '<div class="p-3 text-secondary text-center">Nada coincide con la búsqueda.</div>';
      $('#mat-sum').textContent = chosen.size ? `Elegiste ${chosen.size} ${chosen.size === 1 ? 'material' : 'materiales'}.` : '';
    };
    if (items.length) {
      drawMats(); $('#mat-q').oninput = drawMats;
      let drawing = false; // al redibujar la lista, el navegador puede volver a avisar el cambio del campo que se quita
      $('#mat-list').addEventListener('change', (ev) => { const id = ev.target.dataset.mat; if (!id || drawing) return; const it = items.find((x) => x.id === id), n = Math.min(it.cantidad, Math.max(0, parseInt(ev.target.value, 10) || 0));
        if (n) chosen.set(id, n); else chosen.delete(id); drawing = true; try { drawMats(); } finally { drawing = false; } });
    }
    $('#s-desde').onchange = (ev) => { const h = $('#s-hasta'); h.min = ev.target.value; if (h.value < ev.target.value) h.value = ev.target.value; };
    $('#sol-form').onsubmit = async (ev) => {
      ev.preventDefault(); const err = $('#sol-err'); err.textContent = '';
      const dias = DAYS.map((d) => { const hs = $$(`[data-day="${d}"]:checked`).map((x) => x.value); return hs.length ? `${d}: ${hs.join(', ')}` : ''; }).filter(Boolean).join('\n');
      const materiales = items.filter((x) => chosen.has(x.id)).map((x) => `${x.nombre} × ${chosen.get(x.id)}`).join('\n');
      const sol = { practica: $('#s-prac').value.trim(), desde: $('#s-desde').value, hasta: $('#s-hasta').value, dias, materiales, extra: $('#s-extra').value.trim() };
      if (!dias) { err.textContent = 'Marcá al menos una hora en la tabla de días y horas.'; return; }
      if (!materiales && !sol.extra) { err.textContent = 'Indicá al menos un material.'; return; }
      busy(ev.submitter, true);
      try { const r = await call('solSave', { sol }); flashMail = aviso(r, 'Avisar por correo');
        flash = r.mail ? 'Solicitud enviada. Se avisó por correo a quien prepara.' : flashMail ? 'Solicitud enviada. Quien prepara ya la ve en su lista; si querés, avisale también por correo.' : D ? 'Solicitud enviada. Quien prepara ya la ve en su lista.' : 'Solicitud enviada.'; location.hash = '#/solicitudes'; }
      catch (x) { if (x.handled) return; busy(ev.submitter, false); err.textContent = x.message; }
    };
  }
  VIEWS.solicitudes = async (sub) => {
    if (sub === 'nueva') return viewNewSol();
    const { sols } = await call('sols'), can = prep(), pend = sols.filter((x) => x.estado !== 'Preparada'), ready = sols.filter((x) => x.estado === 'Preparada');
    let tab = 'pend';
    const card = (s) => `<div class="col-lg-6"><div class="card sol-card h-100" data-id="${e(s.id)}"><div class="card-header"><div><h3 class="card-title mb-0">${e(s.practica)}</h3><div class="text-secondary small">${e(s.docente)}${s.fecha ? ' · pedida el ' + e(fdate(s.fecha)) : ''}</div></div>
      <div class="card-actions"><span class="badge bg-${s.estado === 'Preparada' ? 'green' : 'orange'}-lt">${s.estado === 'Preparada' ? 'Preparada' : 'Pendiente'}</span></div></div>
      <div class="card-body"><dl class="mb-0"><dt>Período</dt><dd>${e(fdate(s.desde))}${s.hasta !== s.desde ? ' al ' + e(fdate(s.hasta)) : ''}</dd><dt>Días y horas</dt><dd class="pre-line">${e(s.dias)}</dd>
        ${s.materiales ? `<dt>Materiales</dt><dd class="pre-line">${e(s.materiales)}</dd>` : ''}${s.extra ? `<dt>Adicionales</dt><dd class="pre-line">${e(s.extra)}</dd>` : ''}
        ${s.estado === 'Preparada' ? `${s.preparador ? `<dt>Preparó</dt><dd>${e(s.preparador)}${s.observaciones ? `<div class="pre-line text-secondary">${e(s.observaciones)}</div>` : ''}</dd>` : s.observaciones ? `<dt>Observaciones de quien preparó</dt><dd class="pre-line">${e(s.observaciones)}</dd>` : ''}${s.foto ? `<dd>${photo(s.foto, 'photo-lg')}</dd>` : ''}` : ''}</dl></div>
      ${can && s.estado !== 'Preparada' ? '<div class="card-footer text-end"><button class="btn btn-primary" data-ready><i class="ti ti-check me-1"></i>Marcar como preparada</button></div>' : ''}</div></div>`;
    view.innerHTML = page(header(can ? 'Solicitudes de práctica' : 'Mis solicitudes', '<a class="btn btn-primary" href="#/solicitudes/nueva"><i class="ti ti-plus me-1"></i>Nueva solicitud</a>'),
      !sols.length ? empty('clipboard-list', 'Sin solicitudes', can ? (D ? 'Cuando un docente pida materiales, la solicitud aparece acá.' : 'Cuando un docente pida materiales, la solicitud aparece acá y te llega un correo.') : 'Pedí los materiales de tu próxima práctica con «Nueva solicitud».')
        : `<ul class="nav nav-pills mb-3" role="tablist"><li class="nav-item"><button class="nav-link active" data-tab="pend" role="tab">${can ? 'A preparar' : 'Pendientes'} (${pend.length})</button></li><li class="nav-item"><button class="nav-link" data-tab="ready" role="tab">Preparadas (${ready.length})</button></li></ul><div class="row row-cards" id="sol-list"></div>`);
    if (!sols.length) return;
    const draw = () => { const list = tab === 'pend' ? pend : ready; $$('[data-tab]').forEach((b) => { b.classList.toggle('active', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); });
      $('#sol-list').innerHTML = list.map(card).join('') || `<div class="col-12 text-center text-secondary py-5">${tab === 'pend' ? 'No hay solicitudes pendientes.' : 'Todavía no hay solicitudes preparadas.'}</div>`; };
    draw();
    $$('[data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; draw(); }; });
    $('#sol-list').onclick = (ev) => {
      const b = ev.target.closest('[data-ready]'); if (!b) return; const s = sols.find((x) => x.id === b.closest('[data-id]').dataset.id);
      modal({ title: 'Marcar como preparada', submit: D ? 'Confirmar' : 'Confirmar y avisar', body: `<p>Práctica: <strong>${e(s.practica)}</strong> · ${e(s.docente)}. ${D ? 'Queda anotado en la bitácora. Después vas a poder avisarle por correo con un botón.' : 'Se le avisa por correo y queda anotado en la bitácora.'}</p>
        <div class="mb-3"><label class="form-label" for="r-obs">Observaciones</label><textarea class="form-control" id="r-obs" rows="3" maxlength="2000" placeholder="Dónde quedó el material, faltantes, cuidados…"></textarea></div>
        <label class="form-label" for="r-foto">Foto de lo preparado (opcional)</label><input class="form-control" id="r-foto" type="file" accept="image/jpeg,image/png,image/webp">`,
      onSubmit: async (f) => { const r = await call('solReady', { id: s.id, obs: $('#r-obs', f).value.trim(), foto: await compress($('#r-foto', f).files[0]) }); flashMail = aviso(r, 'Avisar al docente por correo'); done(r.mail ? 'Solicitud preparada. Se avisó por correo al docente.' : flashMail ? 'Solicitud preparada. El docente ya la ve como preparada; si querés, avisale también por correo.' : 'Solicitud preparada.'); } });
    };
  };

  // ---------- bitácora ----------
  VIEWS.bitacora = async () => {
    const { bits } = await call('bits');
    const bitForm = (b) => modal({ title: b ? 'Editar entrada' : 'Nueva entrada', wide: true, body: `<div class="row g-3">
      <div class="col-md-4"><label class="form-label required" for="b-fecha">Fecha</label><input class="form-control" id="b-fecha" type="date" value="${e(b ? b.fecha : today())}" required></div>
      <div class="col-md-4"><label class="form-label" for="b-tipo">Tipo</label><select class="form-select" id="b-tipo">${[...new Set([...BIT_TYPES, ...(b ? [b.tipo] : [])])].map((t) => `<option ${b && b.tipo === t ? 'selected' : ''}>${e(t)}</option>`).join('')}</select></div>
      <div class="col-md-4"><label class="form-label required" for="b-resp">Responsable</label><input class="form-control" id="b-resp" maxlength="200" value="${e(b ? b.responsable : S.me.name)}" required></div>
      <div class="col-12"><label class="form-label required" for="b-tarea">Tarea</label><input class="form-control" id="b-tarea" maxlength="300" value="${e(b ? b.tarea : '')}" required></div>
      <div class="col-12"><label class="form-label" for="b-items">Materiales o equipos</label><textarea class="form-control" id="b-items" rows="2" maxlength="3000">${e(b ? b.items : '')}</textarea></div>
      <div class="col-12"><label class="form-label" for="b-obs">Observaciones</label><textarea class="form-control" id="b-obs" rows="3" maxlength="3000">${e(b ? b.observaciones : '')}</textarea></div></div>`,
    onSubmit: async (f) => { const v = (id) => $('#b-' + id, f).value.trim();
      await call('bitSave', { bit: { id: b ? b.id : '', fecha: v('fecha'), tipo: v('tipo'), responsable: v('resp'), tarea: v('tarea'), items: v('items'), observaciones: v('obs') } }); done(b ? 'Entrada actualizada.' : 'Entrada agregada a la bitácora.'); } });
    const types = [...new Set(bits.map((x) => x.tipo))];
    view.innerHTML = page(header('Bitácora', `${bits.length ? '<button class="btn" id="bit-export"><i class="ti ti-download me-1"></i>Exportar</button>' : ''}<button class="btn btn-primary" id="bit-new"><i class="ti ti-plus me-1"></i>Nueva entrada</button>`),
      !bits.length ? empty('notebook', 'La bitácora está vacía', 'Anotá reparaciones, mantenimiento y tareas del laboratorio. Las prácticas preparadas se anotan solas.') : `<div class="card"><div class="card-body border-bottom"><div class="row g-2">
        <div class="col-md-6"><input class="form-control" id="q" type="search" placeholder="Buscar…" aria-label="Buscar"></div>
        <div class="col-6 col-md-3"><select class="form-select" id="q-tipo" aria-label="Tipo"><option value="">Todos los tipos</option>${types.map((t) => `<option>${e(t)}</option>`).join('')}</select></div>
        <div class="col-6 col-md-3"><input class="form-control" id="q-mes" type="month" aria-label="Mes"></div></div></div>
        <div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Tarea</th><th>Responsable</th><th>Observaciones</th><th class="w-1"></th></tr></thead><tbody id="bit-rows"></tbody></table></div></div>`);
    $('#bit-new').onclick = () => bitForm(null);
    if (!bits.length) return;
    const draw = () => { const q = norm($('#q').value), t = $('#q-tipo').value, m = $('#q-mes').value;
      $('#bit-rows').innerHTML = bits.filter((x) => (!t || x.tipo === t) && (!m || x.fecha.startsWith(m)) && (!q || norm(`${x.tarea} ${x.items} ${x.responsable} ${x.observaciones}`).includes(q))).map((x) => `<tr data-id="${e(x.id)}"><td class="text-nowrap">${e(fdate(x.fecha))}</td><td><span class="badge bg-primary-lt">${e(x.tipo)}</span></td>
        <td><div class="fw-medium">${e(x.tarea)}</div>${x.items ? `<div class="text-secondary small pre-line">${e(x.items)}</div>` : ''}</td><td>${e(x.responsable)}</td><td class="pre-line">${e(x.observaciones)}</td>
        <td><div class="btn-list flex-nowrap"><button class="btn btn-sm" data-act="edit">Editar</button><button class="btn btn-sm btn-icon" data-act="del" aria-label="Eliminar la entrada" title="Eliminar"><i class="ti ti-trash"></i></button></div></td></tr>`).join('')
        || '<tr><td colspan="6" class="text-center text-secondary py-4">Nada coincide con la búsqueda.</td></tr>'; };
    draw(); $('#q').oninput = draw; $('#q-tipo').onchange = draw; $('#q-mes').onchange = draw;
    $('#bit-rows').onclick = (ev) => { const b = ev.target.closest('[data-act]'); if (!b) return; const x = bits.find((k) => k.id === b.closest('tr').dataset.id);
      if (b.dataset.act === 'edit') bitForm(x); else confirmBox('Eliminar la entrada', `Vas a eliminar <strong>${e(x.tarea)}</strong> (${e(fdate(x.fecha))}) de la bitácora.`, 'Eliminar', async () => { await call('bitDelete', { id: x.id }); done('Entrada eliminada.'); }); };
    $('#bit-export').onclick = () => exportCsv('bitacora', [['Fecha', 'Tipo', 'Tarea', 'Materiales', 'Responsable', 'Observaciones', 'Registró'], ...bits.map((x) => [x.fecha, x.tipo, x.tarea, x.items, x.responsable, x.observaciones, x.autor])]);
  };

  // ---------- usuarios (solo modo directo, solo Admin) ----------
  VIEWS.usuarios = async () => {
    const { users, fijos, hojas } = await D.call('users');
    users.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const userForm = (u) => modal({ title: u ? 'Editar persona' : 'Agregar persona', body: `<div class="mb-3"><label class="form-label required" for="u-nombre">Nombre</label><input class="form-control" id="u-nombre" maxlength="80" value="${e(u ? u.nombre : '')}" required></div>
      <div class="mb-3"><label class="form-label required" for="u-email">Cuenta de Google (correo)</label><input class="form-control" id="u-email" type="email" maxlength="200" value="${e(u ? u.email : '')}" autocomplete="off" required><div class="form-hint">Tiene que ser el correo con el que la persona entra a Google.</div></div>
      <div class="mb-3"><label class="form-label required" for="u-rol">Rol</label><select class="form-select" id="u-rol">${Object.keys(G.ROLES).map((r) => `<option ${u && u.rol === r ? 'selected' : ''}>${e(r)}</option>`).join('')}</select><div class="form-hint" id="u-rol-text"></div></div>
      <fieldset id="u-labs"><legend class="form-label">Laboratorios</legend>${S.inst.labs.map((l) => `<label class="form-check"><input class="form-check-input" type="checkbox" value="${e(l)}" ${!u || u.labs.includes(l) ? 'checked' : ''}><span class="form-check-label">${e(l)}</span></label>`).join('')}</fieldset>
      ${u ? '' : '<div class="alert alert-info mt-3 mb-0">Falta un paso después de agregarla: <strong>compartile la carpeta del laboratorio</strong> (botón «Compartir» de esta pantalla) como Editor. Sin eso no va a poder entrar.</div>'}`,
    onOpen: (f) => { const sync = () => { const r = $('#u-rol', f).value; $('#u-rol-text', f).textContent = G.ROLES[r] || ''; $('#u-labs', f).classList.toggle('d-none', r === 'Admin'); }; $('#u-rol', f).onchange = sync; sync(); },
    onSubmit: async (f) => {
      await call('userSave', { user: { id: u ? u.id : '', nombre: $('#u-nombre', f).value.trim(), email: $('#u-email', f).value.trim(), rol: $('#u-rol', f).value, labs: $$('#u-labs input:checked', f).map((x) => x.value) } });
      done(u ? 'Persona actualizada.' : 'Persona agregada. Acordate de compartirle las hojas de cálculo.');
    } });
    view.innerHTML = page(header('Usuarios', '<button class="btn btn-primary" id="u-new"><i class="ti ti-plus me-1"></i>Agregar persona</button>'), `
      <div class="alert alert-info" role="note"><h4 class="alert-title">Cada cuenta nueva necesita dos cosas</h4>
        <div>1. Estar en esta lista, con su rol. 2. Tener permiso para <strong>editar</strong> los archivos del laboratorio: abrí el enlace de abajo, tocá «Compartir», agregá su correo y elegí «Editor». Este sitio no puede compartirlos por vos.</div>
        <div class="btn-list mt-2">${hojas.map((h) => (/^https:\/\/(docs|drive)\.google\.com\//.test(h.url) ? `<a class="btn btn-sm" href="${e(h.url)}" target="_blank" rel="noopener"><i class="ti ti-share me-1"></i>Compartir: ${e(h.label)}</a>` : '')).join('')}</div></div>
      ${!users.length ? empty('users', 'La lista está vacía', 'Agregá a las personas que van a usar el sistema.') : `<div class="card"><div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Nombre</th><th>Cuenta de Google</th><th>Rol</th><th>Laboratorios</th><th class="w-1"></th></tr></thead>
        <tbody id="u-rows">${users.map((u) => `<tr data-id="${e(u.id)}"><td class="fw-medium">${e(u.nombre)}</td><td>${e(u.email)}</td><td><span class="badge bg-primary-lt">${e(u.rol)}</span></td><td>${u.rol === 'Admin' ? 'Todos' : e(u.labs.join(', ')) || '<span class="text-secondary">—</span>'}</td>
          <td><div class="btn-list flex-nowrap"><button class="btn btn-sm" data-act="edit">Editar</button><button class="btn btn-sm btn-icon" data-act="del" aria-label="Quitar a ${e(u.nombre)}" title="Quitar"><i class="ti ti-trash"></i></button></div></td></tr>`).join('')}</tbody></table></div></div>`}
      ${fijos ? `<p class="text-secondary small mt-3">Además hay ${fijos} ${fijos === 1 ? 'cuenta habilitada' : 'cuentas habilitadas'} desde la configuración del sitio (se guarda solo una huella de cada correo, por eso no aparecen acá). Si una de esas personas también está en esta lista, vale lo que diga esta lista.</p>` : ''}`);
    $('#u-new').onclick = () => userForm(null);
    const list = $('#u-rows'); if (list) list.onclick = (ev) => {
      const b = ev.target.closest('[data-act]'); if (!b) return; const u = users.find((x) => x.id === b.closest('tr').dataset.id);
      if (b.dataset.act === 'edit') userForm(u);
      else confirmBox('Quitar a la persona', `Vas a quitar a <strong>${e(u.nombre)}</strong> (${e(u.email)}) de la lista. Para que tampoco pueda abrir las hojas de cálculo, quitale también el acceso desde «Compartir».`, 'Quitar', async () => { await call('userDelete', { id: u.id }); done('Persona quitada de la lista.'); });
    };
  };

  // ---------- arranque ----------
  // Quien además está habilitado para IT ve el acceso desde acá.
  let its = null;
  const itHere = () => (its || []).filter((x) => x.slug === (new URLSearchParams(location.search).get('k') || '').toLowerCase());
  function start() { lab = localStorage.getItem(key() + ':lab') || ''; route(); if (!its && S && S.me) G.itSpaces(S.me.email).then((r) => { its = r; if (itHere().length) route(); }); }
  const sysOf = () => ({ inv: 'inv', inventario: 'inv', lab: 'lab', laboratorio: 'lab' })[(new URLSearchParams(location.search).get('s') || '').toLowerCase()] || '';
  // Modo directo: la sesión vive en la pestaña, así que se cambia de sistema sin recargar la página.
  document.addEventListener('click', (ev) => {
    const a = D && S && ev.target.closest && ev.target.closest('a[data-sys]'); if (!a || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) return;
    ev.preventDefault(); history.pushState(null, '', sysUrl(a.dataset.sys)); sys = sysOf(); route();
  });
  window.addEventListener('popstate', () => { if (D && S && sysOf() !== sys) { sys = sysOf(); route(); } });
  async function bootDirect(it, k) {
    const cfg = G.directo && G.directo.parse(it);
    if (!cfg) return message('link-off', 'secondary', 'Este enlace no es válido', 'Pedile el enlace correcto a quien administra tu institución.');
    D = G.directo.create(cfg, k); inst = 'directo-' + k;
    if (!D.remembered()) return viewLogin(cfg.name);
    // Ya había entrado en este navegador: se intenta renovar sin preguntar. Si el navegador no deja abrir la ventana
    // de Google sin un clic (o tarda), queda el botón «Entrar con Google» a la vista.
    let shown = false;
    const wait = setTimeout(() => { shown = true; viewLogin(cfg.name); }, 5000);
    try { const r = await D.signIn(false); clearTimeout(wait); if (!S) { S = r; start(); } }
    catch (err) { clearTimeout(wait); if (!S && err.code !== 'stale' && (!shown || err.code !== 'popup')) viewLogin(cfg.name, err.code === 'popup' || err.code === 'auth' ? '' : err.message); }
  }
  sys = sysOf();
  async function boot() {
    const p = new URLSearchParams(location.search), k = (p.get('k') || '').toLowerCase();
    loading();
    try {
      if (k) { const list = await (await fetch('../instituciones.json', { cache: 'no-store' })).json(); const it = Object.prototype.hasOwnProperty.call(list, k) ? list[k] : null;
        if (it && it.modo === 'directo') return bootDirect(it, k);
        if (it) { dep = it.d; inst = it.i; } }
      else { dep = G.parseDep(p.get('d')); inst = p.get('i'); }
    } catch { /* se informa abajo */ }
    if (!dep || !inst || !/^[\w-]{10,}$/.test(inst)) return message('link-off', 'secondary', 'Este enlace no es válido', 'Pedile el enlace correcto a quien administra tu institución.');
    try { S = JSON.parse(sessionStorage.getItem(key()) || 'null'); } catch { S = null; }
    try {
      if (S) { try { const r = await G.script(dep, { a: 'instMe', t: S.t }); S.me = r.me; S.inst = r.inst; return start(); } catch (err) { if (err.code !== 'auth') throw err; S = null; sessionStorage.removeItem(key()); } }
      const pub = await G.script(dep, { a: 'instPublic', i: inst });
      viewLogin(pub.name);
    } catch (err) { message('alert-triangle', 'danger', 'No pudimos abrir el espacio', /desconocida/i.test(err.message) ? 'La institución tiene que actualizar su conector de Gestionado.' : err.message); }
  }
  window.addEventListener('hashchange', route);
  G.sideToggle();
  boot();
})();
