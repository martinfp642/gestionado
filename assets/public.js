// Página pública: quien recibe el enlace completa el formulario, reserva un turno o vota.
// No requiere cuenta ni inicio de sesión.
(function () {
  'use strict';
  const G = window.G, e = G.esc, $ = G.$, $$ = G.$$, root = $('#public');
  const q = new URLSearchParams(location.search), dep = G.parseDep(q.get('d') || ''), mid = q.get('m') || '';
  // Vista previa: el panel la abre en un marco y le pasa el borrador. Nada sale de este navegador.
  const preview = q.get('preview') === '1', sim = { meta: null, taken: {} };
  const simFail = (msg, fields) => Object.assign(new Error(msg), { fields: fields || null });
  function simValidate(fields, body = {}) {
    const errors = {};
    (fields || []).forEach((f) => {
      const v = f.type === 'checkbox' ? (body[f.id] ? 'Sí' : '') : String(body[f.id] == null ? '' : body[f.id]).trim();
      if (!v) { if (f.required) errors[f.id] = 'Este dato es obligatorio.'; return; }
      if (f.type === 'horario' && !G.horarioValid(v, f)) errors[f.id] = 'Marcá tu disponibilidad en la grilla.';
      if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) errors[f.id] = 'El correo no parece válido.';
      if (f.type === 'number' && !/^-?\d+([.,]\d+)?$/.test(v)) errors[f.id] = 'Ingresá un número.';
    });
    if (Object.keys(errors).length) throw simFail('Revisá los datos marcados.', errors);
  }
  // Imita al conector, con las mismas reglas, sin guardar nada.
  async function simCall(a, x = {}) {
    await new Promise((r) => setTimeout(r, 200));
    const c = sim.meta.config;
    if (a === 'info') return { ...sim.meta, status: 'open', taken: sim.taken, vote: { total: 0, voted: 0 } };
    if (a === 'submit') { simValidate(c.fields, x.values); return {}; }
    if (a === 'book') {
      simValidate(c.fields, x.values);
      if ((sim.taken[x.slot] || 0) >= Math.max(1, Number(c.capacity) || 1)) throw simFail('Ese horario se acaba de completar. Elegí otro, por favor.');
      sim.taken[x.slot] = (sim.taken[x.slot] || 0) + 1; const [date, time] = x.slot.split(' '); return { code: 'PRUEBA', date, time };
    }
    if (a === 'voteVerify') { if (x.code !== '123456') throw simFail('El código no es correcto. En la simulación es 123456.'); return { token: 'simulado' }; }
    return {};
  }
  const call = preview ? simCall : (a, extra) => G.script(dep, { a, m: mid, ...extra });
  const simBanner = () => (preview && sim.meta ? `<div class="alert alert-warning d-print-none py-2 small" role="note"><i class="ti ti-flask me-1"></i><strong>Simulación.</strong> Probala como la va a ver la gente: nada de lo que completes se guarda${sim.meta.type === 'votacion' ? ', no se envían correos y el código de verificación es <strong>123456</strong>' : ''}.</div>` : '');
  const show = (html, wide) => { root.className = `container ${wide ? 'container-narrow' : 'container-tight'} py-4`; root.innerHTML = simBanner() + html + '<div class="text-center text-secondary small mt-3">Hecho con <a href="../" class="text-reset fw-medium">gestionado</a></div>'; window.scrollTo(0, 0); };
  const busy = (btn, on) => { if (btn) { btn.disabled = on; btn.classList.toggle('btn-loading', on); } };
  const errBox = (msg) => (msg ? `<div class="alert alert-danger" role="alert">${e(msg)}</div>` : '');
  const intro = (m) => `<h1 class="h2 mb-1">${e(m.title)}</h1>${m.description ? `<p class="text-secondary pre-line">${e(m.description)}</p>` : ''}`;
  const fieldsHtml = (fields, values, errors) => fields.map((f) => G.fieldHtml(f, values[f.id], (errors || {})[f.id])).join('');

  // Archivos para descargar: botones grandes, un clic cada uno.
  const downloads = (c, title) => ((c.links || []).length ? `<div class="card downloads my-3"><div class="card-body">
    <h3 class="card-title mb-1"><i class="ti ti-file-download me-1"></i>${title}</h3>
    <p class="mb-3">${e(c.linksNote || 'Podés descargar estos archivos.')}</p>
    <div class="row g-2">${c.links.map((l) => `<div class="col-sm"><a class="btn btn-primary btn-lg w-100" href="${e(l.url)}" download target="_blank" rel="noopener"><i class="ti ti-download me-2"></i>${e(l.label)}</a></div>`).join('')}</div>
    </div></div>` : '');

  function closed(m) {
    show(m.status === 'draft' ? G.message('clock', 'secondary', 'Todavía no está disponible', 'Esta página aún no fue publicada por quien la organiza.')
      : G.message('lock', 'secondary', 'Ya no recibe respuestas', `«${m.title}» fue cerrado por quien lo organiza.`));
  }

  // ---------- Formulario ----------
  function viewForm(m, values = {}, error = null) {
    show(`<form class="card card-md" novalidate><div class="card-status-top bg-primary"></div><div class="card-body">${intro(m)}${errBox(error && error.message)}
      ${fieldsHtml(m.config.fields, values, error && error.fields)}</div><div class="card-footer text-end"><button class="btn btn-primary"><i class="ti ti-send me-1"></i>Enviar</button></div></form>`, true);
    $('form', root).onsubmit = async (ev) => {
      ev.preventDefault(); busy(ev.submitter, true);
      const vals = G.readFields(m.config.fields, ev.target);
      try { await call('submit', { values: vals }); show(G.message('circle-check', 'success', '¡Respuesta enviada!', `Gracias. Tu respuesta a «${m.title}» quedó registrada.`)); }
      catch (err) { viewForm(m, vals, err); }
    };
  }

  // ---------- Turnos ----------
  function viewTurnos(m, values = {}, chosen = '', error = null) {
    const c = m.config, s = G.turnosState(c, m.taken || {});
    const active = (s.days.find((d) => chosen.startsWith(d.date)) || s.days.find((d) => d.used < d.total) || s.days[0] || {}).date;
    const order = G.layout(c), step = (k) => (order.indexOf(k) < order.indexOf(k === 'slots' ? 'fields' : 'slots') ? 1 : 2);
    const blocks = {
      info: () => (c.info ? `<div class="alert alert-info mt-3"><div class="d-flex"><i class="ti ti-info-circle fs-2 me-2"></i><div class="pre-line">${e(c.info)}</div></div></div>` : ''),
      files: () => downloads(c, 'Fichas para descargar (opcional)'),
      slots: () => `<h3 class="mt-4"><span class="badge bg-primary text-primary-fg me-2">${step('slots')}</span>Elegí día y horario</h3>
      ${s.used >= s.total ? '<div class="alert alert-warning">No quedan turnos disponibles.</div>' : ''}
      <ul class="nav nav-pills day-pills mb-3" role="tablist">${s.days.map((d) => { const left = d.total - d.used; return `<li class="nav-item" role="presentation"><button type="button" class="nav-link ${d.date === active ? 'active' : ''}" data-day="${d.date}" role="tab" aria-selected="${d.date === active}">
        <span class="fw-medium">${e(d.label)}</span><span class="small d-block opacity-75">${left ? `${left} ${left === 1 ? 'lugar' : 'lugares'}` : 'Completo'}</span></button></li>`; }).join('')}</ul>
      ${s.days.map((d) => `<div class="slot-grid" data-pane="${d.date}" ${d.date === active ? '' : 'hidden'}>${d.slots.map((x) => { const val = `${d.date} ${x.time}`; return `<label class="slot ${x.free ? '' : 'slot-full'}">
        <input type="radio" name="slot" value="${val}" ${x.free ? '' : 'disabled'} ${chosen === val ? 'checked' : ''}><span class="slot-box"><span class="slot-time">${x.time}</span>
        <span class="slot-left">${x.free ? (s.cap > 1 ? `${x.free} de ${s.cap}` : 'Libre') : 'Completo'}</span></span></label>`; }).join('')}</div>`).join('')}`,
      fields: () => `<h3 class="mt-4"><span class="badge bg-primary text-primary-fg me-2">${step('fields')}</span>Tus datos</h3>${fieldsHtml(c.fields, values, error && error.fields)}`,
      docs: () => ((c.docs || []).length ? `<h3 class="mt-4"><i class="ti ti-clipboard-list me-1"></i>Qué tenés que llevar</h3><ul class="mb-3">${c.docs.map((d) => `<li>${e(d)}</li>`).join('')}</ul>` : ''),
    };
    show(`<form class="card card-md" novalidate><div class="card-status-top bg-primary"></div><div class="card-body">${intro(m)}${errBox(error && error.message)}
      ${order.map((k) => blocks[k]()).join('')}
      </div><div class="card-footer text-end"><button class="btn btn-primary"><i class="ti ti-calendar-check me-1"></i>Reservar turno</button></div></form>`, true);
    $$('[data-day]', root).forEach((b) => { b.onclick = () => {
      $$('[data-day]', root).forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-selected', x === b); });
      $$('[data-pane]', root).forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.day; });
    }; });
    $('form', root).onsubmit = async (ev) => {
      ev.preventDefault();
      const vals = G.readFields(c.fields, ev.target), slot = (new FormData(ev.target).get('slot')) || '';
      if (!slot) return viewTurnos(m, vals, '', { message: 'Elegí un día y un horario.' });
      busy(ev.submitter, true);
      try {
        const r = await call('book', { slot, values: vals });
        show(`<div class="card card-md"><div class="card-status-top bg-success"></div><div class="card-body text-center py-4"><span class="avatar avatar-xl rounded-circle bg-success-lt mb-3"><i class="ti ti-calendar-check fs-1"></i></span>
          <h1 class="h2">¡Turno reservado!</h1><p class="text-secondary">${e(m.title)}</p><div class="display-6 fw-bold">${e(r.time)} h</div><div class="fs-3 mb-3">${e(G.dayLabel(r.date))}</div>
          <div class="text-secondary small">Código de reserva</div><div class="fs-2 font-monospace fw-bold mb-3">${e(r.code)}</div><button class="btn d-print-none" id="print"><i class="ti ti-printer me-1"></i>Imprimir o guardar</button></div>
          ${(c.links || []).length ? `<div class="card-body d-print-none">${downloads(c, 'Fichas para descargar (opcional)')}</div>` : ''}
          ${(c.docs || []).length ? `<div class="card-body"><h3 class="card-title">Recordá llevar</h3><ul class="mb-0">${c.docs.map((d) => `<li>${e(d)}</li>`).join('')}</ul></div>` : ''}</div>`);
        $('#print').onclick = () => window.print();
      } catch (err) {
        // Refresca la ocupación: puede haberse completado la franja mientras la persona escribía.
        try { m.taken = (await call('info')).taken || m.taken; } catch { /* se mantiene la anterior */ }
        viewTurnos(m, vals, err.fields ? slot : '', err);
      }
    };
  }

  // ---------- Votación ----------
  const vote = { email: '', token: '', choice: '' };
  const voteCard = (m, step, body) => `<div class="card card-md"><div class="card-status-top bg-primary"></div><div class="card-body">
    <div class="text-secondary small text-uppercase fw-bold mb-1"><i class="ti ti-shield-lock me-1"></i>Votación anónima</div><h1 class="h2 mb-3">${e(m.title)}</h1>
    ${step ? `<ul class="steps steps-counter my-4">${['Identificación', 'Código', 'Boleta', 'Confirmación'].map((s, i) => `<li class="step-item ${i + 1 === step ? 'active' : ''}"><span class="d-none d-sm-inline">${s}</span></li>`).join('')}</ul>` : ''}${body}</div></div>`;
  function voteEmail(m, error) {
    show(voteCard(m, 1, `${m.description ? `<p class="text-secondary pre-line">${e(m.description)}</p>` : ''}<form novalidate><label class="form-label required" for="email">Tu correo electrónico</label>
      <input class="form-control ${error ? 'is-invalid' : ''}" type="email" id="email" value="${e(vote.email)}" placeholder="nombre@ejemplo.com" autocomplete="email" required>${error ? `<div class="invalid-feedback d-block">${e(error)}</div>` : ''}
      <div class="form-hint">Usá el correo con el que figurás en el padrón. Te vamos a enviar un código de verificación.</div><button class="btn btn-primary w-100 mt-3">Enviarme el código</button></form>
      <div class="alert alert-secondary mt-4 mb-0 small"><i class="ti ti-eye-off me-1"></i>Tu correo solo se usa para comprobar que estás habilitado y que votás una única vez. No se guarda ningún dato que relacione tu voto con vos.</div>`));
    $('form', root).onsubmit = async (ev) => {
      ev.preventDefault(); vote.email = $('#email').value.trim().toLowerCase(); busy(ev.submitter, true);
      try { await call('voteCode', { email: vote.email }); voteCode(m); } catch (err) { voteEmail(m, err.message); }
    };
  }
  function voteCode(m, error) {
    show(voteCard(m, 2, `<p>Si «${e(vote.email)}» figura en el padrón, te enviamos un código de 6 dígitos. Puede tardar un minuto; revisá también la carpeta de spam.</p>
      <form novalidate><label class="form-label required" for="code">Código de verificación</label><input class="form-control form-control-lg text-center font-monospace code-input ${error ? 'is-invalid' : ''}" id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
      ${error ? `<div class="invalid-feedback d-block">${e(error)}</div>` : ''}<button class="btn btn-primary w-100 mt-3">Verificar</button></form>
      <div class="text-center mt-3"><button class="btn btn-link" id="back">Usar otro correo o pedir un código nuevo</button></div>`));
    $('#code').oninput = (ev) => { ev.target.value = ev.target.value.replace(/\D/g, ''); };
    $('#back').onclick = () => voteEmail(m);
    $('form', root).onsubmit = async (ev) => {
      ev.preventDefault(); busy(ev.submitter, true);
      try { vote.token = (await call('voteVerify', { email: vote.email, code: $('#code').value })).token; voteBallot(m); } catch (err) { voteCode(m, err.message); }
    };
  }
  function voteBallot(m, error) {
    const opts = [...m.config.options, ...(m.config.allowBlank ? [G.BLANK] : [])];
    show(voteCard(m, 3, `<h2 class="h3">${e(m.config.question)}</h2>${errBox(error)}<form><div class="form-selectgroup form-selectgroup-boxes d-flex flex-column">
      ${opts.map((o) => `<label class="form-selectgroup-item flex-fill"><input type="radio" name="choice" value="${e(o)}" class="form-selectgroup-input" ${vote.choice === o ? 'checked' : ''}>
        <div class="form-selectgroup-label d-flex align-items-center p-3"><div class="me-3"><span class="form-selectgroup-check"></span></div><div class="fs-3 ${o === G.BLANK ? 'text-secondary fst-italic' : 'fw-medium'}">${e(o)}</div></div></label>`).join('')}</div>
      <button class="btn btn-primary w-100 mt-3">Continuar</button><div class="form-hint text-center mt-2">Todavía no se emite el voto: vas a poder revisarlo antes.</div></form>`));
    $('form', root).onsubmit = (ev) => {
      ev.preventDefault(); const ch = new FormData(ev.target).get('choice');
      if (!ch) return voteBallot(m, 'Elegí una opción para continuar.');
      vote.choice = ch; voteConfirm(m, 1);
    };
  }
  // Dos confirmaciones antes de emitir: revisar la opción y declarar expresamente.
  function voteConfirm(m, step, error) {
    show(voteCard(m, 4, `<div class="text-secondary small text-uppercase fw-bold">Confirmación ${step} de 2</div><h2 class="h3">${step === 1 ? 'Revisá tu voto' : 'Última confirmación'}</h2>
      <div class="card bg-primary-lt my-3"><div class="card-body text-center"><div class="small text-secondary">${e(m.config.question)}</div><div class="text-secondary mt-2">Vas a votar por</div><div class="display-6 fw-bold text-body">${e(vote.choice)}</div></div></div>${errBox(error)}
      ${step === 1 ? '<p>¿Es la opción que querés votar?</p><button class="btn btn-primary w-100" id="yes">Sí, es correcto</button>'
        : `<label class="form-check mb-3"><input class="form-check-input" type="checkbox" id="accept"><span class="form-check-label">Confirmo que quiero votar por <strong>${e(vote.choice)}</strong> y entiendo que, una vez emitido, el voto <strong>no se puede cambiar ni anular</strong>.</span></label>
           <button class="btn btn-primary w-100" id="cast"><i class="ti ti-mailbox me-1"></i>Emitir mi voto definitivamente</button>`}
      <button class="btn btn-link w-100 mt-2" id="change">No, quiero cambiar mi elección</button>`));
    $('#change').onclick = () => voteBallot(m);
    if (step === 1) $('#yes').onclick = () => voteConfirm(m, 2);
    else $('#cast').onclick = async (ev) => {
      if (!$('#accept').checked) return voteConfirm(m, 2, 'Marcá la casilla para confirmar tu voto.');
      busy(ev.currentTarget, true);
      try {
        await call('voteCast', { token: vote.token, choice: vote.choice });
        vote.token = ''; vote.choice = '';
        show(voteCard(m, 0, `<div class="text-center"><span class="avatar avatar-xl rounded-circle bg-success-lt mb-3"><i class="ti ti-circle-check fs-1"></i></span><h2>Tu voto fue emitido</h2>
          <p class="text-secondary mb-0">Quedó contado sin ningún dato que lo relacione con vos. Los resultados se publican en este mismo enlace cuando cierre la votación.</p></div>`));
      } catch (err) { voteConfirm(m, 2, err.message); }
    };
  }
  function voteResults(m) {
    const r = G.tally(m.config, m.results || {});
    show(voteCard(m, 0, `<span class="badge bg-red-lt mb-3">Votación cerrada</span><h2 class="h3">${e(m.config.question)}</h2>
      <p class="text-secondary">Votaron <strong>${r.total}</strong> de ${m.vote.total} personas habilitadas.</p>${G.resultsHtml(r)}`));
  }

  // ---------- Inicio ----------
  function start(m) {
    document.title = `${m.title} · Gestionado`;
    if (m.type === 'votacion') return m.status === 'closed' ? voteResults(m) : m.status === 'open' ? voteEmail(m) : closed(m);
    if (m.status !== 'open') return closed(m);
    if (m.type === 'turnos') return viewTurnos(m);
    viewForm(m);
  }
  if (preview) {
    if (window.parent === window) return show(G.message('eye', 'secondary', 'Vista previa', 'La vista previa se abre desde «Configurar», en el panel.'));
    window.addEventListener('message', (ev) => {
      if (ev.origin !== location.origin || ev.source !== window.parent || !ev.data || ev.data.gst !== 'preview') return;
      const y = ev.data.reset ? 0 : window.scrollY; sim.meta = ev.data.meta; if (ev.data.reset) sim.taken = {};
      vote.email = ''; vote.token = ''; vote.choice = '';
      start({ ...sim.meta, status: 'open', taken: sim.taken, vote: { total: 0, voted: 0 } }); window.scrollTo(0, y);
    });
    window.parent.postMessage({ gst: 'preview-ready' }, location.origin);
    return;
  }
  (async () => {
    if (!dep || !mid) return show(G.message('map-search', 'secondary', 'No encontramos esa página', 'Revisá que el enlace esté completo.'));
    let m;
    try { m = await call('info'); } catch (err) { return show(G.message('alert-triangle', 'danger', 'No pudimos abrir esta página', err.message)); }
    start(m);
  })();
})();
