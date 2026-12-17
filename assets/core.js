// Utilidades compartidas por el panel y las páginas públicas.
(function () {
  'use strict';
  const G = (window.G = { cfg: window.GESTIONADO || {} });
  G.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const e = G.esc;
  G.$ = (s, el) => (el || document).querySelector(s);
  G.$$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  G.BLANK = 'Voto en blanco';
  G.FIELD_TYPES = { text: 'Texto corto', textarea: 'Texto largo', email: 'Correo electrónico', tel: 'Teléfono', number: 'Número', date: 'Fecha',
    select: 'Lista desplegable', radio: 'Opción única', checkbox: 'Casilla de aceptación', horario: 'Disponibilidad horaria' };
  // Grilla semanal por defecto del campo «Disponibilidad horaria».
  G.HORARIO_DEFAULT = { days: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'], periods: Array.from({ length: 10 }, (_, i) => ({ name: String(i + 1), start: '', end: '' })) };
  G.TYPE_META = {
    form: { label: 'Formulario', icon: 'forms', sheet: 'Respuestas' },
    turnos: { label: 'Agenda de turnos', icon: 'calendar-time', sheet: 'Respuestas' },
    votacion: { label: 'Votación', icon: 'checkbox', sheet: 'Padrón' },
  };
  // Bloques de la página pública de una agenda, en su orden por defecto.
  G.TURNOS_BLOCKS = { info: 'Aviso importante', files: 'Archivos para descargar', slots: 'Elegir día y horario', fields: 'Datos de quien reserva', docs: 'Qué hay que llevar' };
  G.layout = (c) => { const all = Object.keys(G.TURNOS_BLOCKS), own = [...new Set((c && c.layout) || [])].filter((k) => G.TURNOS_BLOCKS[k]); return own.concat(all.filter((k) => !own.includes(k))); };
  // Institución: módulos que se pueden habilitar y roles de sus miembros.
  G.MODULES = {
    inventario: { label: 'Inventario', icon: 'box-seam', text: 'Elementos de cada laboratorio con categorías, ubicación, fotos, altas y bajas.' },
    solicitudes: { label: 'Solicitudes de práctica', icon: 'clipboard-list', text: 'Los docentes piden materiales por día y hora; quien prepara los deja listos y avisa por correo.' },
    bitacora: { label: 'Bitácora', icon: 'notebook', text: 'Registro de prácticas preparadas, reparaciones, mantenimiento y orden.' },
  };
  G.ROLES = {
    Docente: 'Consulta el inventario y pide materiales para sus prácticas.',
    Preparador: 'Además mantiene el inventario, prepara las solicitudes y lleva la bitácora de sus laboratorios.',
    Admin: 'Como Preparador, pero en todos los laboratorios.',
  };
  G.CONNECTOR = 4; // versión del conector que necesita esta versión del sitio
  G.RESERVED = ['app', 'r', 'e', 'assets', 'vendor', 'privacidad', 'condiciones', 'plantillas', 'apps-script', 'test', 'secretaria', 'horarios', 'www', 'admin', 'index', '404'];
  // Sistemas de una institución: cada uno se abre aparte, con su propio menú.
  G.SYSTEMS = {
    lab: { label: 'Laboratorio', path: 'laboratorio', icon: 'flask', text: 'Solicitudes de práctica: los docentes reservan materiales por día y hora, y quien prepara lleva la bitácora.', modules: ['solicitudes', 'bitacora'] },
    inv: { label: 'Inventario', path: 'inventario', icon: 'box-seam', text: 'Elementos de cada laboratorio con categorías, ubicación, fotos, altas y bajas.', modules: ['inventario'] },
  };
  G.spaceUrl = (dep, id, sys) => new URL(`../e/?d=${dep}&i=${id}${sys ? '&s=' + sys : ''}`, location.href).href;
  // Botón que oculta o muestra la barra lateral en pantallas grandes; recuerda la elección.
  G.sideToggle = () => {
    const b = G.$('#side-toggle'); if (!b) return;
    const set = (off) => { document.body.classList.toggle('side-off', off); b.setAttribute('aria-expanded', String(!off)); b.title = off ? 'Mostrar el menú' : 'Ocultar el menú'; b.setAttribute('aria-label', b.title);
      b.innerHTML = `<i class="ti ti-layout-sidebar-left-${off ? 'expand' : 'collapse'}"></i>`; };
    set(localStorage.getItem('gst-side') === 'off');
    b.onclick = () => { const off = !document.body.classList.contains('side-off'); localStorage.setItem('gst-side', off ? 'off' : 'on'); set(off); };
  };
  G.STATUS = { draft: { label: 'Borrador', color: 'secondary' }, open: { label: 'Abierto', color: 'green' }, closed: { label: 'Cerrado', color: 'red' } };

  G.dayLabel = (iso, long = true) => {
    const s = new Intl.DateTimeFormat('es-UY', { timeZone: 'UTC', weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short' }).format(new Date(iso + 'T12:00:00Z'));
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  G.slotTimes = (c) => {
    const out = new Set(), step = Math.max(5, Number(c.slotMinutes) || 15);
    for (const r of c.ranges || []) for (let t = toMin(r.from); t + step <= toMin(r.to); t += step) out.add(String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'));
    return [...out].sort();
  };
  G.turnosState = (c, taken = {}) => {
    const times = G.slotTimes(c), cap = Math.max(1, Number(c.capacity) || 1);
    const days = (c.dates || []).map((date) => {
      const slots = times.map((time) => { const used = taken[`${date} ${time}`] || 0; return { time, used, free: Math.max(0, cap - used) }; });
      return { date, label: G.dayLabel(date), short: G.dayLabel(date, false), slots, used: slots.reduce((a, s) => a + s.used, 0), total: slots.length * cap };
    });
    return { days, times, cap, used: days.reduce((a, d) => a + d.used, 0), total: days.reduce((a, d) => a + d.total, 0) };
  };
  G.headers = (type, config) => {
    const labels = (config.fields || []).map((f) => f.label);
    return type === 'turnos' ? ['Fecha de registro', 'Código', 'Día', 'Hora', ...labels] : ['Fecha de registro', ...labels];
  };
  G.tally = (config, counts = {}) => {
    const opts = [...(config.options || []), ...(config.allowBlank ? [G.BLANK] : [])], total = opts.reduce((a, o) => a + (counts[o] || 0), 0);
    return { total, rows: opts.map((o) => ({ option: o, votes: counts[o] || 0, pct: total ? Math.round(((counts[o] || 0) / total) * 1000) / 10 : 0 })) };
  };

  // ---- Campos de formulario público ----
  // Disponibilidad horaria: un carácter por módulo (s puedo, p prefiero que no, n no puedo), días separados por «|».
  const H_STATES = { s: { text: 'puedo', sym: '✓' }, p: { text: 'prefiero que no', sym: '~' }, n: { text: 'no puedo', sym: '✕' } };
  const hDims = (f) => ({ days: (Array.isArray(f && f.days) ? f.days : []).slice(0, 7), periods: (Array.isArray(f && f.periods) ? f.periods : []).slice(0, 20) });
  G.horarioValid = (v, f) => { const { days, periods } = hDims(f); return days.length > 0 && periods.length > 0 && new RegExp(`^[spn]{${periods.length}}(\\|[spn]{${periods.length}}){${days.length - 1}}$`).test(String(v == null ? '' : v)); };
  G.horarioEmpty = (f) => { const { days, periods } = hDims(f); return days.map(() => 's'.repeat(periods.length)).join('|'); };
  // Resumen legible: «Lu: no 1-3 · Vi: prefiere no 9-10» o «Sin restricciones».
  G.horarioText = (value, field) => {
    const v = String(value == null ? '' : value).trim();
    if (!v) return '';
    if (!/^[spn]+(\|[spn]+)*$/.test(v)) return v;
    const { days, periods } = hDims(field), words = { p: 'prefiere no', n: 'no' };
    const pn = (j) => String((periods[j] && periods[j].name) || j + 1), out = [];
    v.split('|').forEach((row, d) => {
      const parts = [];
      for (let j = 0; j < row.length; j++) {
        const c = row[j]; if (c === 's') continue;
        let k = j; while (k + 1 < row.length && row[k + 1] === c) k++;
        parts.push(`${words[c]} ${k > j ? pn(j) + '-' + pn(k) : pn(j)}`); j = k;
      }
      if (parts.length) out.push(`${String(days[d] || 'Día ' + (d + 1)).slice(0, 2)}: ${parts.join(', ')}`);
    });
    return out.length ? out.join(' · ') : 'Sin restricciones';
  };
  const horarioHtml = (f, v, err) => {
    const { days, periods } = hDims(f), id = e(f.id), rows = (G.horarioValid(v, f) ? String(v) : G.horarioEmpty(f)).split('|');
    if (!days.length || !periods.length) return `<div class="mb-3"><div class="form-label">${e(f.label)}</div><div class="text-secondary">Esta grilla todavía no tiene días ni módulos.</div></div>`;
    const cell = (d, j) => { const s = rows[d][j], pre = `${days[d]}, módulo ${periods[j].name || j + 1}`;
      return `<td><button type="button" class="horario-cell" data-hs="${s}" data-pre="${e(pre)}" aria-label="${e(pre + ': ' + H_STATES[s].text)}">${H_STATES[s].sym}</button></td>`; };
    return `<div class="mb-3 horario-field" data-horario><div class="form-label ${f.required ? 'required' : ''}" id="${id}-l">${e(f.label)}</div>
      <input type="hidden" name="${id}" value="${e(rows.join('|'))}">
      <div class="horario-legend" aria-hidden="true">${Object.entries(H_STATES).map(([k, s]) => `<span><span class="horario-cell" data-hs="${k}">${s.sym}</span> ${s.text.charAt(0).toUpperCase() + s.text.slice(1)}</span>`).join('')}</div>
      <div class="form-hint mb-2">Tocá cada casilla para cambiarla: puedo → prefiero que no → no puedo.</div>
      <div class="horario-scroll ${err ? 'is-invalid' : ''}" role="group" aria-labelledby="${id}-l" tabindex="0"><table class="horario-grid"><thead><tr><th scope="col">Día</th>
        ${periods.map((p, j) => `<th scope="col">${e(p.name || j + 1)}${p.start || p.end ? `<small>${e(p.start || '')} - ${e(p.end || '')}</small>` : ''}</th>`).join('')}<th scope="col">Todo el día</th></tr></thead>
        <tbody>${days.map((day, d) => `<tr><th scope="row">${e(day)}</th>${periods.map((_, j) => cell(d, j)).join('')}
          <td><button type="button" class="btn btn-sm horario-all" data-hall aria-label="${e(day)}: cambiar todo el día">Todo</button></td></tr>`).join('')}</tbody></table></div>
      ${err ? `<div class="invalid-feedback d-block">${e(err)}</div>` : ''}</div>`;
  };
  // Un solo listener para todas las grillas: cada casilla rota s → p → n → s y actualiza el campo oculto.
  document.addEventListener('click', (ev) => {
    const t = ev.target instanceof Element ? ev.target : null, btn = t && t.closest('button.horario-cell, button.horario-all'), box = btn && btn.closest('[data-horario]');
    if (!box) return;
    const next = (s) => ({ s: 'p', p: 'n', n: 's' })[s] || 's';
    const set = (b, s) => { b.dataset.hs = s; b.textContent = H_STATES[s].sym; b.setAttribute('aria-label', `${b.dataset.pre}: ${H_STATES[s].text}`); };
    if (btn.classList.contains('horario-cell')) set(btn, next(btn.dataset.hs));
    else { const cells = G.$$('button.horario-cell', btn.closest('tr')), first = cells[0] ? cells[0].dataset.hs : 's', s = cells.every((b) => b.dataset.hs === first) ? next(first) : 'n'; cells.forEach((b) => set(b, s)); }
    const input = G.$('input[type=hidden]', box);
    if (input) input.value = G.$$('tbody tr', box).map((tr) => G.$$('button.horario-cell', tr).map((b) => b.dataset.hs).join('')).join('|');
  });
  G.fieldHtml = (f, v = '', err = '') => {
    if (f.type === 'horario') return horarioHtml(f, v, err);
    const req = f.required ? 'required' : '', inv = err ? 'is-invalid' : '';
    let body;
    if (f.type === 'checkbox') {
      body = `<label class="form-check"><input class="form-check-input ${inv}" type="checkbox" name="${f.id}" value="1" ${v ? 'checked' : ''} ${req}>
        <span class="form-check-label ${f.required ? 'required' : ''}">${e(f.label)}</span></label>`;
    } else {
      const label = `<label class="form-label ${f.required ? 'required' : ''}" for="${f.id}">${e(f.label)}</label>`;
      if (f.type === 'textarea') body = `${label}<textarea class="form-control ${inv}" id="${f.id}" name="${f.id}" rows="4" ${req}>${e(v)}</textarea>`;
      else if (f.type === 'select') body = `${label}<select class="form-select ${inv}" id="${f.id}" name="${f.id}" ${req}><option value="">Elegí una opción…</option>${(f.options || []).map((o) => `<option ${v === o ? 'selected' : ''}>${e(o)}</option>`).join('')}</select>`;
      else if (f.type === 'radio') body = label + (f.options || []).map((o) => `<label class="form-check"><input class="form-check-input" type="radio" name="${f.id}" value="${e(o)}" ${v === o ? 'checked' : ''} ${req}><span class="form-check-label">${e(o)}</span></label>`).join('');
      else body = `${label}<input class="form-control ${inv}" id="${f.id}" name="${f.id}" value="${e(v)}" ${req} type="${({ email: 'email', tel: 'tel', date: 'date' })[f.type] || 'text'}" ${f.type === 'number' ? 'inputmode="decimal"' : ''} autocomplete="${({ email: 'email', tel: 'tel' })[f.type] || 'off'}">`;
    }
    return `<div class="mb-3">${body}${err ? `<div class="invalid-feedback d-block">${e(err)}</div>` : ''}</div>`;
  };
  G.readFields = (fields, form) => {
    const fd = new FormData(form), out = {};
    for (const f of fields) out[f.id] = fd.get(f.id) || '';
    return out;
  };

  // ---- Piezas visuales ----
  G.stat = (label, value, hint, pct) => `<div class="col-sm-6 col-lg-3"><div class="card card-sm h-100"><div class="card-body">
    <div class="text-secondary small text-uppercase fw-bold">${e(label)}</div><div class="h1 mb-0 mt-1">${e(value)}</div>
    ${hint ? `<div class="text-secondary small">${e(hint)}</div>` : ''}
    ${pct != null ? `<div class="progress progress-sm mt-2"><div class="progress-bar" style="width:${pct}%" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"></div></div>` : ''}</div></div></div>`;
  G.resultsHtml = (results) => {
    const top = Math.max(1, ...results.rows.map((x) => x.votes));
    return `<div class="hbars">${results.rows.map((x) => `<div class="hbar-row" title="${e(x.option)}: ${x.votes} ${x.votes === 1 ? 'voto' : 'votos'} (${x.pct} %)">
      <div class="d-flex justify-content-between mb-1"><span class="${x.option === G.BLANK ? 'text-secondary fst-italic' : 'fw-medium'}">${e(x.option)}</span><span><strong>${x.votes}</strong> <span class="text-secondary">· ${x.pct} %</span></span></div>
      <div class="hbar-track"><div class="hbar-fill ${x.option === G.BLANK ? 'hbar-muted' : ''}" style="width:${(x.votes / top) * 100}%"></div></div></div>`).join('')}</div>`;
  };
  G.message = (icon, tone, title, text) => `<div class="card card-md"><div class="card-body text-center py-5">
    <span class="avatar avatar-xl rounded-circle bg-${tone}-lt mb-3"><i class="ti ti-${icon} fs-1"></i></span><h1 class="h2">${e(title)}</h1><p class="text-secondary mb-0">${e(text)}</p></div></div>`;
  G.toCsv = (rows) => '﻿' + rows.map((r) => r.map((v) => { const s = String(v == null ? '' : v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
  G.download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  G.qrSvg = (text) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); };

  // ---- Conector (Apps Script del organizador) ----
  G.scriptUrl = (dep) => `https://script.google.com/macros/s/${dep}/exec`;
  G.parseDep = (s) => { const m = String(s || '').match(/\/s\/([\w-]{20,})\/(exec|dev)/) || String(s || '').trim().match(/^([\w-]{40,})$/); return m ? m[1] : null; };
  // text/plain evita la verificación previa de CORS, que Apps Script no responde.
  G.script = async (dep, body) => {
    let r;
    try { r = await fetch(G.scriptUrl(dep), { method: 'POST', body: JSON.stringify(body), redirect: 'follow' }); }
    catch { throw new Error('No pudimos conectar. Revisá tu conexión a internet e intentá de nuevo.'); }
    let j; try { j = await r.json(); } catch { throw new Error('El servicio no respondió como esperábamos. Intentá de nuevo en unos minutos.'); }
    if (!j.ok) throw Object.assign(new Error(j.error || 'No pudimos completar la operación.'), { fields: j.fields || null, code: j.code || null });
    return j;
  };
  /** Instituciones donde este correo está habilitado para IT (se compara la huella del correo, no el correo). */
  G.itSpaces = async (email) => {
    try {
      const mail = String(email || '').trim().toLowerCase(); if (!mail) return [];
      const list = await (await fetch(new URL('../instituciones.json', location.href), { cache: 'no-store' })).json();
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mail)))).map((x) => x.toString(16).padStart(2, '0')).join('');
      return Object.keys(list).filter((k) => /^[a-z0-9-]+$/.test(k) && list[k] && list[k].it && Array.isArray(list[k].it.miembros) && list[k].it.miembros.includes(hash))
        .map((k) => ({ slug: k, name: String(list[k].it.nombre || k), url: new URL(`../e/it/?k=${k}`, location.href).href }));
    } catch { return []; }
  };
  G.publicUrl = (dep, id) => new URL(`../r/?d=${dep}&m=${id}`, location.href).href;
})();
