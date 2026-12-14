// Panel: la institución del organizador (datos y enlace, miembros y roles, módulos).
(function () {
  'use strict';
  const G = window.G, e = G.esc, $ = G.$, $$ = G.$$, D = G.drive;
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const slugify = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  // Qué puede hacer cada rol (lo hace cumplir el conector; esto es solo la explicación).
  const PERMS = [
    ['Inventario', 'Consultar elementos, fotos y ubicación', 1, 1, 1], ['Inventario', 'Agregar, editar y dar de baja elementos', 0, 1, 1], ['Inventario', 'Categorías, altas y bajas, importar', 0, 1, 1],
    ['Solicitudes', 'Pedir materiales para una práctica', 1, 1, 1], ['Solicitudes', 'Ver las solicitudes de todos y marcarlas como preparadas', 0, 1, 1],
    ['Bitácora', 'Ver y registrar tareas del laboratorio', 0, 1, 1], ['Alcance', 'Todos los laboratorios, sin asignarlos uno por uno', 0, 0, 1],
  ];

  G.instViews = (P) => {
    const { view, page, header, busy, setFlash, go, dep } = P;
    const crumb = '<a href="#/i" class="text-reset">Institución</a>';

    function viewCreate() {
      view.innerHTML = page(header('Institución', 'Creá tu institución'), `<div class="row row-cards"><div class="col-lg-7"><form class="card" id="inst-new"><div class="card-body">
        <p>Una institución es un espacio compartido con tu equipo: cada persona entra con su cuenta de Google y ve solo lo que su rol le permite. Sirve para <strong>inventariar los laboratorios</strong>, recibir <strong>solicitudes de práctica</strong> y llevar la <strong>bitácora</strong>.</p>
        <div class="mb-3"><label class="form-label required" for="iname">Nombre de la institución</label><input class="form-control" id="iname" maxlength="80" placeholder="Colegio HCA" required></div>
        <div class="mb-3"><label class="form-label required" for="ilabs">Laboratorios o espacios</label><input class="form-control" id="ilabs" placeholder="STEM, Bio-Química" required>
          <div class="form-hint">Separalos con comas. Después podés agregar más.</div></div>
        <div id="inst-err"></div></div><div class="card-footer text-end"><button class="btn btn-primary">Crear institución</button></div></form></div>
        <div class="col-lg-5"><div class="card"><div class="card-body"><h3 class="card-title">Cómo se guarda</h3><p class="mb-0 text-secondary">Se crea una hoja de cálculo en tu Drive, dentro de «${e(G.cfg.ROOT_FOLDER)}/Institución». Ahí quedan los miembros, el inventario, las solicitudes y la bitácora, cada uno en su pestaña. Nadie más necesita acceso a tu Drive.</p></div></div></div></div>`);
      $('#inst-new').onsubmit = async (ev) => {
        ev.preventDefault();
        const name = $('#iname').value.trim(), labs = [...new Set($('#ilabs').value.split(',').map((x) => x.trim()).filter(Boolean))];
        if (!name || !labs.length) { $('#inst-err').innerHTML = '<div class="text-danger">Completá el nombre y al menos un laboratorio.</div>'; return; }
        busy(ev.submitter, true);
        await D.createInst(name, labs); setFlash('success', 'Institución creada. Ahora agregá a las personas de tu equipo.'); go('#/i/miembros');
      };
      $('.col-lg-5', view).insertAdjacentHTML('beforeend', `<div class="mt-3">${importCard(null)}</div>`); bindImport(null);
    }

    // ---------- Datos y enlace ----------
    async function viewData(inst) {
      const d = await dep(), m = inst.meta;
      const [ping, dir] = await Promise.all([d ? G.script(d, { a: 'ping' }).catch(() => null) : null, fetch('../instituciones.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({}))]);
      const old = d && (!ping || Number(ping.gestionado) < G.CONNECTOR);
      const long = d ? G.spaceUrl(d, inst.id) : '', reg = m.slug && dir[m.slug], active = !!(reg && reg.d === d && reg.i === inst.id);
      const url = active ? new URL('../' + m.slug, location.href).href : long;
      const ficha = d && m.slug ? `"${m.slug}": { "d": "${d}", "i": "${inst.id}", "nombre": ${JSON.stringify(m.name)} }` : '';
      view.innerHTML = page(header('Institución', e(m.name)), `<div class="row row-cards"><div class="col-lg-7">
        <form class="card" id="inst-form"><div class="card-header"><h3 class="card-title">Datos</h3></div><div class="card-body">
          <div class="mb-3"><label class="form-label required" for="iname">Nombre</label><input class="form-control" id="iname" maxlength="80" value="${e(m.name)}" required></div>
          <label class="form-label">Laboratorios o espacios</label><div id="labs"></div>
          <div class="input-group mt-2"><input class="form-control" id="lab-new" placeholder="Nombre del laboratorio nuevo" maxlength="60" aria-label="Laboratorio nuevo"><button type="button" class="btn" id="lab-add"><i class="ti ti-plus me-1"></i>Agregar</button></div>
          <div class="form-hint">Si quitás un laboratorio, sus datos no se borran de la hoja: solo deja de mostrarse.</div>
          <div class="mt-3"><label class="form-label" for="islug">Dirección personalizada</label><div class="input-group"><span class="input-group-text">${e(new URL('../', location.href).host)}/</span><input class="form-control" id="islug" maxlength="40" value="${e(m.slug || '')}" placeholder="hca"></div>
            <div class="form-hint">Solo letras, números y guiones. Queda activa cuando se registra en el sitio (ver «Enlace para tu equipo»).</div></div>
          <div id="inst-err" class="mt-2"></div></div><div class="card-footer text-end"><button class="btn btn-primary">Guardar</button></div></form></div>
        <div class="col-lg-5"><div class="card"><div class="card-header"><h3 class="card-title">Enlace para tu equipo</h3></div><div class="card-body">
          ${!d ? '<div class="alert alert-warning mb-0">Para que tu equipo pueda entrar falta instalar el conector. <a href="#/conector">Instalarlo ahora</a>.</div>'
    : `${old ? '<div class="alert alert-warning">Tu conector es de una versión anterior y todavía no sabe de instituciones. <a href="#/conector">Actualizalo</a> (son tres pasos) y volvé.</div>' : ''}
          <p>Compartí esta dirección con las personas habilitadas. Entran con su cuenta de Google; quien no esté en la lista de miembros no pasa.</p>
          <div class="input-group mb-3"><input class="form-control" id="space-url" value="${e(url)}" readonly aria-label="Enlace del espacio"><button class="btn" id="space-copy" type="button"><i class="ti ti-copy me-1"></i>Copiar</button><a class="btn" href="${e(url)}" target="_blank" rel="noopener"><i class="ti ti-external-link me-1"></i>Abrir</a></div>
          <div class="qr-thumb d-inline-block mb-3">${G.qrSvg(url)}</div>
          <p class="mb-1">Cada sistema tiene además su enlace directo:</p><ul class="list-unstyled mb-3">${Object.entries(G.SYSTEMS).map(([k, x]) => { const u = active ? new URL('../' + m.slug + '/' + x.path, location.href).href : G.spaceUrl(d, inst.id, k);
            return `<li class="mb-1"><i class="ti ti-${x.icon} me-1"></i>${x.label}: <a href="${e(u)}" target="_blank" rel="noopener" data-syslink="${k}" class="text-break">${e(active ? u.replace(/^https?:\/\//, '') : 'abrir')}</a></li>`; }).join('')}</ul>
          ${!m.slug ? '<p class="text-secondary mb-0">¿Querés una dirección corta con el nombre de tu institución? Escribila en «Dirección personalizada» y guardá.</p>'
      : active ? `<p class="mb-0"><span class="badge bg-green-lt">Activa</span> La dirección <strong>${e(new URL('../' + m.slug, location.href).host)}/${e(m.slug)}</strong> ya funciona.</p>`
        : `<p><span class="badge bg-secondary-lt">Pendiente</span> La dirección corta <strong>/${e(m.slug)}</strong> ${reg ? 'está registrada con otros datos' : 'todavía no está registrada'}. Para activarla hay que agregar esta línea al archivo <code>instituciones.json</code> del sitio${reg ? ' (reemplazando la anterior)' : ''}; mientras tanto, usá el enlace largo de arriba.</p>
          <textarea class="form-control font-monospace small" id="ficha" rows="3" readonly>${e(ficha)}</textarea><button class="btn btn-sm mt-2" id="ficha-copy" type="button"><i class="ti ti-copy me-1"></i>Copiar línea</button>`}`}
        </div></div></div></div>`);
      let labs = m.labs.slice();
      const drawLabs = () => { $('#labs').innerHTML = labs.map((l, i) => `<span class="badge bg-primary-lt me-1 mb-1 fs-5">${e(l)}<button type="button" class="btn-close ms-2" data-lab="${i}" aria-label="Quitar ${e(l)}"></button></span>`).join('') || '<span class="text-secondary">Sin laboratorios.</span>'; };
      drawLabs();
      $('#labs').onclick = (ev) => { const b = ev.target.closest('[data-lab]'); if (b) { labs.splice(Number(b.dataset.lab), 1); drawLabs(); } };
      const addLab = () => { const v = $('#lab-new').value.trim().replace(/,/g, ' '); if (v && !labs.includes(v)) labs.push(v); $('#lab-new').value = ''; drawLabs(); };
      $('#lab-add').onclick = addLab;
      $('#lab-new').onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addLab(); } };
      const copy = (btn, text) => { if (btn) btn.onclick = async () => { try { await navigator.clipboard.writeText(text); } catch { /* sin portapapeles */ } btn.innerHTML = '<i class="ti ti-check me-1"></i>Copiado'; }; };
      copy($('#space-copy'), url); copy($('#ficha-copy'), ficha);
      $('#inst-form').onsubmit = async (ev) => {
        ev.preventDefault(); addLab();
        const name = $('#iname').value.trim(), slug = slugify($('#islug').value), err = $('#inst-err');
        if (!labs.length) { err.innerHTML = '<div class="text-danger">Dejá al menos un laboratorio.</div>'; return; }
        if (G.RESERVED.includes(slug)) { err.innerHTML = '<div class="text-danger">Esa dirección está reservada por el sitio. Elegí otra.</div>'; return; }
        busy(ev.submitter, true);
        await D.saveInst(inst.id, { ...m, name, slug, labs }); setFlash('success', 'Datos guardados.'); go('#/i');
      };
    }

    // ---------- Miembros y roles ----------
    function viewMembers(inst) {
      const labs = inst.meta.labs, me = (G.auth.user && G.auth.user.emailAddress) || '';
      let members = inst.members.map((x) => ({ ...x, labs: x.labs.filter((l) => labs.includes(l)) }));
      view.innerHTML = page(header(crumb, 'Miembros y roles'), `<div class="row row-cards"><div class="col-12"><form class="card" id="mem-form">
        <div class="card-header"><h3 class="card-title">Personas habilitadas</h3></div>
        <div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Correo de Google</th><th>Nombre</th><th>Rol</th><th>Laboratorios</th><th class="w-1"></th></tr></thead><tbody id="mem-rows"></tbody></table></div>
        <div class="card-body border-top"><div class="row g-2 align-items-end">
          <div class="col-md-4"><label class="form-label" for="m-email">Correo</label><input class="form-control" id="m-email" type="email" placeholder="persona@institucion.edu.uy" autocomplete="off"></div>
          <div class="col-md-3"><label class="form-label" for="m-name">Nombre</label><input class="form-control" id="m-name" maxlength="80" autocomplete="off"></div>
          <div class="col-md-3"><label class="form-label" for="m-role">Rol</label><select class="form-select" id="m-role">${Object.keys(G.ROLES).map((r) => `<option>${r}</option>`).join('')}</select></div>
          <div class="col-md-2"><button type="button" class="btn w-100" id="m-add"><i class="ti ti-user-plus me-1"></i>Agregar</button></div></div>
          <div class="form-hint mt-2">Tiene que ser el correo con el que la persona entra a Google. Vos (${e(me)}) administrás siempre, sin estar en la lista.</div><div id="mem-err" class="mt-2"></div></div>
        <div class="card-footer d-flex align-items-center"><span class="text-secondary small me-auto" id="mem-state"></span><button class="btn btn-primary" id="mem-save">Guardar cambios</button></div></form></div>
        <div class="col-12"><div class="card"><div class="card-header"><h3 class="card-title">Qué puede hacer cada rol</h3></div>
          <div class="table-responsive"><table class="table card-table perm-table"><thead><tr><th>Permiso</th>${Object.keys(G.ROLES).map((r) => `<th>${r}</th>`).join('')}</tr></thead><tbody>
          ${PERMS.map(([mod, text, ...on]) => `<tr><td><span class="text-secondary small">${mod}</span><br>${text}</td>${on.map((x) => `<td>${x ? '<i class="ti ti-check text-success" aria-label="Sí"></i>' : '<span class="text-secondary" aria-label="No">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
          <div class="card-body border-top"><div class="row">${Object.entries(G.ROLES).map(([r, t]) => `<div class="col-md-4"><strong>${r}</strong><div class="text-secondary small">${t}</div></div>`).join('')}</div></div></div></div></div>`);
      let dirty = false;
      const state = () => { $('#mem-state').textContent = dirty ? 'Hay cambios sin guardar.' : `${members.length} ${members.length === 1 ? 'persona habilitada' : 'personas habilitadas'}.`; };
      const draw = () => {
        $('#mem-rows').innerHTML = members.map((x, i) => `<tr data-i="${i}"><td class="font-monospace small">${e(x.email)}</td>
          <td><input class="form-control form-control-sm" data-k="name" value="${e(x.name)}" maxlength="80" aria-label="Nombre de ${e(x.email)}"></td>
          <td><select class="form-select form-select-sm" data-k="role" aria-label="Rol de ${e(x.email)}">${Object.keys(G.ROLES).map((r) => `<option ${r === x.role ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
          <td>${x.role === 'Admin' ? '<span class="text-secondary">Todos</span>' : `<div class="lab-checks">${labs.map((l) => `<label class="form-check mb-0"><input class="form-check-input" type="checkbox" data-labc="${e(l)}" ${x.labs.includes(l) ? 'checked' : ''}><span class="form-check-label">${e(l)}</span></label>`).join('')}</div>`}</td>
          <td><button type="button" class="btn btn-icon btn-sm" data-del aria-label="Quitar a ${e(x.email)}" title="Quitar"><i class="ti ti-trash"></i></button></td></tr>`).join('')
          || '<tr><td colspan="5" class="text-center text-secondary py-4">Todavía no agregaste a nadie.</td></tr>';
        state();
      };
      draw();
      const rows = $('#mem-rows');
      rows.addEventListener('input', (ev) => { const tr = ev.target.closest('tr[data-i]'); if (!tr || !ev.target.dataset.k || ev.target.dataset.k !== 'name') return; members[tr.dataset.i].name = ev.target.value; dirty = true; state(); });
      rows.addEventListener('change', (ev) => {
        const tr = ev.target.closest('tr[data-i]'); if (!tr) return; const x = members[tr.dataset.i];
        if (ev.target.dataset.k === 'role') { x.role = ev.target.value; dirty = true; draw(); }
        else if (ev.target.dataset.labc) { const l = ev.target.dataset.labc; x.labs = labs.filter((k) => (k === l ? ev.target.checked : x.labs.includes(k))); dirty = true; state(); }
      });
      rows.addEventListener('click', (ev) => { const b = ev.target.closest('[data-del]'); if (!b) return; members.splice(Number(b.closest('tr').dataset.i), 1); dirty = true; draw(); });
      const add = () => {
        const email = $('#m-email').value.trim().toLowerCase(), err = $('#mem-err'); err.innerHTML = '';
        if (!email) return true;
        if (!EMAIL.test(email)) { err.innerHTML = '<div class="text-danger">Ese correo no parece válido.</div>'; return false; }
        if (members.some((x) => x.email.toLowerCase() === email)) { err.innerHTML = '<div class="text-danger">Ese correo ya está en la lista.</div>'; return false; }
        members.push({ email, name: $('#m-name').value.trim(), role: $('#m-role').value, labs: labs.length === 1 ? labs.slice() : [] });
        $('#m-email').value = ''; $('#m-name').value = ''; dirty = true; draw(); return true;
      };
      $('#m-add').onclick = add;
      $('#m-email').onkeydown = $('#m-name').onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } };
      $('#mem-form').onsubmit = async (ev) => {
        ev.preventDefault(); if (!add()) return;
        const none = members.find((x) => x.role !== 'Admin' && !x.labs.length);
        if (none) { $('#mem-err').innerHTML = `<div class="text-danger">Elegí al menos un laboratorio para ${e(none.email)} (o quitalo de la lista).</div>`; return; }
        busy($('#mem-save'), true);
        await D.saveMembers(inst.id, members); setFlash('success', 'Miembros guardados. Los cambios rigen de inmediato.'); go('#/i/miembros');
      };
    }

    // ---------- Configuración en un archivo .json (exportar e importar) ----------
    const DATA = { // pestañas de datos y sus columnas (las mismas que usa el conector)
      'Inventario': ['ID', 'Laboratorio', 'Nombre', 'Cantidad', 'Estado', 'Categoría', 'Descripción', 'Ubicación', 'Foto', 'Bueno', 'Regular', 'Fuera de servicio'],
      'Movimientos': ['ID', 'Fecha', 'Laboratorio', 'Tipo', 'ID del elemento', 'Elemento', 'Cantidad', 'Motivo', 'Usuario'],
      'Solicitudes': ['ID', 'Fecha', 'Laboratorio', 'Práctica', 'Desde', 'Hasta', 'Días y horas', 'Materiales', 'Materiales adicionales', 'Docente', 'Correo', 'Estado', 'Observaciones', 'Preparada por', 'Foto'],
      'Bitácora': ['ID', 'Fecha', 'Laboratorio', 'Tipo', 'Tarea', 'Materiales', 'Responsable', 'Observaciones', 'Registrado por'],
    };
    async function exportJson(inst, withData) {
      const sheets = await D.instSheets(inst.id), read = async (n) => (sheets.includes(n) ? D.readSheet(inst.id, n) : []), m = inst.meta;
      const out = { gestionado: 'institucion', version: 1, exportado: new Date().toISOString(), nombre: m.name, direccion: m.slug || '', laboratorios: m.labs, modulos: m.modules,
        miembros: inst.members.map((x) => ({ correo: x.email, nombre: x.name, rol: x.role, laboratorios: x.labs })),
        categorias: (await read('Categorías')).slice(1).filter((r) => r[0] && r[1]).map((r) => ({ laboratorio: r[0], nombre: r[1] })) };
      if (withData) { out.datos = {}; for (const n of Object.keys(DATA)) { const rows = await read(n); out.datos[n] = rows.length ? rows : [DATA[n]]; } }
      G.download(`gestionado-${m.slug || slugify(m.name) || 'institucion'}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(out, null, 2), 'application/json');
    }
    // Lee y revisa el archivo: nada de lo que trae se usa sin validar.
    function readConfig(text) {
      let j; try { j = JSON.parse(text); } catch { throw new Error('El archivo no es un JSON válido.'); }
      if (!j || typeof j !== 'object' || j.gestionado !== 'institucion') throw new Error('Ese archivo no es una configuración de Gestionado.');
      const T = (v, n) => String(v == null ? '' : v).trim().slice(0, n), arr = (v) => (Array.isArray(v) ? v : []);
      const labs = [...new Set(arr(j.laboratorios).map((x) => T(x, 60).replace(/,/g, ' ')).filter(Boolean))].slice(0, 30);
      if (!labs.length) throw new Error('El archivo no tiene laboratorios.');
      const seen = new Set(), members = [];
      for (const x of arr(j.miembros)) { const email = T(x && x.correo, 200).toLowerCase(); if (!EMAIL.test(email) || seen.has(email)) continue; seen.add(email);
        members.push({ email, name: T(x.nombre, 80), role: G.ROLES[x.rol] ? x.rol : 'Docente', labs: labs.filter((l) => arr(x.laboratorios).map((k) => T(k, 60)).includes(l)) }); }
      const cats = []; for (const x of arr(j.categorias)) { const l = T(x && x.laboratorio, 60), n = T(x && x.nombre, 100); if (labs.includes(l) && n && !cats.some((c) => c[0] === l && c[1] === n)) cats.push([l, n]); }
      const mod = j.modulos && typeof j.modulos === 'object' ? j.modulos : {}, modules = {}; Object.keys(G.MODULES).forEach((k) => { modules[k] = k in mod ? Boolean(mod[k]) : true; });
      let data = null;
      if (j.datos && typeof j.datos === 'object') { data = {};
        for (const [n, head] of Object.entries(DATA)) { const rows = arr(j.datos[n]); if (!rows.length) continue;
          if (!Array.isArray(rows[0]) || head.some((h, i) => T(rows[0][i], 60) !== h)) throw new Error(`La pestaña «${n}» del archivo no tiene las columnas esperadas.`);
          data[n] = [head, ...rows.slice(1, 20001).filter(Array.isArray).map((r) => head.map((_, i) => T(r[i], 5000)))]; } }
      return { name: T(j.nombre, 80) || 'Institución', slug: slugify(j.direccion), labs, modules, members, cats, data };
    }
    async function applyConfig(inst, c, withData) {
      const id = inst ? inst.id : await D.createInst(c.name, c.labs), base = inst ? inst.meta : {};
      await D.saveInst(id, { ...base, type: 'inst', name: c.name, slug: c.slug && !G.RESERVED.includes(c.slug) ? c.slug : (base.slug || ''), labs: c.labs, modules: c.modules });
      await D.saveMembers(id, c.members);
      const sheets = await D.instSheets(id), put = async (n, rows) => { if (!sheets.includes(n)) { await D.addSheet(id, n); sheets.push(n); } await D.writeSheet(id, n, rows); };
      const cats = withData || !sheets.includes('Categorías') ? [] : (await D.readSheet(id, 'Categorías')).slice(1).filter((r) => r[0] && r[1]).map((r) => [r[0], r[1]]);
      c.cats.forEach((x) => { if (!cats.some((r) => r[0] === x[0] && r[1] === x[1])) cats.push(x); });
      if (cats.length || sheets.includes('Categorías')) await put('Categorías', [['Laboratorio', 'Nombre'], ...cats]);
      if (withData && c.data) for (const n of Object.keys(c.data)) await put(n, c.data[n]);
    }
    const importCard = (inst) => `<form class="card" id="json-import"><div class="card-header"><h3 class="card-title"><i class="ti ti-file-import me-1"></i>${inst ? 'Importar configuración' : '¿Ya tenés un archivo de configuración?'}</h3></div><div class="card-body">
      <p class="text-secondary">${inst ? 'Cargá un archivo <code>.json</code> exportado desde Gestionado (de esta u otra cuenta).' : 'Cargá el <code>.json</code> exportado desde Gestionado y la institución se arma sola, con sus laboratorios, módulos y miembros.'}</p>
      <input class="form-control" id="json-file" type="file" accept=".json,application/json" required><div id="json-info" class="mt-3"></div><div id="json-err" class="text-danger mt-2" role="alert"></div></div>
      <div class="card-footer text-end"><button class="btn btn-primary" id="json-go" disabled>Importar</button></div></form>`;
    function bindImport(inst) {
      let cfg = null; const info = $('#json-info'), err = $('#json-err'), btn = $('#json-go');
      $('#json-file').onchange = async (ev) => {
        cfg = null; btn.disabled = true; info.innerHTML = ''; err.textContent = ''; const file = ev.target.files[0]; if (!file) return;
        try { cfg = readConfig(await file.text()); } catch (x) { err.textContent = x.message; return; }
        const rows = cfg.data ? Object.entries(cfg.data).map(([n, r]) => `${n}: ${r.length - 1}`).join(' · ') : '';
        info.innerHTML = `<div class="field-row mb-0"><div class="fw-medium">${e(cfg.name)}</div><div class="text-secondary small">Laboratorios: ${cfg.labs.map(e).join(', ')}<br>${cfg.members.length} ${cfg.members.length === 1 ? 'miembro' : 'miembros'} · ${cfg.cats.length} ${cfg.cats.length === 1 ? 'categoría' : 'categorías'} · módulos: ${Object.keys(G.MODULES).filter((k) => cfg.modules[k]).map((k) => G.MODULES[k].label).join(', ') || 'ninguno'}</div>
          ${inst ? '<div class="alert alert-warning mt-2 mb-0">Reemplaza el nombre, los laboratorios, los módulos y la lista de miembros actuales. Las categorías que falten se agregan.</div>' : ''}
          ${cfg.data ? `<label class="form-check mt-2 mb-0"><input class="form-check-input" type="checkbox" id="json-data"><span class="form-check-label">${inst ? '<strong>Reemplazar también los datos</strong>' : 'Cargar también los datos'} que trae el archivo (${e(rows)})${inst ? '. Lo que hay ahora en esas pestañas se pierde.' : '.'}</span></label>` : ''}</div>`;
        btn.disabled = false;
      };
      $('#json-import').onsubmit = async (ev) => {
        ev.preventDefault(); if (!cfg) return; err.textContent = ''; busy(btn, true);
        try { await applyConfig(inst, cfg, Boolean($('#json-data') && $('#json-data').checked)); setFlash('success', 'Configuración importada.'); go('#/i'); }
        catch (x) { if (x.auth) throw x; busy(btn, false); err.textContent = 'No se pudo importar: ' + x.message; }
      };
    }

    // ---------- Migrar desde un sistema anterior ----------
    function viewMigrate(inst, d, old) {
      const KINDS = { inv: 'Inventario', cats: 'Categorías', movs: 'Altas y bajas', sols: 'Solicitudes', bits: 'Bitácora', users: 'Usuarios' };
      const flat = (s) => String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
      view.innerHTML = page(header(crumb, 'Exportar e importar'), `<div class="row row-cards mb-4"><div class="col-lg-6"><div class="card h-100"><div class="card-header"><h3 class="card-title"><i class="ti ti-file-export me-1"></i>Exportar configuración</h3></div><div class="card-body">
          <p class="text-secondary">Descargá un archivo <code>.json</code> con el nombre, los laboratorios, los módulos, los miembros con sus roles y las categorías. Sirve como copia y para llevar la misma configuración a otra cuenta.</p>
          <label class="form-check mb-0"><input class="form-check-input" type="checkbox" id="exp-data"><span class="form-check-label">Incluir también los datos: inventario, altas y bajas, solicitudes y bitácora.</span></label></div>
          <div class="card-footer text-end"><button class="btn btn-primary" id="exp-go" type="button"><i class="ti ti-download me-1"></i>Descargar .json</button></div></div></div>
        <div class="col-lg-6">${importCard(inst)}</div></div>
        <h3 class="mb-3">Traer desde un sistema anterior (hojas de cálculo)</h3><div class="row row-cards"><div class="col-lg-8">
        ${!d ? '<div class="alert alert-warning">Para migrar hace falta el conector. <a href="#/conector">Instalarlo ahora</a>.</div>' : old ? '<div class="alert alert-warning">Tu conector es de una versión anterior y todavía no sabe migrar. <a href="#/conector">Actualizalo</a> y volvé.</div>' : ''}
        <form class="card" id="mig-scan"><div class="card-header"><h3 class="card-title">1. Pegá los enlaces de tus hojas anteriores</h3></div><div class="card-body">
          <p>Abrí en Google Drive cada hoja de cálculo de tu sistema anterior, copiá la dirección de la barra del navegador y pegala acá, <strong>una por línea</strong> (por ejemplo: la de STEM, la de Bio-Química y la de la bitácora).</p>
          <textarea class="form-control font-monospace small" id="mig-urls" rows="4" placeholder="https://docs.google.com/spreadsheets/d/…" required></textarea>
          <div class="form-hint">Las hojas originales no se tocan: solo se leen y se copia su contenido a «${e(inst.meta.name)}».</div><div id="scan-err" class="text-danger mt-2" role="alert"></div></div>
          <div class="card-footer text-end"><button class="btn btn-primary" ${!d || old ? 'disabled' : ''}><i class="ti ti-search me-1"></i>Revisar</button></div></form>
        <form class="card mt-3 d-none" id="mig-run"><div class="card-header"><h3 class="card-title">2. Confirmá qué se trae</h3></div><div class="card-body"><div id="mig-list"></div>
          <datalist id="mig-labs">${inst.meta.labs.map((l) => `<option value="${e(l)}">`).join('')}</datalist>
          <label class="form-check mt-3"><input class="form-check-input" type="checkbox" id="mig-users" checked><span class="form-check-label">Traer también a las personas (correo, nombre, rol y laboratorios). <strong>Las contraseñas no se copian</strong>: ahora entran con Google.</span></label>
          <div id="run-err" class="text-danger mt-2" role="alert"></div></div>
          <div class="card-footer text-end"><button class="btn btn-primary"><i class="ti ti-database-import me-1"></i>Migrar ahora</button></div></form>
        <div id="mig-done" class="mt-3"></div></div>
        <div class="col-lg-4"><div class="card"><div class="card-body"><h3 class="card-title">Qué reconoce</h3>
          <p class="text-secondary">Pestañas con estos nombres: <strong>Inventario</strong>, <strong>Categorias</strong>, <strong>AltasBajas</strong>, <strong>Solicitudes</strong>, <strong>Bitacora</strong> y <strong>Usuarios</strong>, con las columnas de tu sistema anterior.</p>
          <ul class="text-secondary mb-0"><li>Se puede repetir sin duplicar: lo que ya se trajo se saltea.</li><li>Los elementos dados de baja no se traen.</li><li>Las fotos quedan apuntando a los archivos originales de tu Drive.</li>
          <li>Revisá después «Miembros y roles»: cada correo tiene que ser una cuenta de Google real.</li></ul></div></div></div></div>`);
      bindImport(inst);
      $('#exp-go').onclick = async (ev) => { busy(ev.currentTarget, true); try { await exportJson(inst, $('#exp-data').checked); } finally { busy($('#exp-go'), false); } };
      let sources = [];
      const ask = (body) => G.script(d, { ...body, token: G.auth.token() });
      $('#mig-scan').onsubmit = async (ev) => {
        ev.preventDefault(); const err = $('#scan-err'); err.textContent = '';
        const urls = [...new Set($('#mig-urls').value.split(/\s+/).map((x) => x.trim()).filter(Boolean))];
        if (!urls.length) return;
        busy(ev.submitter, true);
        try {
          sources = []; for (const url of urls) sources.push(await ask({ a: 'instScan', url }));
          $('#mig-list').innerHTML = sources.map((s, i) => { const kinds = Object.keys(s.found), guess = inst.meta.labs.find((l) => flat(s.name).includes(flat(l))) || '', needs = ['inv', 'cats', 'movs'].some((k) => k in s.found);
            return `<div class="field-row"><div class="fw-medium"><i class="ti ti-file-spreadsheet me-1"></i>${e(s.name)}</div>
              <div class="mt-1 mb-2">${kinds.length ? kinds.map((k) => `<span class="badge bg-primary-lt me-1">${KINDS[k]}: ${s.found[k]}</span>`).join('') : '<span class="text-danger">No encontramos pestañas conocidas en esta hoja.</span>'}</div>
              ${kinds.some((k) => k !== 'users') ? `<label class="form-label small ${needs ? 'required' : ''}" for="mig-lab-${i}">Laboratorio al que corresponde</label><input class="form-control" id="mig-lab-${i}" list="mig-labs" value="${e(guess)}" maxlength="60" ${needs ? 'required' : ''} placeholder="${needs ? 'STEM, Bio-Química…' : 'Solo si las filas no lo dicen'}">` : ''}</div>`; }).join('');
          $('#mig-run').classList.remove('d-none'); $('#mig-done').innerHTML = '';
        } catch (x) { err.textContent = x.message; }
        busy(ev.submitter, false);
      };
      $('#mig-run').onsubmit = async (ev) => {
        ev.preventDefault(); const err = $('#run-err'); err.textContent = ''; busy(ev.submitter, true);
        try {
          const r = await ask({ a: 'instImport', i: inst.id, members: $('#mig-users').checked, sources: sources.map((s, i) => ({ id: s.id, lab: ($('#mig-lab-' + i) || { value: '' }).value.trim() })) });
          const total = Object.values(r.count).reduce((a, b) => a + b, 0);
          $('#mig-run').classList.add('d-none');
          $('#mig-done').innerHTML = `<div class="card"><div class="card-status-top bg-success"></div><div class="card-body"><h3 class="card-title"><i class="ti ti-circle-check me-1"></i>${total ? 'Migración lista' : 'No había nada nuevo para traer'}</h3>
            <div class="row g-2 mb-3">${Object.entries(KINDS).map(([k, l]) => `<div class="col-6 col-md-4"><div class="h2 mb-0">${r.count[k]}</div><div class="text-secondary small">${k === 'users' ? 'Personas' : l}</div></div>`).join('')}</div>
            <p class="mb-3">Laboratorios: <strong>${r.labs.map(e).join(', ')}</strong>.</p>
            <div class="btn-list"><a class="btn btn-primary" href="#/i/miembros">Revisar miembros y roles</a><a class="btn" href="#/i">Ver el enlace para tu equipo</a></div></div></div>`;
        } catch (x) { err.textContent = x.message; }
        busy(ev.submitter, false);
      };
    }

    // ---------- Módulos ----------
    function viewModules(inst) {
      const m = inst.meta;
      view.innerHTML = page(header(crumb, 'Módulos'), `<p class="text-secondary">Elegí qué funciones ve tu equipo en el espacio de la institución. Apagar un módulo no borra sus datos.</p>
        <div class="row row-cards">${Object.entries(G.MODULES).map(([k, x]) => `<div class="col-md-4"><div class="card module-card h-100"><div class="card-body">
          <div class="d-flex align-items-center mb-2"><span class="avatar bg-primary-lt me-3"><i class="ti ti-${x.icon}"></i></span><h3 class="card-title mb-0 me-auto">${x.label}</h3>
            <label class="form-check form-switch mb-0"><input class="form-check-input" type="checkbox" role="switch" data-mod="${k}" ${m.modules[k] ? 'checked' : ''} aria-label="Habilitar ${x.label}"></label></div>
          <p class="text-secondary mb-0">${x.text}</p></div></div></div>`).join('')}</div><div id="mod-msg" class="mt-3 text-secondary small" aria-live="polite"></div>`);
      $$('[data-mod]').forEach((box) => { box.onchange = async () => {
        m.modules[box.dataset.mod] = box.checked; box.disabled = true;
        try { await D.saveInst(inst.id, m); $('#mod-msg').textContent = `${G.MODULES[box.dataset.mod].label}: ${box.checked ? 'habilitado' : 'deshabilitado'}. Guardado.`; }
        catch (err) { box.checked = !box.checked; m.modules[box.dataset.mod] = box.checked; $('#mod-msg').textContent = 'No se pudo guardar: ' + err.message; }
        box.disabled = false;
      }; });
    }

    return async (sub) => {
      const inst = await D.inst();
      if (!inst) return viewCreate();
      if (sub === 'miembros') return viewMembers(inst);
      if (sub === 'modulos') return viewModules(inst);
      if (sub === 'migrar') { const d = await dep(), ping = d ? await G.script(d, { a: 'ping' }).catch(() => null) : null; return viewMigrate(inst, d, !ping || Number(ping.gestionado) < G.CONNECTOR); }
      return viewData(inst);
    };
  };
})();
