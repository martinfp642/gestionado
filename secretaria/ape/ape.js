// Gestionado · Calendario de APE. Pantallas. Todo queda en este navegador: no se envía nada a ningún lado.
// SPDX-License-Identifier: GPL-3.0-or-later
(function () {
  'use strict';
  const M = window.ApeMotor, KEY = 'gst-ape', app = document.getElementById('app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'], SHORT = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];
  const nice = (d) => { const x = M.parse(d); return x ? SHORT[x.getDay()] + ' ' + x.getDate() + '/' + (x.getMonth() + 1) : ''; };
  const long = (d) => { const x = M.parse(d); return x ? DAYS[x.getDay()] + ' ' + x.getDate() + '/' + (x.getMonth() + 1) : 'Sin fecha'; };
  const hours = (b) => (b ? [b.start, b.end].filter(Boolean).join(' a ') : '');
  const byName = (a, b) => a.name.localeCompare(b.name, 'es');

  /** Febrero que viene, sin el lunes y martes de carnaval. */
  function february() {
    const now = new Date(), y = now.getMonth() > 1 ? now.getFullYear() + 1 : now.getFullYear();
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const easter = new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1, 12), carnival = [48, 47].map((n) => { const x = new Date(easter); x.setDate(x.getDate() - n); return M.iso(x); });
    const from = y + '-02-01', to = M.iso(new Date(y, 2, 0, 12));
    return { name: 'APE de febrero ' + y, from, to, skip: carnival.filter((x) => x >= from && x <= to) };
  }
  function fresh() { return Object.assign(M.empty(), february()); }
  let S; try { S = M.clean(JSON.parse(localStorage.getItem(KEY))); if (!S.from) Object.assign(S, february()); } catch (e) { S = fresh(); }
  const ui = { tab: 'fechas', sel: null, view: '', cards: 'student', find: '', by: 'grado', help: true };
  try { ui.help = localStorage.getItem(KEY + '-ayuda') !== 'no'; } catch (e) { /* queda a la vista */ }
  let timer = 0; const save = () => { clearTimeout(timer); timer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { say('No se pudo guardar en este navegador. Usá «Guardar archivo».'); } }, 300); };
  window.addEventListener('pagehide', () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ya se avisó */ } });
  let hide = 0; function say(t) { const el = document.getElementById('toast'); el.textContent = t; el.classList.add('ver'); clearTimeout(hide); hide = setTimeout(() => el.classList.remove('ver'), 6000); }
  const color = (a) => { let h = 0; for (const ch of M.norm(a.subject)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
  /** Saca del calendario lo que ya no existe (APE borrados, menos encuentros, bloques quitados). */
  function prune() { const ok = new Set(M.events(S).map((e) => e.key)); for (const k of Object.keys(S.place)) if (!ok.has(k) || S.place[k].block >= S.blocks.length) delete S.place[k]; if (ui.sel && !ok.has(ui.sel)) ui.sel = null; }

  // ───── pantallas
  const TABS = [['fechas', 'Días y horarios'], ['docentes', 'Docentes'], ['apes', 'APE'], ['estudiantes', 'Estudiantes'], ['calendario', 'Calendario'], ['fichas', 'Fichas']];
  /** La guía: qué se hace en cada paso y qué falta para darlo por terminado. */
  const GUIDE = {
    fechas: ['Elegí los días y las horas', ['Poné <b>desde</b> y <b>hasta</b> qué día hay APE y qué días de la semana se usan.', 'Agregá los días que <b>hay que evitar</b> (feriados, reuniones) y, si hace falta, algún día suelto.', 'Revisá los <b>horarios de cada día</b>: cada renglón es una «hora» en la que puede haber APE.']],
    docentes: ['Cargá a los docentes con sus horas', ['Escribí el nombre de cada docente y tocá «Agregar docente» (o pegá toda la lista).', 'Abrí a cada uno tocando su nombre. Si viene <b>solo en el horario que tuvo en el año</b>, tocá «Solo las horas que marque».', 'Marcá con ✓ las horas en las que viene. En las ✕ nunca se le va a poner nada.']],
    apes: ['Anotá cada APE', ['Un renglón por cada <b>materia y nivel</b>, con su docente. Si vas a pegar la lista de estudiantes con el docente, se crean solos en el paso 4 y acá solo los revisás.', 'En <b>«Cuánto»</b> poné las horas y elegí «por semana» si el docente tiene que cumplir esa carga cada semana.', 'Si esas horas son de mañana o de tarde, elegí el <b>turno</b>.']],
    estudiantes: ['Decí quién va a cada APE', ['Copiá de tu planilla las columnas <b>Estudiante, Grupo, Materia</b> y pegalas en el cuadro.', 'Tocá «Cargar la lista». Quien tiene varias materias aparece con varios APE.', 'Revisá la tabla de abajo: podés sumarle o quitarle un APE a cada estudiante.']],
    calendario: ['Armá el calendario', ['Tocá <b>«Armar el calendario»</b>: se ubican todas las horas sin que a nadie se le crucen.', 'Si algo queda <b>sin ubicar</b>, el cartel rojo dice qué choca. Arreglalo en el paso que corresponda y volvé a armar.', 'Para mover algo a mano: tocá la ficha y después el casillero. Con 📌 queda fija.']],
    fichas: ['Imprimí las fichas', ['Elegí si querés las fichas de <b>estudiantes</b> o de <b>docentes</b>.', 'Tocá «Imprimir» para tener una ficha por persona, o «Descargar planilla» para compartirla.', 'Guardá una copia con «Guardar archivo» (arriba a la derecha).']],
  };
  function progress() {
    const days = M.dates(S), evs = M.events(S), r = M.roster(S), placed = evs.filter((e) => S.place[e.key]).length, bad = Object.keys(M.check(S)).length, miss = {};
    if (!days.length) miss.fechas = 'elegir las fechas'; else if (S.blocks.some((b) => !b.start || !b.end)) miss.fechas = 'completar la hora de inicio y de fin de cada horario';
    const short = S.teachers.filter((t) => !M.teacherLoad(S, t.id).ok);
    if (!S.teachers.length) miss.docentes = 'agregar al menos un docente'; else if (short.length) miss.docentes = 'darle más horas a ' + short.map((t) => t.name).join(' y ') + ' (o bajar las horas de sus APE)';
    const noT = S.apes.filter((a) => !a.teacher).length, noS = S.apes.filter((a) => !a.subject).length, noN = S.apes.filter((a) => !a.meetings && !a.challenge).length;
    if (!S.apes.length) miss.apes = 'anotar al menos un APE (o pegar la lista en el paso 4)'; else if (noS) miss.apes = 'ponerle la materia a ' + noS + ' APE'; else if (noT) miss.apes = 'elegir el docente de ' + noT + ' APE'; else if (noN) miss.apes = 'poner cuántas horas tiene ' + noN + ' APE';
    const noE = S.apes.filter((a) => !r.get(a.id).length).length;
    if (!S.students.length) miss.estudiantes = 'cargar a los estudiantes'; else if (noE) miss.estudiantes = 'anotar estudiantes en ' + noE + ' APE que no tienen ninguno (o quitar esos APE)';
    if (!evs.length) miss.calendario = 'completar los pasos anteriores'; else if (!placed) miss.calendario = 'tocar «Armar el calendario»'; else if (placed < evs.length) miss.calendario = 'ubicar ' + (evs.length - placed) + ' que quedaron sin lugar'; else if (bad) miss.calendario = 'resolver ' + bad + ' coincidencias';
    if (miss.calendario) miss.fichas = 'terminar el calendario';
    return miss;
  }
  function render() {
    prune();
    const n = { fechas: M.dates(S).length, docentes: S.teachers.length, apes: S.apes.length, estudiantes: S.students.length, calendario: Object.keys(S.place).length };
    const miss = progress(), at = TABS.findIndex(([k]) => k === ui.tab), [title, list] = GUIDE[ui.tab], prev = TABS[at - 1], next = TABS[at + 1], todo = TABS.find(([k]) => miss[k] && k !== 'fichas');
    const blank = !S.teachers.length && !S.apes.length && !S.students.length;
    app.innerHTML = `<div class="cabeza"><input type="text" value="${esc(S.name)}" data-set="name" aria-label="Nombre del calendario" maxlength="120"></div>
      ${blank && ui.tab === 'fechas' ? `<div class="caja hola noimp"><h2>¿Primera vez? Son 6 pasos</h2><p>Vas de izquierda a derecha: días, docentes, APE, estudiantes, calendario y fichas. En cada paso te decimos qué hacer y qué falta. Si preferís verlo armado antes de cargar lo tuyo: <button class="btn chico" data-act="example">Ver un ejemplo</button></p></div>` : ''}
      <div class="tabs" role="tablist">${TABS.map(([k, t], i) => `<button role="tab" aria-selected="${ui.tab === k}" data-act="tab" data-v="${k}" title="${miss[k] ? 'Falta ' + esc(miss[k]) : 'Listo'}"><span class="paso ${miss[k] ? '' : 'ok'}">${miss[k] ? i + 1 : '✓'}</span>${t}${n[k] != null ? `<span class="n">${n[k]}</span>` : ''}</button>`).join('')}</div>
      <div class="guia noimp ${miss[ui.tab] ? '' : 'ok'}"><div class="fila"><b>Paso ${at + 1} de ${TABS.length} · ${title}</b><span class="hueco"></span><button class="btn chico" data-act="help">${ui.help ? 'Ocultar la ayuda' : '¿Qué hago acá?'}</button></div>
        ${ui.help ? `<ol>${list.map((x) => `<li>${x}</li>`).join('')}</ol>` : ''}
        <p class="estado">${miss[ui.tab] ? '<b>Te falta:</b> ' + esc(miss[ui.tab]) + '.' : ui.tab === 'fichas' ? '<b>✓ Todo listo.</b> Ya podés imprimir y repartir.' : '<b>✓ Este paso está listo.</b>' + (next ? ' Seguí con el paso ' + (at + 2) + '.' : '')}</p></div>
      ${({ fechas: vFechas, docentes: vDocentes, apes: vApes, estudiantes: vEstudiantes, calendario: vCalendario, fichas: vFichas })[ui.tab]()}
      <div class="fila pasos noimp">${prev ? `<button class="btn" data-act="go" data-to="${prev[0]}">← ${at}. ${prev[1]}</button>` : ''}<span class="hueco"></span>
        ${todo && todo[0] !== ui.tab && (!next || todo[0] !== next[0]) && TABS.indexOf(todo) < at ? `<button class="btn" data-act="go" data-to="${todo[0]}">Volver a lo que falta: ${TABS.indexOf(todo) + 1}. ${todo[1]}</button>` : ''}
        ${next ? `<button class="btn ${miss[ui.tab] ? '' : 'fuerte'}" data-act="go" data-to="${next[0]}">Siguiente: ${at + 2}. ${next[1]} →</button>` : ''}</div>`;
  }
  const chips = (list, act, cls) => list.map((d) => `<span class="chip ${cls || ''}">${esc(long(d))}<button data-act="${act}" data-v="${d}" aria-label="Quitar ${esc(long(d))}">×</button></span>`).join('') || '<span class="ayuda">Ninguno.</span>';

  function vFechas() {
    const days = M.dates(S), weeks = new Map();
    for (const d of days) { const x = M.parse(d), mon = new Date(x); mon.setDate(x.getDate() - ((x.getDay() + 6) % 7)); const k = M.iso(mon); if (!weeks.has(k)) weeks.set(k, []); weeks.get(k).push(d); }
    return `<div class="caja"><h2>¿Entre qué fechas?</h2>
      <div class="fila"><label>Desde<input type="date" value="${S.from}" data-set="from"></label><label>Hasta<input type="date" value="${S.to}" data-set="to"></label>
        <span>${[1, 2, 3, 4, 5, 6].map((w) => `<label class="lado"><input type="checkbox" data-act="weekday" data-v="${w}" ${S.weekdays.includes(w) ? 'checked' : ''}>${DAYS[w]}</label>`).join(' ')}</span></div>
      <h3>Días a evitar</h3><p class="ayuda">Feriados, reuniones, exámenes: esos días no se pone nada.</p>
      <div class="fila"><input type="date" id="skip" min="${S.from}" max="${S.to}" aria-label="Día a evitar"><button class="btn" data-act="skip-add">Evitar este día</button></div><div>${chips(S.skip, 'skip-del')}</div>
      <h3 style="margin-top:.8rem">Días a agregar</h3><p class="ayuda">Un día suelto que sí se usa aunque no entre en lo de arriba (por ejemplo, un sábado).</p>
      <div class="fila"><input type="date" id="extra" aria-label="Día a agregar"><button class="btn" data-act="extra-add">Agregar este día</button></div><div>${chips(S.extra, 'extra-del', 'extra')}</div>
      <h3 style="margin-top:.8rem">Quedan ${days.length} días</h3><div class="semanas">${[...weeks.values()].map((w) => `<div>${w.map((d) => `<span class="chip dia ${S.extra.includes(d) ? 'extra' : ''}">${esc(nice(d))}</span>`).join('')}</div>`).join('') || '<span class="ayuda">Elegí las fechas.</span>'}</div></div>
    <div class="caja"><h2>Horarios de cada día</h2><p class="ayuda">Cada renglón es un turno en el que puede haber APE. Todos los días usan los mismos.</p>
      ${S.blocks.map((b, i) => `<div class="fila"><b>${i + 1}.</b><input type="time" value="${esc(b.start)}" data-block="${i}" data-k="start" aria-label="Empieza"> a <input type="time" value="${esc(b.end)}" data-block="${i}" data-k="end" aria-label="Termina">${S.blocks.length > 1 ? `<button class="btn chico rojo" data-act="block-del" data-v="${i}">Quitar</button>` : ''}</div>`).join('')}
      <button class="btn" data-act="block-add">Agregar horario</button></div>
    <div class="caja"><h2>Límites</h2>
      <div class="fila"><label>Máximo de APE distintos por estudiante en un día<input type="number" min="0" max="12" value="${S.maxDay}" data-num="maxDay"></label>
        <label>Máximo de APE a la misma hora<input type="number" min="0" max="99" value="${S.maxSame}" data-num="maxSame"></label></div>
      <p class="ayuda">0 = sin límite. El segundo sirve cuando hay pocos salones.</p></div>`;
  }

  function vDocentes() {
    const wd = S.weekdays.slice().sort(), used = (t) => S.apes.filter((a) => a.teacher === t.id).length;
    return `<div class="caja"><h2>Docentes y cuándo pueden</h2><p class="ayuda">Cargalos antes de armar. Tocá un casillero para cambiar si <b>puede</b> (✓) o <b>no puede</b> (✕) en ese horario; se respeta siempre.</p>
      <p class="ayuda"><b>Si cada docente viene solo en el horario que tuvo en el año:</b> abrí al docente, tocá «Solo las horas que marque» y después marcá sus horas. No se le pone nada en otro día.</p>
      <div class="fila"><input type="text" id="tname" placeholder="Apellido, Nombre" maxlength="120"><button class="btn" data-act="teacher-add">Agregar docente</button></div>
      <details><summary class="ayuda">Pegar varios de una vez</summary><textarea id="tmany" placeholder="Un docente por renglón"></textarea><button class="btn" data-act="teacher-many">Agregar todos</button></details></div>
    <div class="caja">${S.teachers.slice().sort(byName).map((t) => { const no = Object.keys(t.off).length + t.offDates.length, L = M.teacherLoad(S, t.id), need = L.need.m + L.need.t + L.need.x, split = (o) => [o.m ? o.m + ' de mañana' : '', o.t ? o.t + ' de tarde' : '', o.x ? o.x + ' en cualquier turno' : ''].filter(Boolean).join(', ');
        const carga = `Por semana tiene <b>${L.have.m + L.have.t}</b> horarios${L.have.m + L.have.t ? ' (' + split(L.have) + ')' : ''}` + (need ? ` y sus APE piden <b>${need}</b> horas (${split(L.need)}).` + (L.ok ? (need === L.have.m + L.have.t ? ' Justo: usa todas sus horas.' : '') : ' <b>No alcanza:</b> marcá más horarios o bajá las horas.') : '.');
        return `<details class="doc" ${ui.open === t.id ? 'open' : ''} data-open="${t.id}"><summary><b>${esc(t.name)}</b><span class="ayuda">${used(t)} APE · ${no ? (L.have.m + L.have.t) + ' horarios por semana' : 'puede siempre'}${L.ok ? '' : ' · <b class="falta">no le alcanzan las horas</b>'}</span></summary>
        <div class="fila"><label>Nombre<input type="text" value="${esc(t.name)}" data-teacher="${t.id}" maxlength="120"></label><button class="btn chico rojo" data-act="teacher-del" data-v="${t.id}">Quitar docente</button></div>
        <div class="fila"><button class="btn chico" data-act="off-all" data-v="${t.id}">Solo las horas que marque</button><button class="btn chico" data-act="off-none" data-v="${t.id}">Puede siempre</button></div>
        <p class="ayuda ${L.ok ? '' : 'falta'}">${carga}</p>
        <table class="disp"><thead><tr><th></th>${wd.map((w) => `<th>${SHORT[w]}</th>`).join('')}</tr></thead><tbody>${S.blocks.map((b, i) => `<tr><th>${esc(b.start || i + 1)}</th>${wd.map((w) => { const off = t.off[w + '-' + i]; return `<td><button class="${off ? 'no' : ''}" data-act="off" data-t="${t.id}" data-v="${w}-${i}" aria-label="${DAYS[w]} ${esc(hours(b))}: ${off ? 'no puede' : 'puede'}">${off ? '✕' : '✓'}</button></td>`; }).join('')}</tr>`).join('')}</tbody></table>
        <div class="fila"><span class="ayuda">Días enteros que no puede:</span><input type="date" id="od-${t.id}" min="${S.from}" max="${S.to}"><button class="btn chico" data-act="offdate-add" data-v="${t.id}">Agregar</button></div>
        <div>${t.offDates.map((d) => `<span class="chip">${esc(long(d))}<button data-act="offdate-del" data-t="${t.id}" data-v="${d}" aria-label="Quitar">×</button></span>`).join('')}</div></details>`; }).join('') || '<p class="ayuda">Todavía no hay docentes.</p>'}</div>`;
  }

  function vApes() {
    const r = M.roster(S), teachers = S.teachers.slice().sort(byName);
    return `<div class="caja"><h2>Los APE</h2><p class="ayuda">Cada renglón es un grupo de acompañamiento: una materia, un nivel y un docente. El «desafío» es la instancia final, que siempre queda después de todo lo demás.</p>
      <p class="ayuda"><b>¿Cuánto?</b> «en total» = tantos encuentros en todo el período, en días distintos. «por semana» = el docente cumple esa cantidad de horas cada semana, con todos sus estudiantes de ese nivel (pueden ser varias el mismo día). <b>Turno:</b> si esas horas tienen que ser de mañana o de tarde.</p>
      <div class="ancho"><table><thead><tr><th>Materia</th><th>Nivel</th><th>Docente</th><th>Cuánto</th><th>Turno</th><th>Desafío</th><th>Estudiantes</th><th></th></tr></thead><tbody>
      ${S.apes.map((a) => `<tr><td><input type="text" value="${esc(a.subject)}" data-ape="${a.id}" data-k="subject" maxlength="120"></td><td><input type="text" value="${esc(a.level)}" data-ape="${a.id}" data-k="level" maxlength="40" style="min-width:4rem"></td>
        <td><select data-ape="${a.id}" data-k="teacher"><option value="">Sin docente</option>${teachers.map((t) => `<option value="${t.id}" ${a.teacher === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></td>
        <td><input type="number" min="0" max="10" value="${a.meetings}" data-ape="${a.id}" data-k="meetings" aria-label="Cantidad"> <select data-ape="${a.id}" data-k="weekly" aria-label="Cómo se cuenta"><option value="">en total</option><option value="1" ${a.weekly ? 'selected' : ''}>por semana</option></select></td>
        <td><select data-ape="${a.id}" data-k="shift" aria-label="Turno"><option value="">Cualquiera</option><option value="m" ${a.shift === 'm' ? 'selected' : ''}>Mañana</option><option value="t" ${a.shift === 't' ? 'selected' : ''}>Tarde</option></select></td><td><input type="checkbox" ${a.challenge ? 'checked' : ''} data-ape="${a.id}" data-k="challenge" aria-label="Tiene desafío"></td>
        <td>${r.get(a.id).length}</td><td><button class="btn chico rojo" data-act="ape-del" data-v="${a.id}">Quitar</button></td></tr>`).join('')}</tbody></table></div>
      <div class="fila"><button class="btn" data-act="ape-add">Agregar APE</button><span class="ayuda">También se crean solos al pegar la lista en «Estudiantes».</span></div></div>`;
  }

  function vEstudiantes() {
    const q = M.norm(ui.find), list = S.students.filter((x) => !q || M.norm(x.name + ' ' + x.group).includes(q)).sort((a, b) => a.group.localeCompare(b.group, 'es', { numeric: true }) || byName(a, b));
    const apes = S.apes.slice().sort((a, b) => M.title(a).localeCompare(M.title(b), 'es')), at = new Map(S.apes.map((a) => [a.id, a]));
    return `<div class="caja"><h2>Quiénes van a cada APE</h2><p class="ayuda">Copiá de tu planilla las columnas <b>Estudiante, Grupo, Materia</b> (y, si querés, <b>Docente</b>) y pegalas acá: un renglón por cada materia que le quedó a cada estudiante. Si un estudiante tiene varias, podés separarlas con «/».</p>
      <textarea id="paste" placeholder="Estudiante&#9;Grupo&#9;Materia&#9;Docente"></textarea>
      <div class="fila"><label class="lado">Armar un APE por <select id="by"><option value="grado" ${ui.by === 'grado' ? 'selected' : ''}>materia y grado (7°, 8°…)</option><option value="grupo" ${ui.by === 'grupo' ? 'selected' : ''}>materia y grupo (7°1, 7°2…)</option><option value="materia" ${ui.by === 'materia' ? 'selected' : ''}>materia sola</option></select></label><button class="btn fuerte" data-act="paste">Cargar la lista</button></div></div>
    <div class="caja"><div class="fila"><input type="text" id="sname" placeholder="Nombre" maxlength="120"><input type="text" id="sgroup" placeholder="Grupo" maxlength="40" style="width:6rem"><button class="btn" data-act="student-add">Agregar estudiante</button><span class="hueco"></span><input type="search" id="find" value="${esc(ui.find)}" placeholder="Buscar…" aria-label="Buscar estudiante"></div>
      <div class="ancho"><table><thead><tr><th>Estudiante</th><th>Grupo</th><th>APE</th><th></th></tr></thead><tbody>
      ${list.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.group)}</td><td>${x.apes.map((id) => `<span class="chip">${esc(M.title(at.get(id)))}<button data-act="link-del" data-s="${x.id}" data-v="${id}" aria-label="Quitar">×</button></span>`).join('')}
        <select data-link="${x.id}" aria-label="Agregar APE a ${esc(x.name)}"><option value="">+ APE…</option>${apes.filter((a) => !x.apes.includes(a.id)).map((a) => `<option value="${a.id}">${esc(M.title(a))}</option>`).join('')}</select></td>
        <td><button class="btn chico rojo" data-act="student-del" data-v="${x.id}">Quitar</button></td></tr>`).join('') || '<tr><td colspan="4" class="ayuda">Todavía no hay estudiantes.</td></tr>'}</tbody></table></div></div>`;
  }

  function chip(ev, a, bad, shown) {
    const h = color(a), p = S.place[ev.key], t = S.teachers.find((x) => x.id === a.teacher), n = M.roster(S).get(a.id).length;
    return `<button class="ficha ${ui.sel === ev.key ? 'sel' : ''} ${bad ? 'mal' : ''} ${p && p.fixed ? 'fija' : ''} ${shown ? '' : 'tenue'}" style="--c:hsl(${h} 45% 40%);--bg:hsl(${h} 55% ${ev.challenge ? 82 : 92}%)" data-act="pick" data-v="${esc(ev.key)}" title="${esc((bad || []).join(' '))}"><b>${esc(M.title(a))}</b><small>${esc(M.label(S, ev))} · ${esc(t ? t.name : 'sin docente')} · ${n} est.</small></button>`;
  }
  function vCalendario() {
    const days = M.dates(S), evs = M.events(S), at = new Map(S.apes.map((a) => [a.id, a])), bad = M.check(S), cells = new Map(), loose = [];
    for (const ev of evs) { const p = S.place[ev.key]; if (!p) { loose.push(ev); continue; } const k = p.date + '|' + p.block; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(ev); }
    const [vk, vid] = ui.view.split(':'), mine = vk === 's' ? new Set((S.students.find((x) => x.id === vid) || { apes: [] }).apes) : null;
    const shown = (a) => !vk || (vk === 't' ? a.teacher === vid : mine.has(a.id));
    const ctx = ui.sel ? {} : null, sel = ui.sel && evs.find((e) => e.key === ui.sel), all = [...new Set([...days, ...Object.values(S.place).map((p) => p.date)])].sort();
    const why = (d, b) => { const k = d + '|' + b; if (!(k in ctx)) ctx[k] = M.reasons(S, ui.sel, d, b); return ctx[k]; };
    const problems = Object.keys(bad).length, noTeacher = S.apes.filter((a) => !a.teacher).length, empty = S.apes.filter((a) => !M.roster(S).get(a.id).length).length;
    let week = '';
    return `<div class="caja noimp"><div class="fila"><button class="btn fuerte" data-act="generate">${Object.keys(S.place).length ? 'Volver a armar' : 'Armar el calendario'}</button>
        <button class="btn" data-act="clear">Vaciar (deja lo fijado)</button><span class="hueco"></span>
        <label class="lado">Resaltar <select id="view"><option value="">todo</option><optgroup label="Docentes">${S.teachers.slice().sort(byName).map((t) => `<option value="t:${t.id}" ${ui.view === 't:' + t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup><optgroup label="Estudiantes">${S.students.slice().sort(byName).map((x) => `<option value="s:${x.id}" ${ui.view === 's:' + x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup></select></label></div>
      <p class="ayuda">Tocá una ficha y después el casillero donde la querés: en verde, dónde entra sin coincidencias. Lo que fijes con 📌 no se mueve al volver a armar.</p></div>
    ${!evs.length ? '<div class="aviso">Todavía no hay nada para ubicar: cargá los APE y los estudiantes.</div>' : loose.length || problems ? `<div class="aviso"><b>${[loose.length ? loose.length + ' sin ubicar' : '', problems ? problems + ' con coincidencias' : ''].filter(Boolean).join(' y ')}.</b>${loose.length ? `<ul>${loose.slice(0, 6).map((ev) => { const w = M.why(S, ev.key); return `<li>${esc(M.title(at.get(ev.ape)))} (${esc(M.label(S, ev))}) no entra: ${w && w.reasons.length ? 'lo más cerca es ' + esc(long(w.date) + ' ' + hours(S.blocks[w.block])) + ', pero ' + esc(w.reasons.join(' ').replace(/^[A-Z](?=[a-z]+ )/, (c) => c.toLowerCase())) : 'probá ponerla a mano.'}</li>`; }).join('')}${loose.length > 6 ? `<li>…y ${loose.length - 6} más.</li>` : ''}</ul>` : ''}${problems ? `<ul>${Object.keys(bad).slice(0, 8).map((k) => { const ev = evs.find((e) => e.key === k); return `<li>${esc(M.title(at.get(ev.ape)))} (${esc(M.label(S, ev))}): ${esc(bad[k].join(' '))}</li>`; }).join('')}</ul>` : ''}</div>` : '<div class="aviso bien"><b>Todo ubicado y sin coincidencias.</b> Ningún estudiante ni docente tiene dos cosas a la misma hora.</div>'}
    ${noTeacher || empty ? `<p class="ayuda">${[noTeacher ? noTeacher + ' APE sin docente' : '', empty ? empty + ' APE sin estudiantes' : ''].filter(Boolean).join(' · ')}.</p>` : ''}
    ${sel ? `<div class="elegida noimp"><b>${esc(M.title(at.get(sel.ape)))} · ${esc(M.label(S, sel))}</b><span>${S.place[sel.key] ? esc(long(S.place[sel.key].date) + ', ' + hours(S.blocks[S.place[sel.key].block])) : 'sin ubicar'}</span><span class="hueco"></span>
      ${S.place[sel.key] ? `<button class="btn chico" data-act="fix">${S.place[sel.key].fixed ? 'Soltar' : '📌 Fijar acá'}</button><button class="btn chico" data-act="unplace">Sacar del calendario</button>` : ''}<button class="btn chico" data-act="unpick">Listo</button></div>` : ''}
    ${loose.length ? `<div class="caja"><h3>Sin ubicar</h3><div class="bandeja">${loose.map((ev) => chip(ev, at.get(ev.ape), null, shown(at.get(ev.ape)))).join('')}</div></div>` : ''}
    <div class="ancho"><table class="grilla"><thead><tr><th class="dia"></th>${S.blocks.map((b, i) => `<th>${esc(hours(b) || 'Horario ' + (i + 1))}</th>`).join('')}</tr></thead><tbody>
      ${all.map((d) => { const x = M.parse(d), mon = new Date(x); mon.setDate(x.getDate() - ((x.getDay() + 6) % 7)); const w = M.iso(mon), first = week && w !== week; week = w;
        return `<tr class="${first ? 'semana' : ''}"><th class="dia">${esc(long(d))}${days.includes(d) ? '' : '<br><small class="ayuda">fuera del calendario</small>'}</th>${S.blocks.map((b, i) => { const r = sel ? why(d, i) : null, here = S.place[ui.sel] && S.place[ui.sel].date === d && S.place[ui.sel].block === i;
          return `<td class="${sel && !here ? (r.length ? 'nop' : 'si') : ''}" data-cell="${d}|${i}" title="${sel && !here ? esc(r.join(' ')) : ''}">${(cells.get(d + '|' + i) || []).map((ev) => chip(ev, at.get(ev.ape), bad[ev.key], shown(at.get(ev.ape)))).join('')}</td>`; }).join('')}</tr>`; }).join('') || `<tr><td colspan="${S.blocks.length + 1}" class="ayuda">Elegí las fechas en «Días y horarios».</td></tr>`}</tbody></table></div>`;
  }

  function vFichas() {
    const who = ui.cards, people = (who === 'student' ? S.students.filter((x) => x.apes.length) : S.teachers.filter((t) => S.apes.some((a) => a.teacher === t.id))).slice().sort((a, b) => (a.group || '').localeCompare(b.group || '', 'es', { numeric: true }) || byName(a, b));
    const rows = (c) => c.map((r) => `<tr class="${r.challenge ? 'des' : ''}"><td>${esc(r.date ? long(r.date) : 'A confirmar')}</td><td>${esc(r.block >= 0 ? hours(S.blocks[r.block]) : '')}</td><td>${esc(M.title(r.ape))}<br><small>${esc(r.what)}</small></td><td>${who === 'student' ? esc(r.teacher) : r.students + ' est.'}</td></tr>`).join('');
    return `<div class="caja noimp"><div class="fila"><label class="lado">Fichas de <select id="cards"><option value="student" ${who === 'student' ? 'selected' : ''}>estudiantes</option><option value="teacher" ${who === 'teacher' ? 'selected' : ''}>docentes</option></select></label>
      <button class="btn fuerte" data-act="print">Imprimir</button><button class="btn" data-act="csv">Descargar planilla (.csv)</button></div>
      <p class="ayuda">Una ficha por persona con sus días y horas, para recortar y entregar.</p></div>
    <div class="fichas">${people.map((x) => `<div class="tarjeta"><h3>${esc(x.name)}<span>${esc(x.group || '')}</span></h3><table><thead><tr><th>Día</th><th>Hora</th><th>APE</th><th>${who === 'student' ? 'Docente' : ''}</th></tr></thead><tbody>${rows(M.card(S, who === 'student' ? { student: x.id } : { teacher: x.id }))}</tbody></table></div>`).join('') || '<p class="ayuda">Todavía no hay fichas para mostrar.</p>'}</div>`;
  }

  // ───── acciones
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  const addTeacher = (name) => { name = name.trim().slice(0, 120); if (!name || S.teachers.some((t) => M.norm(t.name) === M.norm(name))) return false; S.teachers.push({ id: M.uid('d'), name, off: {}, offDates: [] }); return true; };
  const ACT = {
    tab: (v) => { ui.tab = v; ui.sel = null; },
    go: (v, el) => { ui.tab = el.dataset.to; ui.sel = null; window.scrollTo(0, 0); },
    help: () => { ui.help = !ui.help; try { localStorage.setItem(KEY + '-ayuda', ui.help ? 'si' : 'no'); } catch (e) { /* no importa */ } },
    weekday: (v) => { v = Number(v); S.weekdays = S.weekdays.includes(v) ? S.weekdays.filter((x) => x !== v) : [...S.weekdays, v].sort(); },
    'skip-add': () => { const d = val('skip'); if (M.parse(d) && !S.skip.includes(d)) S.skip = [...S.skip, d].sort(); S.extra = S.extra.filter((x) => x !== d); },
    'skip-del': (v) => { S.skip = S.skip.filter((x) => x !== v); },
    'extra-add': () => { const d = val('extra'); if (M.parse(d) && !S.extra.includes(d)) S.extra = [...S.extra, d].sort(); S.skip = S.skip.filter((x) => x !== d); },
    'extra-del': (v) => { S.extra = S.extra.filter((x) => x !== v); },
    'block-add': () => { if (S.blocks.length < 12) S.blocks.push({ start: '', end: '' }); },
    'block-del': (v) => { const i = Number(v); if (!confirm('¿Quitar este horario? Lo que estaba ubicado ahí queda sin ubicar.')) return; S.blocks.splice(i, 1); const place = {}; for (const k of Object.keys(S.place)) { const p = S.place[k]; if (p.block !== i) place[k] = Object.assign({}, p, { block: p.block > i ? p.block - 1 : p.block }); } S.place = place; for (const t of S.teachers) { const off = {}; for (const k of Object.keys(t.off)) { const [w, b] = k.split('-').map(Number); if (b !== i) off[w + '-' + (b > i ? b - 1 : b)] = true; } t.off = off; } },
    'teacher-add': () => { if (!addTeacher(val('tname'))) say('Escribí un nombre que no esté ya en la lista.'); },
    'teacher-many': () => { const n = val('tmany').split(/\r?\n/).filter(addTeacher).length; say(n + ' docentes agregados.'); },
    'teacher-del': (v) => { const t = S.teachers.find((x) => x.id === v); if (!t || !confirm('¿Quitar a ' + t.name + '? Sus APE quedan sin docente.')) return; S.teachers = S.teachers.filter((x) => x.id !== v); for (const a of S.apes) if (a.teacher === v) a.teacher = ''; },
    'off-all': (v) => { const t = S.teachers.find((x) => x.id === v); if (!t) return; t.off = {}; for (const w of S.weekdays) S.blocks.forEach((b, i) => { t.off[w + '-' + i] = true; }); ui.open = v; },
    'off-none': (v) => { const t = S.teachers.find((x) => x.id === v); if (t) t.off = {}; ui.open = v; },
    off: (v, el) => { const t = S.teachers.find((x) => x.id === el.dataset.t); if (!t) return; if (t.off[v]) delete t.off[v]; else t.off[v] = true; ui.open = t.id; },
    'offdate-add': (v) => { const t = S.teachers.find((x) => x.id === v), d = val('od-' + v); if (t && M.parse(d) && !t.offDates.includes(d)) t.offDates = [...t.offDates, d].sort(); ui.open = v; },
    'offdate-del': (v, el) => { const t = S.teachers.find((x) => x.id === el.dataset.t); if (t) t.offDates = t.offDates.filter((x) => x !== v); ui.open = el.dataset.t; },
    'ape-add': () => { S.apes.push({ id: M.uid('a'), subject: '', level: '', teacher: '', meetings: 2, weekly: false, shift: '', challenge: true }); },
    'ape-del': (v) => { const a = S.apes.find((x) => x.id === v); if (!a || !confirm('¿Quitar ' + M.title(a) + '?')) return; S.apes = S.apes.filter((x) => x.id !== v); for (const x of S.students) x.apes = x.apes.filter((id) => id !== v); },
    paste: () => { ui.by = val('by') || 'grado'; const r = M.importList(S, val('paste'), ui.by); say(r.notes.join(' ')); },
    'student-add': () => { const name = val('sname'); if (!name) return say('Escribí el nombre.'); S.students.push({ id: M.uid('e'), name: name.slice(0, 120), group: val('sgroup').slice(0, 40), apes: [] }); },
    'student-del': (v) => { const x = S.students.find((s) => s.id === v); if (x && confirm('¿Quitar a ' + x.name + '?')) S.students = S.students.filter((s) => s.id !== v); },
    'link-del': (v, el) => { const x = S.students.find((s) => s.id === el.dataset.s); if (x) x.apes = x.apes.filter((id) => id !== v); },
    generate: () => {
      if (!M.dates(S).length) return say('Primero elegí las fechas.'); if (!M.events(S).length) return say('Primero cargá los APE.');
      const r = M.generate(S, { ms: 2000 }); S.place = r.place; ui.sel = null;
      say(r.missing.length ? 'Quedaron ' + r.missing.length + ' sin ubicar. Arriba del calendario dice qué choca en cada una.' : 'Calendario armado: ' + Object.keys(r.place).length + ' instancias, sin coincidencias.');
    },
    clear: () => { if (!confirm('¿Vaciar el calendario? Lo fijado con 📌 se queda.')) return; for (const k of Object.keys(S.place)) if (!S.place[k].fixed) delete S.place[k]; ui.sel = null; },
    pick: (v) => { ui.sel = ui.sel === v ? null : v; },
    unpick: () => { ui.sel = null; },
    fix: () => { const p = S.place[ui.sel]; if (p) p.fixed = !p.fixed; },
    unplace: () => { delete S.place[ui.sel]; },
    print: () => { window.print(); return false; },
    csv: () => {
      const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', lines = [['Estudiante', 'Grupo', 'APE', 'Instancia', 'Día', 'Fecha', 'Desde', 'Hasta', 'Docente'].map(q).join(';')];
      for (const x of S.students.slice().sort(byName)) for (const r of M.card(S, { student: x.id })) { const b = S.blocks[r.block] || {}; lines.push([x.name, x.group, M.title(r.ape), r.what, r.date ? DAYS[M.weekday(r.date)] : '', r.date, b.start, b.end, r.teacher].map(q).join(';')); }
      file(S.name + '.csv', '﻿' + lines.join('\r\n'), 'text/csv'); return false;
    },
    open: () => { document.getElementById('file').click(); return false; },
    download: () => { file(S.name + '.json', JSON.stringify(S, null, 1), 'application/json'); return false; },
    example: () => { if ((S.students.length || S.apes.length) && !confirm('¿Reemplazar lo cargado por el ejemplo?')) return; S = example(); ui.sel = null; },
    reset: () => { if (!confirm('¿Borrar todo y empezar de cero? Guardá un archivo antes si lo querés conservar.')) return; S = fresh(); ui.sel = null; ui.tab = 'fechas'; },
  };
  function file(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); const dot = name.lastIndexOf('.'); a.download = (name.slice(0, dot).normalize('NFD').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'ape') + name.slice(dot); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  /** Una semana, docentes que vienen solo en sus horas del año y un estudiante con tres APE. */
  function example() {
    const s = fresh(), d = M.parse(s.from); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); s.from = M.iso(d); d.setDate(d.getDate() + 4); s.to = M.iso(d);
    s.name = 'Ejemplo · ' + s.name; s.maxDay = 0;
    const T = (name, on) => { const t = { id: M.uid('d'), name, off: {}, offDates: [] }; for (const w of s.weekdays) s.blocks.forEach((b, i) => { if (!on.includes(w + '-' + i)) t.off[w + '-' + i] = true; }); s.teachers.push(t); return t.id; };
    const A = (subject, level, teacher, meetings, shift) => { const a = { id: M.uid('a'), subject, level, teacher, meetings, weekly: true, shift, challenge: false }; s.apes.push(a); return a.id; };
    const bio = T('Suárez, Ana', ['1-0', '1-1', '3-0', '2-3', '2-4', '4-3']), ing = T('Pereira, Luis', ['1-1', '1-2', '3-1', '3-2', '4-0']), fis = T('Moreira, Carla', ['1-2', '3-1', '5-0']);
    const b5 = A('Biología', '5°', bio, 3, 'm'), b2 = A('Biología', '2°', bio, 3, 't'), i5 = A('Inglés', '5°', ing, 3, ''), f5 = A('Física', '5°', fis, 2, '');
    [['Rodríguez, Joaquín', '5°1', [b5, i5, f5]], ['Acosta, Bruno', '5°1', [b5]], ['Benítez, Camila', '5°2', [b5, i5]], ['Duarte, Emilia', '5°2', [i5, f5]], ['Ferrari, Facundo', '2°1', [b2]], ['Giménez, Julieta', '2°1', [b2]]].forEach(([name, group, apes]) => s.students.push({ id: M.uid('e'), name, group, apes }));
    return s;
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el && !(el.tagName === 'INPUT' && el.type !== 'checkbox')) { const keep = ACT[el.dataset.act](el.dataset.v, el); if (keep !== false) { save(); render(); } return; }
    const cell = e.target.closest('[data-cell]');
    if (cell && ui.sel) {
      const [d, b] = cell.dataset.cell.split('|'), block = Number(b), r = M.reasons(S, ui.sel, d, block);
      if (r.length && !confirm(r.join('\n') + '\n\n¿Ponerla igual?')) return;
      S.place[ui.sel] = { date: d, block, fixed: !!(S.place[ui.sel] && S.place[ui.sel].fixed) }; save(); render();
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target, d = el.dataset;
    if (el.id === 'file') { const f = el.files[0]; el.value = ''; if (f) f.text().then((t) => { const raw = JSON.parse(t); if (!raw || raw.schema !== 1 || !Array.isArray(raw.apes)) throw 0; S = M.clean(raw); ui.sel = null; save(); render(); say('Archivo abierto.'); }).catch(() => say('Ese archivo no es un calendario de APE guardado desde acá.')); return; }
    if (el.id === 'view') ui.view = el.value; else if (el.id === 'cards') ui.cards = el.value; else if (el.id === 'by') { ui.by = el.value; return; }
    else if (d.set) { if ((d.set === 'from' || d.set === 'to') && el.value && !M.parse(el.value)) return; S[d.set] = el.value.slice(0, 120); }
    else if (d.num) S[d.num] = Math.max(0, Math.min(Number(el.max) || 99, Math.round(Number(el.value)) || 0));
    else if (d.block) S.blocks[Number(d.block)][d.k] = el.value;
    else if (d.teacher) { const t = S.teachers.find((x) => x.id === d.teacher); if (t && el.value.trim()) t.name = el.value.trim().slice(0, 120); ui.open = d.teacher; }
    else if (d.ape) { const a = S.apes.find((x) => x.id === d.ape); if (!a) return; if (d.k === 'challenge') a.challenge = el.checked; else if (d.k === 'weekly') { a.weekly = !!el.value; if (a.weekly) a.challenge = false; } else if (d.k === 'shift') a.shift = el.value === 'm' || el.value === 't' ? el.value : ''; else if (d.k === 'meetings') a.meetings = Math.max(0, Math.min(10, Math.round(Number(el.value)) || 0)); else a[d.k] = el.value.trim().slice(0, 120); }
    else if (d.link) { const x = S.students.find((s) => s.id === d.link); if (x && el.value && !x.apes.includes(el.value)) x.apes.push(el.value); }
    else return;
    save(); render();
  });
  document.addEventListener('input', (e) => { if (e.target.id !== 'find') return; ui.find = e.target.value; render(); const f = document.getElementById('find'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); });
  document.addEventListener('toggle', (e) => { const d = e.target.dataset; if (d && d.open) ui.open = e.target.open ? d.open : ui.open === d.open ? null : ui.open; }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.sel) { ui.sel = null; render(); } if (e.key === 'Enter' && e.target.id === 'tname') { ACT['teacher-add'](); save(); render(); document.getElementById('tname').focus(); } });
  window.ApeApp = { state: () => S };

  const foot = document.createElement('footer'); foot.className = 'noimp'; foot.style.cssText = 'max-width:1200px;margin:0 auto;padding:0 1rem 2rem';
  foot.innerHTML = '<p class="ayuda">Los nombres quedan guardados solo en este navegador: no se envían a ningún lado. Para pasarlo a otra computadora usá «Guardar archivo». <button class="btn chico" data-act="example">Cargar un ejemplo</button> <button class="btn chico rojo" data-act="reset">Borrar todo</button></p>';
  document.body.insertBefore(foot, document.getElementById('toast'));
  render();
})();
