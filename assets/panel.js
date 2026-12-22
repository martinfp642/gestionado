// Panel del organizador: aplicación de una sola página, sin servidor.
(function () {
  'use strict';
  const G = window.G, e = G.esc, $ = G.$, $$ = G.$$, D = G.drive, view = $('#view');
  let flash = null;
  const setFlash = (type, text) => { flash = { type, text }; };
  const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
  const loading = () => { view.innerHTML = '<div class="gst-loading"><div class="spinner-border text-secondary" role="status"><span class="visually-hidden">Cargando…</span></div></div>'; };
  const busy = (btn, on) => { if (btn) { btn.disabled = on; btn.classList.toggle('btn-loading', on); } };
  const header = (pre, title, actions = '') => `<div class="page-header d-print-none"><div class="container-xl"><div class="row g-2 align-items-center">
    <div class="col"><div class="page-pretitle">${pre}</div><h2 class="page-title">${title}</h2></div><div class="col-auto ms-auto btn-list">${actions}</div></div></div></div>`;
  const page = (head, body) => `${head}<div class="page-body"><div class="container-xl">${flashHtml()}${body}</div></div>`;
  function flashHtml() {
    if (!flash) return '';
    const f = flash; flash = null;
    return `<div class="alert alert-${f.type}" role="alert"><i class="ti ti-${f.type === 'success' ? 'circle-check' : 'alert-circle'} me-2"></i>${e(f.text)}</div>`;
  }
  const DEFAULTS = {
    form: () => ({ fields: [{ id: 'c1', label: 'Nombre y apellido', type: 'text', required: true, options: [] }] }),
    turnos: () => ({ dates: [], ranges: [{ from: '09:00', to: '12:00' }], slotMinutes: 15, capacity: 1, info: '', docs: [], links: [],
      fields: [{ id: 'c1', label: 'Nombre y apellido', type: 'text', required: true, options: [] }, { id: 'c2', label: 'Teléfono de contacto', type: 'tel', required: true, options: [] }] }),
    votacion: () => ({ question: '', options: [], allowBlank: true }),
  };
  // Plantilla del caso real: confirmación de inscripciones con agenda previa
  // (4 días, 9-12 y 14-17 h, franjas de 15 minutos, 2 cupos por franja = 192 turnos).
  const TEMPLATE = {
    title: 'Inscripciones a 7.º año',
    description: 'Elegí día y hora para confirmar la inscripción. La atención es únicamente con agenda previa.',
    config: {
      dates: ['2026-12-22', '2026-12-23', '2026-12-28', '2026-12-29'], ranges: [{ from: '09:00', to: '12:00' }, { from: '14:00', to: '17:00' }], slotMinutes: 15, capacity: 2,
      info: 'Si el estudiante quedó asignado a este liceo y la familia desea solicitar un cambio de centro, debe hacerlo a través del Formulario Único de Cambio de Centro de CODICEN, disponible en www.anep.edu.uy, del 14/12/2026 al 31/01/2027. En ese caso no corresponde confirmar la inscripción.',
      docs: ['Cédula de identidad o pasaporte vigente del estudiante.', 'Cédula de identidad o pasaporte vigente del adulto responsable.', 'Carné de aptitud física vigente.',
        'Informes psicológicos o psicopedagógicos, en caso de contar con ellos.', 'Si es posible, la Ficha Socioeducativa y la Ficha de Salud Estudiantil impresas y completas (también se pueden completar en el liceo).'],
      // Fichas en blanco publicadas con el sitio (carpeta plantillas/inscripciones)
      linkFiles: [['Ficha Socioeducativa', 'ficha-socioeducativa.pdf'], ['Ficha de Salud Estudiantil', 'ficha-de-salud-estudiantil.pdf']],
      linksNote: 'Si querés y podés, descargá estas dos fichas y traelas impresas y completas el día del turno. No es obligatorio, pero agiliza el trámite. Si no, las completás en el liceo.',
      links: [],
      fields: [['Nombre y apellido del estudiante', 'text', true], ['Cédula del estudiante', 'text', true], ['Nombre y apellido del adulto responsable', 'text', true],
        ['Teléfono de contacto', 'tel', true], ['Correo electrónico', 'email', false]].map(([label, type, required], i) => ({ id: 'c' + (i + 1), label, type, required, options: [] })),
    },
  };
  const closeModals = () => { $$('.modal-backdrop').forEach((b) => b.remove()); document.body.classList.remove('modal-open'); document.body.style.cssText = ''; };
  // Eliminación con doble verificación: marcar la casilla Y escribir el nombre exacto.
  const deleteModal = (id, what, name, consequences) => `<div class="modal modal-blur fade" id="${id}" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><form class="modal-content" data-delete="${e(name)}">
    <div class="modal-status bg-danger"></div><div class="modal-header"><h5 class="modal-title">Eliminar ${what}</h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
    <div class="modal-body"><p>Vas a eliminar <strong>${e(name)}</strong>.</p><ul>${consequences.map((c) => `<li>${c}</li>`).join('')}</ul>
      <label class="form-check mb-3"><input class="form-check-input" type="checkbox" data-ack><span class="form-check-label"><strong>Paso 1.</strong> Entiendo lo que va a pasar y quiero eliminarlo.</span></label>
      <label class="form-label"><strong>Paso 2.</strong> Para confirmar, escribí el nombre exacto: <span class="font-monospace">${e(name)}</span></label>
      <input class="form-control" data-typed autocomplete="off" aria-label="Nombre para confirmar"></div>
    <div class="modal-footer"><button type="button" class="btn btn-link link-secondary me-auto" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-danger" disabled><i class="ti ti-trash me-1"></i>Eliminar</button></div></form></div></div>`;
  // ---------- Bloques que se mueven (arrastrando o con las flechas) ----------
  const blockHtml = (id, n, title, sub, total) => `<div class="block" data-block="${e(id)}"><span class="block-grip" title="Arrastrar" aria-hidden="true"><i class="ti ti-grip-vertical"></i></span>
    <span class="block-n">${n}</span><div class="block-text"><div class="fw-medium text-truncate">${title}</div>${sub ? `<div class="small text-secondary text-truncate">${sub}</div>` : ''}</div>
    <button type="button" class="btn btn-icon btn-sm" data-move="-1" aria-label="Subir «${title}»" title="Subir" ${n === 1 ? 'disabled' : ''}><i class="ti ti-arrow-up"></i></button>
    <button type="button" class="btn btn-icon btn-sm" data-move="1" aria-label="Bajar «${title}»" title="Bajar" ${n === total ? 'disabled' : ''}><i class="ti ti-arrow-down"></i></button></div>`;
  // onOrder recibe los identificadores en su nuevo orden y, si se usó una flecha, cuál conservar enfocada.
  function sortable(box, onOrder) {
    const ids = () => $$('[data-block]', box).map((x) => x.dataset.block);
    box.addEventListener('pointerdown', (ev) => {
      const blk = ev.target.closest('[data-block]'); if (!blk || ev.target.closest('button') || ev.button > 0) return;
      if (ev.pointerType !== 'mouse' && !ev.target.closest('.block-grip')) return;
      ev.preventDefault(); blk.classList.add('dragging'); try { box.setPointerCapture(ev.pointerId); } catch { /* sin captura */ }
      const move = (mv) => {
        const others = $$('[data-block]', box).filter((x) => x !== blk);
        const next = others.find((x) => { const r = x.getBoundingClientRect(); return mv.clientY < r.top + r.height / 2; });
        if (next) { if (blk.nextElementSibling !== next) box.insertBefore(blk, next); } else if (others.length && others[others.length - 1].nextElementSibling !== blk) others[others.length - 1].after(blk);
      };
      const end = () => { ['pointermove', 'pointerup', 'pointercancel'].forEach((t, i) => box.removeEventListener(t, i ? end : move)); blk.classList.remove('dragging'); onOrder(ids()); };
      box.addEventListener('pointermove', move); box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    });
    box.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-move]'); if (!b) return;
      const list = ids(), i = list.indexOf(b.closest('[data-block]').dataset.block), j = i + Number(b.dataset.move); if (j < 0 || j >= list.length) return;
      const id = list[i]; [list[i], list[j]] = [list[j], list[i]]; onOrder(list);
      const again = $$('[data-block]', box).find((x) => x.dataset.block === id); if (again) (($(`[data-move="${b.dataset.move}"]:not(:disabled)`, again)) || $('[data-move]:not(:disabled)', again)).focus();
    });
  }

  function bindDelete(onDelete) {
    $$('form[data-delete]').forEach((form) => {
      const ack = $('[data-ack]', form), typed = $('[data-typed]', form), btn = $('.btn-danger', form);
      const check = () => { btn.disabled = !(ack.checked && typed.value.trim() === form.dataset.delete.trim()); };
      ack.onchange = check; typed.oninput = check;
      form.onsubmit = async (ev) => { ev.preventDefault(); if (btn.disabled) return; busy(btn, true); await onDelete(); closeModals(); };
    });
  }
  const dep = async () => (await D.root()).settings.dep || null;
  const typeIcon = (type) => `<span class="avatar bg-primary-lt"><i class="ti ti-${G.TYPE_META[type].icon}"></i></span>`;
  const badge = (status) => `<span class="badge bg-${G.STATUS[status].color}-lt">${G.STATUS[status].label}</span>`;

  // ---------- Acceso ----------
  const NAV = [[null, null, 'Formularios y turnos'], ['', 'folders', 'Proyectos'], [null, null, 'Sistemas'], ['@lab'], ['@inv'], [null, null, 'Secretaría'], ['>../secretaria/horarios/', 'calendar-time', 'Horarios'], ['>../secretaria/ape/', 'calendar-time', 'Calendario de APE'], ['>../secretaria/firmas/', 'signature', 'Firmas de correo'],
    [null, null, 'Institución'], ['i', 'building', 'Datos y enlaces'], ['i/miembros', 'users', 'Miembros y roles'], ['i/modulos', 'apps', 'Módulos'], ['i/migrar', 'file-import', 'Exportar e importar'], [null, null, 'Cuenta'], ['conector', 'plug', 'Conector']];
  // Los sistemas se abren aparte (pestaña nueva). Hasta que haya institución y conector, llevan a configurarlos.
  let space = null, spaceAsked = false, its = null;
  async function loadIt() { if (its || !G.auth.user) return; its = await G.itSpaces(G.auth.user.emailAddress); if (its.length) renderNav(); }
  async function loadSpace() { try { const [d, id] = await Promise.all([dep(), D.instId()]); space = d && id ? { d, id } : null; } catch { space = null; } renderNav(); }
  function renderNav() {
    const here = location.hash.replace(/^#\/?/, '').replace(/\/$/, ''), top = here.split('/')[0];
    const active = (path) => (path === here || (path === '' && ['p', 'm'].includes(top)));
    const sysLink = (k) => { const x = G.SYSTEMS[k]; return `<li class="nav-item"><a class="nav-link" data-sys="${k}" href="${space ? e(G.spaceUrl(space.d, space.id, k)) : '#/i'}" ${space ? 'target="_blank" rel="noopener"' : ''} title="${space ? 'Se abre en una pestaña nueva' : 'Primero creá la institución e instalá el conector'}">
      <span class="nav-link-icon"><i class="ti ti-${x.icon}"></i></span><span class="nav-link-title">${x.label}</span><i class="ti ti-external-link ms-auto text-secondary small"></i></a></li>`; };
    $('#side-nav').innerHTML = NAV.map(([path, icon, label]) => (path == null ? `<li class="nav-section">${label}</li>` : path.charAt(0) === '@' ? sysLink(path.slice(1))
      : path.charAt(0) === '>' ? `<li class="nav-item"><a class="nav-link" href="${path.slice(1)}" target="_blank" rel="noopener" title="Se abre en una pestaña nueva"><span class="nav-link-icon"><i class="ti ti-${icon}"></i></span><span class="nav-link-title">${label}</span><i class="ti ti-external-link ms-auto text-secondary small"></i></a></li>`
      : `<li class="nav-item"><a class="nav-link ${active(path) ? 'active' : ''}" href="#/${path}" ${active(path) ? 'aria-current="page"' : ''}><span class="nav-link-icon"><i class="ti ti-${icon}"></i></span><span class="nav-link-title">${label}</span></a></li>`)).join('');
    const sec = [...$$('#side-nav .nav-section')].find((x) => x.textContent === 'Secretaría');
    if (sec && its) sec.insertAdjacentHTML('beforebegin', its.map((x) => `<li class="nav-item"><a class="nav-link" data-it="${e(x.slug)}" href="${e(x.url)}" target="_blank" rel="noopener" title="Inventarios, entregas y red. Se abre en una pestaña nueva"><span class="nav-link-icon"><i class="ti ti-device-desktop"></i></span><span class="nav-link-title">IT · ${e(x.name)}</span><i class="ti ti-external-link ms-auto text-secondary small"></i></a></li>`).join(''));
    $('#side-menu').classList.remove('show'); loadIt();
  }
  function renderUser() {
    const u = G.auth.user, on = G.auth.connected();
    document.body.classList.toggle('anon', !on);
    $$('.user-box').forEach((box) => { box.innerHTML = !on ? '' : `<div class="nav-item dropdown"><a href="#" class="nav-link d-flex lh-1 p-0" data-bs-toggle="dropdown" aria-label="Menú de usuario">
      <span class="avatar avatar-sm bg-primary-lt">${e(((u && u.displayName) || '?').charAt(0).toUpperCase())}</span>
      <div class="d-none d-md-block ps-2"><div>${e((u && u.displayName) || '')}</div><div class="mt-1 small text-secondary">${e((u && u.emailAddress) || '')}</div></div></a>
      <div class="dropdown-menu dropdown-menu-end"><a class="dropdown-item" href="#/conector"><i class="ti ti-plug me-2"></i>Conector</a>
      <button class="dropdown-item sign-out"><i class="ti ti-logout me-2"></i>Cerrar sesión</button></div></div>`; });
    $$('.sign-out').forEach((out) => { out.onclick = () => { G.auth.signOut(); renderUser(); route(); }; });
  }
  function viewLogin(failed) {
    view.innerHTML = `<div class="container container-tight py-5"><div class="card card-md"><div class="card-body text-center py-5">
      <h1 class="h1 mb-2">Iniciar sesión</h1>
      <p class="text-secondary">Entrá con tu cuenta de Google. Gestionado guarda tus proyectos en tu propio Drive, dentro de la carpeta «${e(G.cfg.ROOT_FOLDER)}».</p>
      ${!G.auth.configured() ? '<div class="alert alert-warning text-start">Falta configurar el <strong>ID de cliente de Google</strong> en <code>assets/config.js</code>. Los pasos están en el archivo README.</div>' : ''}
      ${failed ? '<div class="alert alert-danger text-start">No pudimos iniciar sesión. Si se abrió una ventana de Google, completá el ingreso y aceptá el permiso.</div>' : ''}
      <button class="btn btn-primary btn-lg" id="login" ${G.auth.configured() ? '' : 'disabled'}><i class="ti ti-brand-google me-2"></i>Iniciar sesión con Google</button>
      <p class="text-secondary small mt-3 mb-0">Solo pedimos acceso a los archivos que crea Gestionado. No podemos ver el resto de tu Drive.</p>
    </div></div></div>`;
    $('#login').onclick = async (ev) => { busy(ev.currentTarget, true); const ok = await G.auth.connect(true); renderUser(); if (ok) route(); else viewLogin(true); };
  }

  // ---------- Panel general ----------
  async function viewDashboard() {
    const [projects, modules, d] = await Promise.all([D.projects(), D.modules(), dep()]);
    const open = modules.filter((m) => m.appProperties.status === 'open').length;
    const byProject = (id) => modules.filter((m) => (m.parents || []).includes(id)).length;
    const names = Object.fromEntries(projects.map((p) => [p.id, p.name]));
    view.innerHTML = page(header('Panel', `Hola, ${e(((G.auth.user && G.auth.user.displayName) || '').split(' ')[0])}`,
      `<a href="${D.folderUrl((await D.root()).id)}" target="_blank" rel="noopener" class="btn"><i class="ti ti-brand-google-drive me-1"></i>${e(G.cfg.ROOT_FOLDER)}</a>
       <button class="btn btn-primary" data-bs-toggle="modal" data-bs-target="#new-project"><i class="ti ti-plus me-1"></i>Nuevo proyecto</button>`), `
      ${d ? '' : `<div class="alert alert-info d-flex align-items-center"><i class="ti ti-plug fs-2 me-3"></i><div class="flex-fill"><strong>Falta instalar el conector.</strong> Es un paso único de unos minutos y permite que otras personas completen tus formularios, turnos y votaciones.</div><a class="btn btn-primary ms-3" href="#/conector">Instalar</a></div>`}
      <div class="row row-cards mb-3">${[['folders', 'Proyectos', projects.length], ['apps', 'Herramientas creadas', modules.length], ['world', 'Publicadas ahora', open], ['plug', 'Conector', d ? 'Activo' : 'Pendiente']]
        .map(([icon, label, n]) => `<div class="col-sm-6 col-lg-3"><div class="card card-sm"><div class="card-body"><div class="row align-items-center"><div class="col-auto"><span class="avatar bg-primary-lt"><i class="ti ti-${icon} fs-2"></i></span></div>
          <div class="col"><div class="h1 mb-0">${e(n)}</div><div class="text-secondary">${label}</div></div></div></div></div></div>`).join('')}</div>
      <div class="row row-cards"><div class="col-lg-7"><h3 class="mb-3">Tus proyectos</h3>
        ${projects.length ? '' : `<div class="card"><div class="empty"><div class="empty-icon"><i class="ti ti-folder-plus fs-1"></i></div><p class="empty-title">Creá tu primer proyecto</p>
          <p class="empty-subtitle text-secondary">Cada proyecto tiene su propia carpeta dentro de «${e(G.cfg.ROOT_FOLDER)}» en tu Drive.</p>
          <div class="empty-action"><button class="btn btn-primary" data-bs-toggle="modal" data-bs-target="#new-project"><i class="ti ti-plus me-1"></i>Nuevo proyecto</button></div></div></div>`}
        <div class="row row-cards">${projects.map((p) => `<div class="col-sm-6"><a class="card card-link h-100" href="#/p/${p.id}"><div class="card-body">
          <div class="d-flex align-items-center mb-2"><span class="avatar bg-primary-lt me-3"><i class="ti ti-folder fs-2"></i></span><div class="text-truncate"><div class="fw-bold text-truncate">${e(p.name)}</div>
          <div class="text-secondary small text-truncate">${e(p.description || 'Sin descripción')}</div></div></div><div class="text-secondary small"><i class="ti ti-apps me-1"></i>${byProject(p.id)} herramientas</div></div></a></div>`).join('')}</div></div>
      <div class="col-lg-5"><h3 class="mb-3">Herramientas recientes</h3><div class="card"><div class="list-group list-group-flush">
        ${modules.length ? '' : '<div class="list-group-item text-secondary">Acá vas a ver tus formularios, agendas y votaciones.</div>'}
        ${modules.slice(0, 6).map((m) => `<a class="list-group-item list-group-item-action d-flex align-items-center" href="#/m/${m.id}">${typeIcon(m.appProperties.type)}
          <div class="flex-fill text-truncate ms-3"><div class="fw-medium text-truncate">${e(m.name)}</div><div class="text-secondary small">${G.TYPE_META[m.appProperties.type].label} · ${e(names[(m.parents || [])[0]] || '')}</div></div>${badge(m.appProperties.status)}</a>`).join('')}
      </div></div></div></div>
      <div class="modal modal-blur fade" id="new-project" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><form class="modal-content" id="project-form">
        <div class="modal-header"><h5 class="modal-title">Nuevo proyecto</h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
        <div class="modal-body"><div class="mb-3"><label class="form-label required" for="pname">Nombre</label><input class="form-control" id="pname" name="name" maxlength="100" placeholder="Ej.: Inscripciones 2027" required>
          <div class="form-hint">Se crea una carpeta con este nombre en tu Drive.</div></div>
          <div><label class="form-label" for="pdesc">Descripción (opcional)</label><input class="form-control" id="pdesc" name="description" maxlength="500"></div></div>
        <div class="modal-footer"><button type="button" class="btn btn-link link-secondary me-auto" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-primary">Crear proyecto</button></div></form></div></div>`);
    $('#project-form').onsubmit = async (ev) => {
      ev.preventDefault(); busy(ev.submitter, true);
      const fd = new FormData(ev.target), p = await D.createProject(String(fd.get('name')).trim(), String(fd.get('description')).trim());
      closeModals();
      go('#/p/' + p.id);
    };
  }

  // ---------- Proyecto ----------
  async function viewProject(id) {
    const [project, modules] = await Promise.all([D.project(id), D.modules(id)]);
    view.innerHTML = page(header('<a href="#/" class="text-reset">Proyectos</a>', e(project.name),
      `<a href="${D.folderUrl(id)}" target="_blank" rel="noopener" class="btn"><i class="ti ti-brand-google-drive me-1"></i>Carpeta en Drive</a>
       <button class="btn" data-bs-toggle="modal" data-bs-target="#edit-project"><i class="ti ti-pencil me-1"></i>Editar</button>
       <button class="btn btn-outline-danger" data-bs-toggle="modal" data-bs-target="#delete-project"><i class="ti ti-trash me-1"></i>Eliminar</button>`), `
      ${project.description ? `<p class="text-secondary">${e(project.description)}</p>` : ''}
      <h3 class="mb-3">Agregar una herramienta</h3><div class="row row-cards mb-4">
      ${Object.entries(G.TYPE_META).map(([type, meta]) => `<div class="col-sm-6 col-lg-3"><form class="card h-100" data-new="${type}"><div class="card-body d-flex flex-column">
        <div class="d-flex align-items-center mb-3"><span class="avatar bg-primary-lt me-2"><i class="ti ti-${meta.icon} fs-2"></i></span><span class="fw-bold">${meta.label}</span></div>
        <input class="form-control mb-2" name="title" maxlength="150" placeholder="Título" aria-label="Título de ${meta.label}" required>
        <button class="btn btn-outline-primary mt-auto"><i class="ti ti-plus me-1"></i>Crear</button></div></form></div>`).join('')}
      <div class="col-sm-6 col-lg-3"><form class="card h-100 bg-primary-lt" data-new="template"><div class="card-body d-flex flex-column">
        <div class="d-flex align-items-center mb-2"><span class="avatar bg-primary text-primary-fg me-2"><i class="ti ti-template fs-2"></i></span><span class="fw-bold text-body">Plantilla: inscripciones</span></div>
        <p class="small text-body mb-3">Agenda lista para confirmar inscripciones: 4 días, mañana y tarde, franjas de 15 minutos con 2 cupos (192 turnos).</p>
        <button class="btn btn-primary mt-auto"><i class="ti ti-wand me-1"></i>Usar plantilla</button></div></form></div></div>
      <h3 class="mb-3">Herramientas del proyecto</h3><div class="card">
      ${modules.length ? `<div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Herramienta</th><th>Estado</th><th class="w-1"></th></tr></thead><tbody>
        ${modules.map((m) => `<tr><td><a href="#/m/${m.id}" class="d-flex align-items-center text-reset">${typeIcon(m.appProperties.type)}<span class="ms-3"><span class="fw-medium d-block">${e(m.name)}</span>
          <span class="text-secondary small">${G.TYPE_META[m.appProperties.type].label}</span></span></a></td><td>${badge(m.appProperties.status)}</td><td><a href="#/m/${m.id}" class="btn btn-sm">Abrir</a></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty"><p class="empty-title">Este proyecto todavía está vacío</p><p class="empty-subtitle text-secondary">Creá un formulario, una agenda o una votación con las opciones de arriba.</p></div>'}</div>
      <div class="modal modal-blur fade" id="edit-project" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><form class="modal-content" id="edit-project-form">
        <div class="modal-header"><h5 class="modal-title">Editar proyecto</h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
        <div class="modal-body"><div class="mb-3"><label class="form-label required" for="ename">Nombre</label><input class="form-control" id="ename" name="name" maxlength="100" value="${e(project.name)}" required>
          <div class="form-hint">También cambia el nombre de la carpeta en tu Drive.</div></div>
          <div><label class="form-label" for="edesc">Descripción</label><input class="form-control" id="edesc" name="description" maxlength="500" value="${e(project.description || '')}"></div></div>
        <div class="modal-footer"><button type="button" class="btn btn-link link-secondary me-auto" data-bs-dismiss="modal">Cancelar</button><button class="btn btn-primary">Guardar</button></div></form></div></div>
      ${deleteModal('delete-project', 'proyecto', project.name, [`Se cierran y eliminan sus <strong>${modules.length}</strong> herramientas: los enlaces y códigos QR dejan de funcionar.`,
        'La carpeta del proyecto, con todas sus respuestas, va a la <strong>papelera de tu Google Drive</strong>, de donde se puede recuperar durante 30 días.'])}`);
    $('#edit-project-form').onsubmit = async (ev) => {
      ev.preventDefault(); busy(ev.submitter, true);
      const fd = new FormData(ev.target);
      await D.updateProject(id, String(fd.get('name')).trim() || project.name, String(fd.get('description')).trim());
      closeModals(); setFlash('success', 'Proyecto actualizado.'); route();
    };
    bindDelete(async () => {
      // Primero se cierran las herramientas publicadas: una hoja en la papelera seguiría recibiendo respuestas.
      for (const mod of modules.filter((x) => x.appProperties.status === 'open')) { const full = await D.module(mod.id); await D.saveMeta(mod.id, { ...full.meta, status: 'closed' }); }
      await D.trash(id);
      setFlash('success', `Proyecto «${project.name}» eliminado. Podés recuperarlo desde la papelera de Google Drive durante 30 días.`); go('#/');
    });
    $$('form[data-new]').forEach((form) => { form.onsubmit = async (ev) => {
      ev.preventDefault(); busy(ev.submitter, true);
      const kind = form.dataset.new;
      const tpl = JSON.parse(JSON.stringify(TEMPLATE.config));
      tpl.links = tpl.linkFiles.map(([label, file]) => ({ label, url: new URL('../plantillas/inscripciones/' + file, location.href).href }));
      delete tpl.linkFiles;
      const meta = kind === 'template' ? { type: 'turnos', title: TEMPLATE.title, description: TEMPLATE.description, status: 'draft', config: tpl }
        : { type: kind, title: String(new FormData(form).get('title')).trim(), description: '', status: 'draft', config: DEFAULTS[kind]() };
      go(`#/m/${await D.createModule(id, meta)}/edit`);
    }; });
  }

  // ---------- Herramienta ----------
  async function loadModule(id) {
    const mod = await D.module(id);
    const [project, d] = await Promise.all([D.project(mod.projectId), dep()]);
    return { ...mod, project, dep: d, url: d ? G.publicUrl(d, id) : null };
  }
  const modHeader = (m) => header(`<a href="#/" class="text-reset">Proyectos</a> / <a href="#/p/${m.project.id}" class="text-reset">${e(m.project.name)}</a>`,
    `<span class="avatar avatar-sm bg-primary-lt me-2"><i class="ti ti-${G.TYPE_META[m.meta.type].icon}"></i></span>${e(m.meta.title)} <span class="ms-2">${badge(m.meta.status)}</span>`,
    `<a href="${D.sheetUrl(m.id)}" target="_blank" rel="noopener" class="btn"><i class="ti ti-brand-google-drive me-1"></i>Ver en Drive</a>
     ${m.meta.type === 'votacion' ? '' : '<button class="btn" id="csv"><i class="ti ti-download me-1"></i>CSV</button>'}
     <a href="#/m/${m.id}/edit" class="btn"><i class="ti ti-settings me-1"></i>Configurar</a>`);
  function shareCard(m) {
    if (!m.dep) return `<div class="alert alert-info d-flex align-items-center"><i class="ti ti-plug fs-2 me-3"></i><div class="flex-fill">Para publicar y obtener el enlace y el código QR, primero instalá el conector (un paso único).</div><a class="btn btn-primary ms-3" href="#/conector">Instalar</a></div>`;
    const st = m.meta.status, isVote = m.meta.type === 'votacion';
    return `<div class="card mb-3"><div class="card-body"><div class="row g-3 align-items-center">
      <div class="col-auto"><a href="#/m/${m.id}/cartel" class="qr-thumb d-block" title="Ver cartel con QR">${G.qrSvg(m.url)}</a></div>
      <div class="col-md"><label class="form-label mb-1" for="share-url">Enlace para compartir</label><div class="input-group">
        <input type="text" class="form-control font-monospace" value="${e(m.url)}" readonly id="share-url"><button class="btn" type="button" id="copy"><i class="ti ti-copy me-1"></i>Copiar</button>
        <a class="btn" href="${e(m.url)}" target="_blank" rel="noopener"><i class="ti ti-external-link me-1"></i>Abrir</a></div>
        <div class="btn-list mt-2"><a class="btn btn-sm" href="#/m/${m.id}/cartel"><i class="ti ti-qrcode me-1"></i>Cartel con QR para imprimir</a><button class="btn btn-sm" id="qr-dl"><i class="ti ti-download me-1"></i>Descargar QR</button></div>
        ${st === 'draft' ? '<div class="form-hint">El enlace empieza a funcionar cuando publiques.</div>' : ''}</div>
      ${isVote ? '' : `<div class="col-md-auto">${st === 'open' ? '<button class="btn btn-outline-danger" data-status="closed"><i class="ti ti-lock me-1"></i>Cerrar</button>'
        : `<button class="btn btn-primary" data-status="open"><i class="ti ti-world-upload me-1"></i>${st === 'closed' ? 'Reabrir' : 'Publicar'}</button>`}</div>`}</div></div></div>`;
  }
  function bindShare(m, rows) {
    const copy = $('#copy');
    if (copy) copy.onclick = async () => { try { await navigator.clipboard.writeText(m.url); } catch { $('#share-url').select(); document.execCommand('copy'); }
      const old = copy.innerHTML; copy.innerHTML = '<i class="ti ti-check me-1"></i>Copiado'; setTimeout(() => { copy.innerHTML = old; }, 1500); };
    const dl = $('#qr-dl'); if (dl) dl.onclick = () => G.download(`QR - ${m.meta.title}.svg`, G.qrSvg(m.url).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml');
    const csv = $('#csv'); if (csv) csv.onclick = () => G.download(`${m.meta.title}.csv`, G.toCsv(rows), 'text/csv');
    $$('[data-status]').forEach((b) => { b.onclick = async () => {
      const to = b.dataset.status, c = m.meta.config;
      if (to === 'open' && !(c.fields || []).length) { setFlash('danger', 'Agregá al menos un campo al formulario.'); return route(); }
      if (to === 'open' && m.meta.type === 'turnos' && !G.turnosState(c).total) { setFlash('danger', 'Definí al menos un día y un horario de atención.'); return route(); }
      busy(b, true);
      await D.saveMeta(m.id, { ...m.meta, status: to });
      setFlash('success', to === 'open' ? 'Publicado. Ya podés compartir el enlace.' : 'Cerrado. Ya no se reciben respuestas.');
      route();
    }; });
  }
  // Quien respondió más de una vez: coincide un dato que identifica a la persona (nombre, cédula, correo, teléfono).
  const repeated = (data, off, headers) => { const seen = new Map(), id = headers.map((h, i) => i >= off && /nombre|c[eé]dula|documento|correo|mail|tel[eé]fono|celular/i.test(h)), any = id.some(Boolean);
    const keys = (r) => [...new Set(r.filter((v, i) => v && (any ? id[i] : i === off)).map((v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()))];
    data.forEach((r) => keys(r).forEach((k) => seen.set(k, (seen.get(k) || 0) + 1))); return new Set(data.filter((r) => keys(r).some((k) => seen.get(k) > 1))); };
  const table = (title, headers, data, off) => { const rep = off ? repeated(data, off, headers) : new Set(); return `<div class="card"><div class="card-header"><h3 class="card-title">${title}</h3><div class="card-actions text-secondary small">${rep.size ? `<span class="badge bg-warning-lt me-2">${rep.size} de personas que respondieron más de una vez</span>` : ''}${data.length} en total</div></div>
    ${data.length ? `<div class="table-responsive table-scroll"><table class="table table-vcenter card-table table-striped"><thead><tr>${headers.map((h) => `<th>${e(h)}</th>`).join('')}${off ? '<th class="w-1"></th>' : ''}</tr></thead>
      <tbody>${data.map((r) => `<tr class="${rep.has(r) ? 'table-warning' : ''}">${headers.map((h, i) => `<td class="${i === 0 ? 'text-secondary text-nowrap' : ''}">${e(r[i] || '')}${i === off && rep.has(r) ? ' <span class="badge bg-warning-lt">repetida</span>' : ''}</td>`).join('')}${off ? `<td><button class="btn btn-sm btn-ghost-danger" data-del-row="${r.n}" title="Eliminar esta respuesta" aria-label="Eliminar la respuesta de ${e(r[off] || '')}"><i class="ti ti-trash"></i></button></td>` : ''}</tr>`).join('')}</tbody></table></div>`
    : '<div class="empty"><div class="empty-icon"><i class="ti ti-inbox fs-1"></i></div><p class="empty-title">Todavía no hay respuestas</p><p class="empty-subtitle text-secondary">Cuando alguien complete el enlace, aparecerá acá y en tu hoja de Drive.</p></div>'}</div>`; };

  async function viewModule(id) {
    const m = await loadModule(id), c = m.meta.config;
    if (m.meta.type === 'votacion') return viewVote(m);
    const rows = await D.readSheet(id, 'Respuestas'), headers = rows[0] || G.headers(m.meta.type, c), off = m.meta.type === 'turnos' ? 4 : 1;
    // En pantalla, la disponibilidad horaria se muestra resumida; la hoja y el CSV conservan el código original.
    const grids = (c.fields || []).map((f, i) => [f, off + i]).filter(([f, col]) => f.type === 'horario' && headers[col] === f.label);
    const data = rows.slice(1).map((r, i) => { const x = r.slice(); x.n = i + 2; grids.forEach(([f, col]) => { if (x[col]) x[col] = G.horarioText(x[col], f); }); return x; }).filter((r) => r.some((v) => v !== ''));
    let body;
    if (m.meta.type === 'turnos') {
      const taken = {}; data.forEach((r) => { const k = `${r[2]} ${r[3]}`; taken[k] = (taken[k] || 0) + 1; });
      const s = G.turnosState(c, taken), pct = s.total ? Math.round((s.used / s.total) * 100) : 0;
      data.sort((a, b) => `${a[2]} ${a[3]}`.localeCompare(`${b[2]} ${b[3]}`));
      body = `<div class="row row-cards mb-3">${G.stat('Turnos reservados', s.used, `de ${s.total} disponibles`, pct)}${G.stat('Ocupación', pct + ' %')}${G.stat('Lugares libres', s.total - s.used)}
        ${G.stat('Organización', s.days.length + (s.days.length === 1 ? ' día' : ' días'), `Franjas de ${c.slotMinutes} min · ${s.cap} ${s.cap === 1 ? 'cupo' : 'cupos'} por franja`)}</div>
        ${s.total ? `<div class="row row-cards mb-3"><div class="col-lg-4"><div class="card h-100"><div class="card-header"><h3 class="card-title">Ocupación por día</h3></div><div class="card-body"><div class="hbars">
          ${s.days.map((d) => `<div class="hbar-row" title="${e(d.label)}: ${d.used} reservados, ${d.total - d.used} libres"><div class="d-flex justify-content-between mb-1"><span class="fw-medium">${e(d.label)}</span><span><strong>${d.used}</strong><span class="text-secondary"> / ${d.total}</span></span></div>
            <div class="hbar-track"><div class="hbar-fill" style="width:${d.total ? (d.used / d.total) * 100 : 0}%"></div></div></div>`).join('')}</div></div></div></div>
          <div class="col-lg-8"><div class="card h-100"><div class="card-header"><h3 class="card-title">Mapa de la agenda</h3><div class="card-actions heat-legend small text-secondary"><span>Libre</span><i class="heat heat-0"></i><i class="heat heat-1"></i><i class="heat heat-2"></i><span>Completo</span></div></div>
          <div class="card-body"><div class="table-responsive"><table class="heat-table"><thead><tr><th></th>${s.times.map((t) => `<th>${t.endsWith(':00') ? t.slice(0, 2) + ' h' : ''}</th>`).join('')}</tr></thead><tbody>
          ${s.days.map((d) => `<tr><th class="text-nowrap pe-2">${e(d.short)}</th>${d.slots.map((x) => `<td><i class="heat heat-${x.used === 0 ? 0 : x.free === 0 ? 2 : 1}" title="${e(d.short)} ${x.time} · ${x.used} de ${s.cap} ocupados"></i></td>`).join('')}</tr>`).join('')}
          </tbody></table></div></div></div></div></div>` : ''}
        ${table('Reservas (ordenadas por día y hora)', headers, data, off)}`;
    } else {
      const perDay = {}; data.forEach((r) => { const d = String(r[0] || '').slice(0, 10); if (d) perDay[d] = (perDay[d] || 0) + 1; });
      const series = Object.entries(perDay).sort().slice(-14), top = Math.max(1, ...series.map((x) => x[1])), last = data[data.length - 1];
      body = `<div class="row row-cards mb-3">${G.stat('Respuestas', data.length)}${G.stat('Último día con actividad', series.length ? series[series.length - 1][1] : 0, series.length ? G.dayLabel(series[series.length - 1][0]) : '')}
        ${G.stat('Campos del formulario', (c.fields || []).length)}${G.stat('Última respuesta', last ? String(last[0]).slice(11) : '—', last ? G.dayLabel(String(last[0]).slice(0, 10)) : 'Todavía sin respuestas')}</div>
        ${series.length ? `<div class="card mb-3"><div class="card-header"><h3 class="card-title">Respuestas por día</h3></div><div class="card-body"><div class="vbars" role="img" aria-label="Respuestas por día">
          ${series.map(([d, n]) => `<div class="vbar" title="${e(G.dayLabel(d))}: ${n}"><div class="vbar-value">${n}</div><div class="vbar-col"><div class="vbar-fill" style="height:${(n / top) * 100}%"></div></div><div class="vbar-label">${e(G.dayLabel(d, false))}</div></div>`).join('')}</div></div></div>` : ''}
        ${table('Respuestas', headers, data.slice().reverse(), off)}`;
    }
    view.innerHTML = page(modHeader(m), shareCard(m) + body);
    bindShare(m, rows);
    $$('[data-del-row]').forEach((b) => b.addEventListener('click', async () => {
      const n = Number(b.dataset.delRow), r = rows[n - 1]; if (!r) return;
      const who = r[off] || 'esta persona', turno = m.meta.type === 'turnos';
      if (!confirm(`¿Eliminar la ${turno ? `reserva de ${who} del ${G.dayLabel(r[2])} a las ${r[3]} h` : `respuesta de ${who} (${r[0]})`}?\n\n${turno ? 'El turno queda libre para otra persona. ' : ''}Se borra la fila de tu hoja de cálculo. Si te equivocás, se recupera desde el historial de versiones de la hoja.`)) return;
      b.disabled = true;
      try { await D.deleteRow(id, 'Respuestas', n, r); setFlash('success', turno ? 'Reserva eliminada. El turno quedó libre.' : 'Respuesta eliminada.'); }
      catch (err) { setFlash('danger', err.user ? err.message : 'No se pudo eliminar. Probá de nuevo.'); }
      route();
    }));
  }

  // ---------- Votación ----------
  async function viewVote(m) {
    const c = m.meta.config, st = m.meta.status;
    const padron = (await D.readSheet(m.id, 'Padrón')).slice(1).filter((r) => r[0]);
    let info = null, infoError = null;
    if (m.dep && st !== 'draft') { try { info = await G.script(m.dep, { a: 'info', m: m.id }); } catch (err) { infoError = err.message; } }
    const voted = info ? info.vote.voted : 0, total = padron.length, pct = total ? Math.round((voted / total) * 100) : 0;
    const ready = c.question && (c.options || []).length >= 2, step = (ok) => `<i class="ti ti-${ok ? 'circle-check text-green' : 'circle-dashed text-secondary'} fs-2 me-3"></i>`;
    let main;
    if (st === 'draft') {
      main = `<div class="card mb-3"><div class="card-header"><h3 class="card-title">Pasos para abrir la votación</h3></div><div class="list-group list-group-flush">
        <div class="list-group-item d-flex align-items-center">${step(ready)}<div class="flex-fill"><div class="fw-medium">1. Pregunta y opciones</div><div class="text-secondary small">${ready ? `${e(c.question)} (${c.options.length} opciones)` : 'Definí la pregunta y al menos dos opciones.'}</div></div><a class="btn btn-sm" href="#/m/${m.id}/edit">Configurar</a></div>
        <div class="list-group-item d-flex align-items-center">${step(total)}<div class="flex-fill"><div class="fw-medium">2. Padrón de habilitados</div><div class="text-secondary small">${total ? `${total} correos cargados.` : 'Subí la lista de correos que pueden votar.'}</div></div></div>
        <div class="list-group-item d-flex align-items-center">${step(m.dep)}<div class="flex-fill"><div class="fw-medium">3. Conector instalado</div><div class="text-secondary small">${m.dep ? 'Los códigos de verificación se envían desde tu cuenta de Google.' : 'Necesario para enviar los códigos y recibir los votos.'}</div></div>${m.dep ? '' : '<a class="btn btn-sm btn-primary" href="#/conector">Instalar</a>'}</div>
        <div class="list-group-item"><button class="btn btn-primary" id="vote-open" ${ready && total && m.dep ? '' : 'disabled'}><i class="ti ti-player-play me-1"></i>Abrir la votación</button>
          <span class="text-secondary small ms-2">Al abrir, ya no se pueden cambiar las opciones ni el padrón.</span></div></div></div>
        <form class="card" id="padron-form"><div class="card-header"><h3 class="card-title">Padrón de habilitados</h3></div><div class="card-body">
          <label class="form-label" for="padron-file">Subí un archivo CSV o de texto</label><input class="form-control mb-3" type="file" id="padron-file" accept=".csv,.txt,text/csv,text/plain">
          <label class="form-label" for="padron">…o pegá los correos acá</label><textarea class="form-control font-monospace" id="padron" rows="6" placeholder="ana@ejemplo.com&#10;juan@ejemplo.com" required></textarea>
          <div class="form-hint">Tomamos todos los correos que encontremos, sin importar las demás columnas. Cargar un padrón nuevo reemplaza el anterior. La lista queda en tu Drive.</div></div>
          <div class="card-footer text-end"><button class="btn btn-primary"><i class="ti ti-upload me-1"></i>${total ? 'Reemplazar padrón' : 'Cargar padrón'}</button></div></form>`;
    } else if (st === 'open') {
      main = `<div class="card mb-3"><div class="card-status-top bg-green"></div><div class="card-body"><h3 class="card-title"><i class="ti ti-live-photo text-green me-1"></i>Votación en curso</h3>
        <p class="text-secondary">Los resultados se muestran recién al cierre, para no influir en quienes aún no votaron y para proteger el secreto cuando hay pocos votos.</p>
        ${infoError ? `<div class="alert alert-warning">No pudimos consultar la participación: ${e(infoError)}</div>` : `<div class="progress progress-lg mb-1"><div class="progress-bar" style="width:${pct}%"></div></div><div class="text-secondary small">Votaron ${voted} de ${total}</div>`}</div></div>
        <form class="card" id="close-form"><div class="card-body"><h3 class="card-title">Cerrar la votación</h3><p class="text-secondary">El cierre es definitivo: se cuentan los votos, se publican los resultados en el enlace y se guardan en tu Drive.</p>
          <div class="row g-2"><div class="col"><input class="form-control" id="close-confirm" placeholder="Escribí CERRAR para confirmar" aria-label="Confirmación de cierre" autocomplete="off" required></div>
          <div class="col-auto"><button class="btn btn-danger"><i class="ti ti-lock me-1"></i>Cerrar y contar</button></div></div></div></form>`;
    } else {
      const res = info && info.results ? G.tally(c, info.results) : null;
      main = `<div class="card"><div class="card-header"><h3 class="card-title">Resultados</h3></div><div class="card-body"><h4>${e(c.question)}</h4>
        ${res ? `<p class="text-secondary">Votos emitidos: <strong>${res.total}</strong> de ${total} habilitados.</p>${G.resultsHtml(res)}` : `<div class="alert alert-warning mb-0">No pudimos leer los resultados: ${e(infoError || 'falta el conector')}</div>`}</div></div>`;
    }
    view.innerHTML = page(modHeader(m), `${shareCard(m)}<div class="row row-cards mb-3">${G.stat('Habilitados en el padrón', total)}${G.stat('Ya votaron', voted, '', pct)}${G.stat('Participación', pct + ' %')}
      ${G.stat('Opciones', (c.options || []).length, c.allowBlank ? 'Más voto en blanco' : 'Sin voto en blanco')}</div>
      <div class="row row-cards"><div class="col-lg-7">${main}</div><div class="col-lg-5"><div class="card"><div class="card-header"><h3 class="card-title"><i class="ti ti-shield-lock me-1"></i>Cómo se protege el voto</h3></div><div class="card-body"><ul class="list-unstyled space-y mb-0">
      ${['Solo votan los correos del padrón, y cada uno una única vez.', 'Cada persona valida su correo con un código de un solo uso que vence en 10 minutos.', 'El voto se confirma dos veces antes de emitirse y después no se puede cambiar.',
        'No se guarda ningún registro voto por voto: solo el total de cada opción y una huella de los correos que ya votaron, sin fechas.', 'En tu Drive no se anota quién votó ni qué votó cada persona.', 'Los resultados se conocen recién al cierre, que es definitivo.']
        .map((t) => `<li class="d-flex"><i class="ti ti-check text-green me-2 mt-1"></i><span>${t}</span></li>`).join('')}</ul></div></div></div></div>`);
    bindShare(m, []);
    const file = $('#padron-file'); if (file) file.onchange = async () => { if (file.files[0]) $('#padron').value = await file.files[0].text(); };
    const pf = $('#padron-form'); if (pf) pf.onsubmit = async (ev) => {
      ev.preventDefault();
      const emails = [...new Set(($('#padron').value.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || []))];
      if (!emails.length) { setFlash('danger', 'No se encontró ningún correo en el padrón.'); return route(); }
      busy(ev.submitter, true);
      await D.writeSheet(m.id, 'Padrón', [['Correo habilitado'], ...emails.map((x) => [x])]);
      setFlash('success', `Padrón cargado: ${emails.length} personas habilitadas.`); route();
    };
    const vo = $('#vote-open'); if (vo) vo.onclick = async () => { busy(vo, true); await D.saveMeta(m.id, { ...m.meta, status: 'open' }); setFlash('success', 'Votación abierta. Ya podés compartir el enlace.'); route(); };
    const cf = $('#close-form'); if (cf) cf.onsubmit = async (ev) => {
      ev.preventDefault();
      if ($('#close-confirm').value.trim() !== 'CERRAR') { setFlash('danger', 'Para cerrar la votación escribí CERRAR en el cuadro de confirmación.'); return route(); }
      busy(ev.submitter, true);
      await D.saveMeta(m.id, { ...m.meta, status: 'closed' });
      const fin = await G.script(m.dep, { a: 'info', m: m.id }), t = G.tally(c, fin.results || {});
      try { await D.addSheet(m.id, 'Resultados'); } catch { /* ya existía */ }
      await D.writeSheet(m.id, 'Resultados', [['Votación', m.meta.title], ['Pregunta', c.question], ['Cierre', new Date().toLocaleString('es-UY')], ['Habilitados', total], ['Votos emitidos', t.total], [],
        ['Opción', 'Votos', '%'], ...t.rows.map((x) => [x.option, x.votes, x.pct])]);
      setFlash('success', 'Votación cerrada. Los resultados quedaron guardados en tu Drive.'); route();
    };
  }

  // ---------- Configurar ----------
  async function viewEdit(id) {
    const m = await loadModule(id), c = m.meta.config, type = m.meta.type;
    const answered = type === 'votacion' ? 0 : (await D.readSheet(id, 'Respuestas')).length - 1;
    const locked = type === 'votacion' && m.meta.status !== 'draft', dis = locked ? 'disabled' : '', live = type !== 'votacion' && (m.meta.status !== 'draft' || answered > 0);
    const item = (inner) => `<div class="input-group mb-2" data-item>${inner}<button type="button" class="btn btn-icon" data-remove aria-label="Quitar"><i class="ti ti-x"></i></button></div>`;
    const turnos = type !== 'turnos' ? '' : `<div class="card mb-3"><div class="card-header"><h3 class="card-title">Días y horarios</h3></div><div class="card-body"><fieldset ${dis}>
      <label class="form-label">Días de atención</label><div data-list>${(c.dates.length ? c.dates : ['']).map((d) => item(`<input class="form-control" type="date" name="dates" value="${e(d)}" aria-label="Día">`)).join('')}
        <button type="button" class="btn btn-sm mb-3" data-add><i class="ti ti-plus me-1"></i>Agregar día</button></div>
      <label class="form-label">Horarios de atención</label><div data-list>${(c.ranges.length ? c.ranges : [{ from: '', to: '' }]).map((x) => item(`<input class="form-control" type="time" name="range_from" value="${e(x.from)}" aria-label="Desde"><span class="input-group-text">a</span><input class="form-control" type="time" name="range_to" value="${e(x.to)}" aria-label="Hasta">`)).join('')}
        <button type="button" class="btn btn-sm mb-3" data-add><i class="ti ti-plus me-1"></i>Agregar horario</button></div>
      <div class="row g-2"><div class="col"><label class="form-label" for="slotMinutes">Duración de cada turno</label><div class="input-group"><input class="form-control" type="number" id="slotMinutes" name="slotMinutes" min="5" max="480" step="5" value="${e(c.slotMinutes)}"><span class="input-group-text">min</span></div></div>
        <div class="col"><label class="form-label" for="capacity">Cupos por franja</label><input class="form-control" type="number" id="capacity" name="capacity" min="1" max="500" value="${e(c.capacity)}"><div class="form-hint">Personas atendidas a la vez.</div></div></div></fieldset></div></div>
      <div class="card"><div class="card-header"><h3 class="card-title">Información para quien reserva</h3></div><div class="card-body">
        <div class="mb-3"><label class="form-label" for="info">Aviso importante</label><textarea class="form-control" id="info" name="info" rows="4">${e(c.info)}</textarea></div>
        <div class="mb-3"><label class="form-label" for="docs">Qué tienen que llevar (un ítem por línea)</label><textarea class="form-control" id="docs" name="docs" rows="5">${e((c.docs || []).join('\n'))}</textarea></div>
        <label class="form-label">Archivos para descargar</label><div class="form-hint mb-2">Se muestran bien visibles al principio de la página, con un botón de descarga cada uno.</div><div data-list>${((c.links || []).length ? c.links : [{ label: '', url: '' }]).map((l) => item(`<input class="form-control" name="link_label" value="${e(l.label)}" placeholder="Nombre (ej.: Ficha de salud)" aria-label="Nombre del archivo"><input class="form-control" name="link_url" value="${e(l.url)}" placeholder="https://…" aria-label="Enlace">`)).join('')}
          <button type="button" class="btn btn-sm" data-add><i class="ti ti-plus me-1"></i>Agregar archivo</button></div><div class="form-hint">Pegá el enlace para compartir del archivo (por ejemplo, de Drive).</div>
        <div class="mt-3"><label class="form-label" for="linksNote">Texto que acompaña los archivos</label><textarea class="form-control" id="linksNote" name="linksNote" rows="3" placeholder="Ej.: No es obligatorio traerlos completos, pero agiliza el trámite.">${e(c.linksNote || '')}</textarea></div></div></div>
      <div class="card mt-3"><div class="card-header"><h3 class="card-title">Orden de la página</h3></div><div class="card-body">
        <div class="form-hint mb-3">Así se ordenan los bloques en la página que ve la gente. Arrastralos desde <i class="ti ti-grip-vertical"></i> o usá las flechas.</div><div id="layout"></div></div></div>`;
    const ballot = type !== 'votacion' ? '' : `<div class="card"><div class="card-header"><h3 class="card-title">Boleta</h3></div><div class="card-body"><fieldset ${dis}>
      <div class="mb-3"><label class="form-label required" for="question">Pregunta</label><input class="form-control" id="question" name="question" value="${e(c.question)}" maxlength="300" placeholder="Ej.: ¿Quién debe integrar la comisión directiva?"></div>
      <div class="mb-3"><label class="form-label required" for="options">Opciones (una por línea)</label><textarea class="form-control" id="options" name="options" rows="5" placeholder="Lista A&#10;Lista B">${e((c.options || []).join('\n'))}</textarea></div>
      <label class="form-check mb-0"><input class="form-check-input" type="checkbox" name="allowBlank" value="1" ${c.allowBlank ? 'checked' : ''}><span class="form-check-label">Permitir voto en blanco</span></label></fieldset></div></div>`;
    view.innerHTML = page(header(`<a href="#/p/${m.project.id}" class="text-reset">${e(m.project.name)}</a> / <a href="#/m/${id}" class="text-reset">${e(m.meta.title)}</a>`, `Configurar ${G.TYPE_META[type].label.toLowerCase()}`, '<button type="button" class="btn" id="toggle-preview" aria-pressed="false"><i class="ti ti-eye me-1"></i>Vista previa y simulador</button>'), `
      <div class="edit-split" id="split"><div class="edit-main">
      <form id="edit-form" class="row row-cards">
      ${locked ? '<div class="col-12"><div class="alert alert-info mb-0"><i class="ti ti-lock me-1"></i>La votación ya fue abierta: la pregunta y las opciones no se pueden cambiar.</div></div>' : ''}
      ${live ? `<div class="col-12"><div class="alert alert-info mb-0"><i class="ti ti-info-circle me-1"></i>${answered > 0 ? `Ya tiene ${answered} ${answered === 1 ? 'respuesta' : 'respuestas'}.` : 'Ya está publicado.'} Podés cambiar todo igual: si agregás, quitás o movés campos, al guardar Gestionado reacomoda la hoja de Drive para que cada respuesta quede en su columna.${type === 'turnos' ? ' Las reservas ya hechas se mantienen aunque quites su día u horario.' : ''}</div></div>` : ''}
      <div class="col-lg-${type === 'votacion' ? 12 : 5}"><div class="card mb-3"><div class="card-header"><h3 class="card-title">Presentación</h3></div><div class="card-body">
        <div class="mb-3"><label class="form-label required" for="title">Título</label><input class="form-control" id="title" name="title" value="${e(m.meta.title)}" maxlength="150" required></div>
        <div><label class="form-label" for="description">Descripción</label><textarea class="form-control" id="description" name="description" rows="3" maxlength="1000">${e(m.meta.description)}</textarea><div class="form-hint">Se muestra arriba de la página pública.</div></div></div></div>${ballot}${turnos}</div>
      ${type === 'votacion' ? '' : `<div class="col-lg-7"><div class="card"><div class="card-header"><h3 class="card-title">Campos del formulario</h3>${locked ? '' : '<div class="card-actions"><button type="button" class="btn btn-sm" id="move-fields" aria-pressed="false"><i class="ti ti-arrows-move me-1"></i>Mover bloques</button></div>'}</div><div class="card-body">
        <div class="form-hint mb-3" id="move-hint" hidden>Arrastrá cada bloque desde <i class="ti ti-grip-vertical"></i> o usá las flechas. Al terminar, tocá «Listo».</div><div id="fields"></div>
        ${locked ? '' : '<button type="button" class="btn" id="add-field"><i class="ti ti-plus me-1"></i>Agregar campo</button>'}<div class="form-hint mt-2">Cada campo es una columna en tu hoja de Drive.</div></div></div></div>`}
      <div class="col-12" id="reshape-box" hidden></div>
      <div class="col-12 d-flex justify-content-end gap-2"><a href="#/m/${id}" class="btn btn-link link-secondary">Cancelar</a><button class="btn btn-primary" id="save-btn"><i class="ti ti-device-floppy me-1"></i>Guardar</button></div></form>
      <div class="card mt-4"><div class="card-status-start bg-danger"></div><div class="card-body d-flex align-items-center"><div class="flex-fill"><h3 class="card-title mb-1">Eliminar esta herramienta</h3>
        <div class="text-secondary">Deja de funcionar su enlace y su hoja va a la papelera de tu Drive.</div></div><button class="btn btn-outline-danger ms-3" data-bs-toggle="modal" data-bs-target="#delete-module"><i class="ti ti-trash me-1"></i>Eliminar</button></div></div></div>
      <aside class="edit-preview" id="preview" data-dev="phone" aria-label="Vista previa" hidden>
        <div class="d-flex align-items-center flex-wrap gap-2 mb-2"><strong class="me-auto">Vista previa</strong>
          <div class="btn-group" role="group" aria-label="Tamaño de pantalla"><button type="button" class="btn btn-sm active" data-dev="phone"><i class="ti ti-device-mobile me-1"></i>Celular</button><button type="button" class="btn btn-sm" data-dev="desk"><i class="ti ti-device-desktop me-1"></i>Computadora</button></div>
          <button type="button" class="btn btn-sm" id="preview-reset" title="Empezar la simulación de nuevo"><i class="ti ti-refresh me-1"></i>Reiniciar</button>
          <button type="button" class="btn btn-icon btn-sm" id="preview-close" aria-label="Cerrar la vista previa"><i class="ti ti-x"></i></button></div>
        <div class="preview-wrap" id="preview-wrap"><iframe id="preview-frame" title="Vista previa de la página pública"></iframe></div>
        <div class="form-hint mt-2">Se actualiza sola mientras editás. Podés completarla y enviarla: es una simulación y no guarda nada.</div></aside></div>
      ${deleteModal('delete-module', G.TYPE_META[type].label.toLowerCase(), m.meta.title, ['El enlace y el código QR <strong>dejan de funcionar</strong>.',
        'La hoja con sus respuestas va a la <strong>papelera de tu Google Drive</strong>, de donde se puede recuperar durante 30 días.'])}`);
    bindDelete(async () => {
      if (m.meta.status === 'open') await D.saveMeta(id, { ...m.meta, status: 'closed' });
      await D.trash(id);
      setFlash('success', `«${m.meta.title}» fue eliminado. Podés recuperarlo desde la papelera de Google Drive durante 30 días.`); go('#/p/' + m.project.id);
    });

    // Listas repetibles (días, horarios, archivos)
    $$('[data-list]').forEach((list) => { list.onclick = (ev) => {
      const rm = ev.target.closest('[data-remove]'), add = ev.target.closest('[data-add]');
      if (rm) { const items = $$('[data-item]', list), it = rm.closest('[data-item]'); if (items.length > 1) it.remove(); else $$('input', it).forEach((i) => { i.value = ''; }); }
      else if (add) { const clone = $$('[data-item]', list).pop().cloneNode(true); $$('input', clone).forEach((i) => { i.value = ''; }); add.before(clone); $('input', clone).focus(); }
    }; });
    // Constructor de campos
    const fields = JSON.parse(JSON.stringify(c.fields || [])).map((f, i) => ({ ...f, _o: i })), box = $('#fields'); let origins = [];
    let moving = false, layout = G.layout(c), refresh = () => {};
    const renderFields = () => {
      refresh();
      if (moving) { box.innerHTML = fields.length ? fields.map((f, i) => blockHtml(i, i + 1, e(f.label.trim() || 'Campo sin nombre'), e(G.FIELD_TYPES[f.type] || '') + (f.required ? ' · Obligatorio' : ''), fields.length)).join('')
        : '<div class="text-secondary">Todavía no hay campos para mover.</div>'; return; }
      box.innerHTML = fields.map((f, i) => `<div class="field-row" data-i="${i}"><div class="row g-2 align-items-center">
        <div class="col-12"><input class="form-control" data-k="label" value="${e(f.label)}" placeholder="Pregunta o dato a pedir" aria-label="Nombre del campo" ${dis}></div>
        <div class="col"><select class="form-select" data-k="type" aria-label="Tipo de campo" ${dis}>${Object.entries(G.FIELD_TYPES).map(([k, v]) => `<option value="${k}" ${k === f.type ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="col-auto"><label class="form-check mb-0"><input class="form-check-input" type="checkbox" data-k="required" ${f.required ? 'checked' : ''} ${dis}><span class="form-check-label">Obligatorio</span></label></div>
        <div class="col-auto btn-list flex-nowrap">${[['arrow-up', 'Subir', 'up', i === 0], ['arrow-down', 'Bajar', 'down', i === fields.length - 1], ['trash', 'Quitar campo', 'del', false]]
          .map(([icon, t, act, off]) => `<button type="button" class="btn btn-icon btn-sm" data-act="${act}" title="${t}" aria-label="${t}" ${off || locked ? 'disabled' : ''}><i class="ti ti-${icon}"></i></button>`).join('')}</div></div>
        ${f.type === 'select' || f.type === 'radio' ? `<textarea class="form-control mt-2" rows="3" data-k="options" placeholder="Opciones, una por línea" aria-label="Opciones" ${dis}>${e((f.options || []).join('\n'))}</textarea>` : ''}
        ${f.type === 'horario' ? `<div class="mt-2"><label class="form-label mb-1" for="hd${i}">Días (separados por coma)</label><input class="form-control" id="hd${i}" data-k="days" value="${e((f.days || []).join(', '))}" ${dis}>
          <label class="form-label mb-1 mt-2" for="hp${i}">Módulos, uno por línea: nombre, desde, hasta</label><textarea class="form-control" id="hp${i}" rows="5" data-k="periods" placeholder="1, 07:30, 08:15" ${dis}>${e((f.periods || []).map((p) => [p.name, p.start, p.end].filter(Boolean).join(', ')).join('\n'))}</textarea>
          <div class="form-hint">Hasta 7 días y 20 módulos. Los horarios son opcionales. Cada docente marca en una grilla si puede, prefiere que no o no puede.</div></div>` : ''}</div>`).join('');
    };
    const lay = $('#layout');
    if (lay) {
      const renderLayout = () => { refresh(); lay.innerHTML = layout.map((k, i) => blockHtml(k, i + 1, G.TURNOS_BLOCKS[k], '', layout.length)).join(''); };
      renderLayout(); sortable(lay, (order) => { layout = order; renderLayout(); });
    }
    if (box) {
      renderFields();
      sortable(box, (order) => { fields.splice(0, fields.length, ...order.map((i) => fields[i])); renderFields(); });
      const mv = $('#move-fields'), addBtn = $('#add-field');
      if (mv) mv.onclick = () => { moving = !moving; mv.setAttribute('aria-pressed', moving); mv.classList.toggle('btn-primary', moving);
        mv.innerHTML = moving ? '<i class="ti ti-check me-1"></i>Listo' : '<i class="ti ti-arrows-move me-1"></i>Mover bloques'; $('#move-hint').hidden = !moving; addBtn.hidden = moving; renderFields(); };
      box.oninput = (ev) => { const row = ev.target.closest('[data-i]'), k = ev.target.dataset.k; if (!row || !k) return; const f = fields[row.dataset.i];
        if (k === 'required') f.required = ev.target.checked; else if (k === 'options') f.options = ev.target.value.split('\n').map((s) => s.trim()).filter(Boolean);
        else if (k === 'days') f.days = ev.target.value.split(',').map((s) => s.trim()).filter(Boolean);
        else if (k === 'periods') f.periods = ev.target.value.split('\n').map((l) => l.split(',').map((s) => s.trim())).filter((x) => x[0]).map(([name, start, end]) => ({ name, start: start || '', end: end || '' }));
        else f[k] = ev.target.value;
        if (k === 'type') { if (f.type === 'horario' && !(f.days || []).length) Object.assign(f, JSON.parse(JSON.stringify(G.HORARIO_DEFAULT))); renderFields(); } };
      box.onclick = (ev) => { const b = ev.target.closest('[data-act]'); if (!b) return; const i = Number(b.closest('[data-i]').dataset.i), a = b.dataset.act;
        if (a === 'del') fields.splice(i, 1); else { const j = a === 'up' ? i - 1 : i + 1; [fields[i], fields[j]] = [fields[j], fields[i]]; } renderFields(); };
      const add = $('#add-field'); if (add) add.onclick = () => { fields.push({ label: '', type: 'text', required: false, options: [] }); renderFields(); $$('[data-k=label]', box).pop().focus(); };
    }
    // Lo que hay en pantalla, con la misma forma en que se guarda.
    const collect = () => {
      const fd = new FormData($('#edit-form')), s = (k, max = 2000) => String(fd.get(k) || '').trim().slice(0, max), lines = (k) => s(k, 5000).split('\n').map((x) => x.trim()).filter(Boolean);
      const meta = { ...m.meta, title: s('title', 150) || m.meta.title, description: s('description', 1000), config: { ...c } }, n = meta.config;
      if (type === 'votacion') { if (!locked) { n.question = s('question', 300); n.options = [...new Set(lines('options'))].slice(0, 50); n.allowBlank = Boolean(fd.get('allowBlank')); } }
      else {
        const kept = fields.filter((f) => f.label.trim()).slice(0, 40); origins = kept.map((f) => (f._o == null ? null : f._o));
        const hhmm = (t) => (/^\d{1,2}:\d{2}$/.test(String(t || '').trim()) ? String(t).trim() : '');
        n.fields = kept.map((f, i) => {
          const o = { id: 'c' + (i + 1), label: f.label.trim().slice(0, 200), type: G.FIELD_TYPES[f.type] ? f.type : 'text', required: Boolean(f.required), options: (f.options || []).slice(0, 300) };
          if (o.type === 'horario') { // la grilla conserva sus días y módulos; si quedó vacía, vuelve a la de por defecto
            const days = (Array.isArray(f.days) ? f.days : []).map((d) => String(d).trim().slice(0, 30)).filter(Boolean).slice(0, 7);
            const periods = (Array.isArray(f.periods) ? f.periods : []).filter((p) => p && String(p.name == null ? '' : p.name).trim()).slice(0, 20).map((p) => ({ name: String(p.name).trim().slice(0, 20), start: hhmm(p.start), end: hhmm(p.end) }));
            o.days = days.length ? days : G.HORARIO_DEFAULT.days.slice(); o.periods = periods.length ? periods : G.HORARIO_DEFAULT.periods.map((p) => ({ ...p }));
          }
          return o;
        });
        if (type === 'turnos') {
          n.layout = layout; n.info = s('info', 3000); n.docs = lines('docs'); n.linksNote = s('linksNote', 600);
          const urls = fd.getAll('link_url');
          n.links = fd.getAll('link_label').map((label, i) => ({ label: String(label).trim(), url: String(urls[i] || '').trim() })).filter((l) => l.label && /^https?:\/\//.test(l.url));
          if (!locked) {
            n.dates = [...new Set(fd.getAll('dates').filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
            const to = fd.getAll('range_to');
            n.ranges = fd.getAll('range_from').map((from, i) => ({ from, to: to[i] })).filter((x) => /^\d{2}:\d{2}$/.test(x.from) && /^\d{2}:\d{2}$/.test(x.to || '') && x.from < x.to);
            n.slotMinutes = Math.min(480, Math.max(5, parseInt(fd.get('slotMinutes'), 10) || 15)); n.capacity = Math.min(500, Math.max(1, parseInt(fd.get('capacity'), 10) || 1));
          }
        }
      }
      return meta;
    };
    // Vista previa y simulador: la página pública en un marco, alimentada con el borrador.
    const split = $('#split'), pv = $('#preview'), frame = $('#preview-frame'), wrap = $('#preview-wrap'), tgl = $('#toggle-preview');
    let pvReady = false, pvLast = '', pvTimer = 0;
    const pvSend = (reset) => { if (pv.hidden || !pvReady) return; const meta = collect(), j = JSON.stringify(meta); if (!reset && j === pvLast) return; pvLast = j; frame.contentWindow.postMessage({ gst: 'preview', meta, reset: Boolean(reset) }, location.origin); };
    refresh = () => { clearTimeout(pvTimer); pvTimer = setTimeout(pvSend, 250); };
    const fit = () => { if (pv.hidden) return; const w = pv.dataset.dev === 'desk' ? 1100 : 390, sc = Math.min(1, wrap.clientWidth / w);
      frame.style.width = w + 'px'; frame.style.transform = `scale(${sc})`; frame.style.height = (wrap.clientHeight / sc) + 'px'; frame.style.marginLeft = Math.max(0, (wrap.clientWidth - w * sc) / 2) + 'px'; };
    const pvToggle = (on) => { pv.hidden = !on; split.classList.toggle('on', on); tgl.setAttribute('aria-pressed', on); tgl.classList.toggle('btn-primary', on);
      if (on) { if (!frame.getAttribute('src')) frame.src = '../r/?preview=1'; fit(); pvLast = ''; pvSend(); } };
    window.onmessage = (ev) => { if (ev.origin === location.origin && ev.source === frame.contentWindow && ev.data && ev.data.gst === 'preview-ready') { pvReady = true; pvLast = ''; pvSend(); } };
    window.onresize = fit;
    tgl.onclick = () => pvToggle(pv.hidden); $('#preview-close').onclick = () => pvToggle(false); $('#preview-reset').onclick = () => pvSend(true);
    $$('[data-dev]', pv).forEach((b) => { b.onclick = () => { pv.dataset.dev = b.dataset.dev; split.classList.toggle('desk', b.dataset.dev === 'desk'); $$('[data-dev]', pv).forEach((x) => x.classList.toggle('active', x === b)); fit(); }; });
    ['input', 'change', 'click'].forEach((t) => $('#edit-form').addEventListener(t, () => refresh()));
    $('#edit-form').onsubmit = async (ev) => {
      ev.preventDefault(); busy(ev.submitter, true);
      const meta = collect(), old = c.fields || [], rbox = $('#reshape-box');
      if (type === 'votacion' || answered <= 0) { await D.saveMeta(id, meta, !locked); setFlash('success', 'Cambios guardados.'); return go('#/m/' + id); }
      // Con respuestas cargadas: si cambian las columnas, se avisa qué va a pasar y se reacomoda la hoja.
      const removed = old.filter((_, i) => !origins.includes(i)).map((f) => f.label), added = origins.filter((o) => o == null).length;
      const moved = origins.filter((o) => o != null).some((o, i, a) => i && o < a[i - 1]), renamed = origins.some((o, i) => o != null && old[o].label !== meta.config.fields[i].label);
      const plan = JSON.stringify(origins);
      if ((removed.length || added || moved) && rbox.dataset.ok !== plan) {
        rbox.dataset.ok = plan; rbox.hidden = false; busy(ev.submitter, false);
        rbox.innerHTML = `<div class="alert alert-warning mb-0" role="alert"><h4 class="alert-title">Se va a reacomodar la hoja de Drive</h4><ul class="mb-2">
          ${added ? `<li>${added === 1 ? 'Se agrega 1 columna nueva' : `Se agregan ${added} columnas nuevas`}: queda vacía en las ${answered} respuestas anteriores.</li>` : ''}
          ${removed.length ? `<li>${removed.length === 1 ? 'Se quita la columna' : 'Se quitan las columnas'} ${removed.map((x) => `«${e(x)}»`).join(', ')}. Lo que tenía cargado se guarda en una hoja «Respaldo» dentro del mismo archivo.</li>` : ''}
          ${moved ? '<li>Cambia el orden de las columnas; cada respuesta conserva sus datos.</li>' : ''}
          ${m.meta.status === 'open' ? '<li>El enlace público se pausa unos segundos mientras se hace el cambio.</li>' : ''}</ul>
          Tocá <strong>«Reacomodar y guardar»</strong> para confirmar.</div>`;
        $('#save-btn').innerHTML = '<i class="ti ti-table-shortcut me-1"></i>Reacomodar y guardar'; rbox.scrollIntoView({ block: 'center' }); return;
      }
      let backup = '';
      if (removed.length || added || moved || renamed) {
        if (m.meta.status === 'open') await D.saveMeta(id, { ...m.meta, status: 'closed' }); // que no entren respuestas a mitad del cambio
        backup = await D.reshape(id, meta, type === 'turnos' ? 4 : 1, origins, old.length);
      }
      await D.saveMeta(id, meta);
      setFlash('success', backup ? `Cambios guardados y hoja reacomodada. Los datos de las columnas quitadas quedaron en la hoja «${backup}».` : 'Cambios guardados.'); go('#/m/' + id);
    };
  }

  // ---------- Cartel con QR ----------
  async function viewPoster(id) {
    const m = await loadModule(id);
    if (!m.url) return go('#/conector');
    view.innerHTML = `<div class="container container-tight py-4"><div class="text-center mb-3 d-print-none"><a class="btn" href="#/m/${id}"><i class="ti ti-arrow-left me-1"></i>Volver</a>
      <button class="btn btn-primary" id="print"><i class="ti ti-printer me-1"></i>Imprimir</button></div>
      <div class="card card-md"><div class="card-body text-center py-5"><h1 class="display-6 mb-2">${e(m.meta.title)}</h1>${m.meta.description ? `<p class="fs-3 text-secondary pre-line">${e(m.meta.description)}</p>` : ''}
      <div class="qr-poster mx-auto my-3" style="max-width:20rem">${G.qrSvg(m.url)}</div><p class="fs-3 mb-0">Escaneá el código con la cámara de tu celular</p></div></div></div>`;
    $('#print').onclick = () => window.print();
  }

  // ---------- Conector ----------
  async function viewConnector() {
    const d = await dep();
    let code = '';
    try { code = await (await fetch('../apps-script/Code.gs')).text(); } catch { code = 'No se pudo cargar el código. Está en apps-script/Code.gs del repositorio.'; }
    view.innerHTML = page(header('<a href="#/" class="text-reset">Panel</a>', 'Conector'), `<div class="row row-cards"><div class="col-lg-7"><div class="card"><div class="card-body">
      <p>El conector es un pequeño programa que se instala <strong>una sola vez en tu cuenta de Google</strong>. Recibe lo que envían las personas que usan tus enlaces (que no inician sesión) y lo guarda en tu Drive. Solo toca los archivos de la carpeta «${e(G.cfg.ROOT_FOLDER)}».</p>
      <ol class="setup-steps"><li>Abrí <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a> y creá un proyecto nuevo. Ponele de nombre «Gestionado».</li>
        <li>Borrá lo que aparece en el editor y pegá este código:<textarea class="form-control code-box mt-2" id="gs-code" readonly>${e(code)}</textarea>
          <button class="btn btn-sm mt-2" id="copy-code"><i class="ti ti-copy me-1"></i>Copiar código</button></li>
        <li>Arriba a la derecha: <strong>Implementar → Nueva implementación</strong>. En el engranaje elegí <strong>Aplicación web</strong>.</li>
        <li>Elegí <strong>Ejecutar como: Yo</strong> y <strong>Quién tiene acceso: Cualquier usuario</strong>. Tocá <strong>Implementar</strong>.</li>
        <li>Google te va a pedir autorización. Si aparece «Google no verificó esta aplicación», elegí <strong>Configuración avanzada → Ir a Gestionado</strong>: es tu propio programa, en tu propia cuenta.</li>
        <li>Copiá la <strong>URL de la aplicación web</strong> (termina en <code>/exec</code>) y pegala acá:</li></ol>
      <form id="dep-form"><div class="input-group"><input class="form-control font-monospace" id="dep-url" placeholder="https://script.google.com/macros/s/…/exec" value="${d ? e(G.scriptUrl(d)) : ''}" required>
        <button class="btn btn-primary">Verificar y guardar</button></div><div id="dep-msg" class="mt-2"></div></form></div></div></div>
      <div class="col-lg-5"><div class="card"><div class="card-body"><h3 class="card-title">Estado</h3>
        <p>${d ? '<span class="badge bg-green-lt">Activo</span> El conector está instalado.' : '<span class="badge bg-secondary-lt">Pendiente</span> Todavía no instalaste el conector.'}</p>
        <h3 class="card-title mt-4">Para tener en cuenta</h3><ul class="mb-0"><li>Los códigos de verificación de las votaciones se envían desde tu cuenta de Google, que tiene un tope diario de correos (unos 100 por día en cuentas gratuitas y 1.500 en Google Workspace).</li>
        <li>Si tu cuenta es de una institución y no te deja elegir «Cualquier usuario», el administrador lo tiene bloqueado: usá una cuenta personal de Gmail.</li>
        </ul>
        <h3 class="card-title mt-4" id="actualizar">Actualizar el conector</h3><div id="dep-version"></div>
        <ol class="setup-steps mb-0"><li>Copiá el código de esta página y pegalo en tu proyecto de <a href="https://script.google.com/home" target="_blank" rel="noopener">script.google.com</a>, reemplazando todo lo anterior. Guardá.</li>
        <li>En la barra del editor elegí la función <strong>autorizar</strong> y tocá <strong>Ejecutar</strong>: Google te pide aceptar los permisos nuevos (una sola vez).</li>
        <li><strong>Implementar → Administrar implementaciones → Editar (lápiz) → Versión: Nueva versión → Implementar</strong>. La URL sigue siendo la misma: no hay que volver a pegarla.</li></ol></div></div></div></div>`);
    if (d) G.script(d, { a: 'ping' }).then((r) => { const box = $('#dep-version'); if (box) box.innerHTML = Number(r.gestionado) >= G.CONNECTOR ? '<p><span class="badge bg-green-lt">Al día</span> Tenés la última versión.</p>'
      : '<div class="alert alert-warning">Tu conector es de una versión anterior. Actualizalo para usar la institución (miembros, inventario, solicitudes y bitácora).</div>'; }).catch(() => {});
    $('#copy-code').onclick = async (ev) => { try { await navigator.clipboard.writeText(code); } catch { $('#gs-code').select(); document.execCommand('copy'); } ev.currentTarget.innerHTML = '<i class="ti ti-check me-1"></i>Copiado'; };
    $('#dep-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const id = G.parseDep($('#dep-url').value), msg = $('#dep-msg');
      if (!id) { msg.innerHTML = '<div class="text-danger">Esa no parece la URL de la aplicación web. Tiene que terminar en /exec.</div>'; return; }
      busy(ev.submitter, true);
      try { const r = await G.script(id, { a: 'ping' }); if (!r.gestionado) throw new Error('La URL respondió, pero no es el conector de Gestionado.');
        await D.saveSettings({ dep: id }); setFlash('success', 'Conector verificado y guardado.'); go('#/'); }
      catch (err) { busy(ev.submitter, false); msg.innerHTML = `<div class="text-danger">No pudimos verificar el conector: ${e(err.message)} Revisá que el acceso sea «Cualquier usuario».</div>`; }
    };
  }

  // ---------- Rutas ----------
  const inst = G.instViews({ view, page, header, busy, setFlash, go, dep });
  async function route() {
    if (!G.auth.connected()) {
      if (G.auth.configured() && G.auth.remembered()) { loading(); await G.auth.connect(false); }
      renderUser();
      if (!G.auth.connected()) return viewLogin(false);
    }
    renderUser(); renderNav();
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    loading();
    try {
      if (!parts.length) await viewDashboard();
      else if (parts[0] === 'p' && parts[1]) await viewProject(parts[1]);
      else if (parts[0] === 'm' && parts[2] === 'edit') await viewEdit(parts[1]);
      else if (parts[0] === 'm' && parts[2] === 'cartel') await viewPoster(parts[1]);
      else if (parts[0] === 'm' && parts[1]) await viewModule(parts[1]);
      else if (parts[0] === 'conector') await viewConnector();
      else if (parts[0] === 'i') await inst(parts[1]);
      else go('#/');
      if (!space || !spaceAsked || ['i', 'conector'].includes(parts[0])) { spaceAsked = true; loadSpace(); }
    } catch (err) {
      if (err.auth) { renderUser(); return viewLogin(false); }
      console.error(err);
      view.innerHTML = `<div class="container container-tight py-5">${G.message('alert-triangle', 'danger', 'Algo salió mal', err.message || 'Probá de nuevo en unos minutos.')}<div class="text-center mt-3"><a class="btn" href="#/">Volver al panel</a></div></div>`;
    }
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  G.sideToggle();
  route();
})();
