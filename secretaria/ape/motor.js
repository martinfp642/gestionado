// Gestionado · Calendario de APE. Lógica pura (sin pantalla): días, coincidencias y armado.
// SPDX-License-Identifier: GPL-3.0-or-later
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ApeMotor = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null; };
  const weekday = (s) => { const d = parse(s); return d ? d.getDay() : -1; };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const monday = (s) => { const d = parse(s); if (!d) return ''; d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
  /** Mañana ('m') o tarde ('t') según a qué hora empieza el horario. */
  const shiftOf = (b) => (b && b.start ? (b.start.padStart(5, '0') < '13:00' ? 'm' : 't') : '');
  const SHIFT = { m: 'mañana', t: 'tarde' };
  let seq = 0; const uid = (p) => p + Date.now().toString(36) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36);

  function empty() {
    return { schema: 1, name: 'APE de febrero', from: '', to: '', weekdays: [1, 2, 3, 4, 5], skip: [], extra: [],
      blocks: [{ start: '08:00', end: '09:20' }, { start: '09:30', end: '10:50' }, { start: '11:00', end: '12:20' }, { start: '13:30', end: '14:50' }, { start: '15:00', end: '16:20' }],
      maxDay: 2, maxSame: 0, teachers: [], apes: [], students: [], place: {} };
  }
  /** Deja un archivo abierto en una forma segura: tipos correctos y sin referencias rotas. */
  function clean(raw) {
    const e = empty(), r = raw && typeof raw === 'object' ? raw : {}, str = (v, n) => String(v == null ? '' : v).slice(0, n || 120), date = (v) => (parse(v) ? v : '');
    const s = Object.assign(e, { name: str(r.name) || e.name, from: date(r.from), to: date(r.to) });
    if (Array.isArray(r.weekdays)) s.weekdays = [...new Set(r.weekdays.map(Number).filter((x) => x >= 0 && x <= 6))];
    for (const k of ['skip', 'extra']) if (Array.isArray(r[k])) s[k] = [...new Set(r[k].filter(parse))].sort();
    const time = (v) => (/^\d{1,2}:\d{2}$/.test(v) ? v : '');
    if (Array.isArray(r.blocks) && r.blocks.length) s.blocks = r.blocks.slice(0, 12).map((b) => ({ start: time(b && b.start), end: time(b && b.end) }));
    s.maxDay = Math.max(0, Math.min(12, Math.round(Number(r.maxDay)) || 0)); if (r.maxDay == null) s.maxDay = 2;
    s.maxSame = Math.max(0, Math.min(99, Math.round(Number(r.maxSame)) || 0));
    s.teachers = (Array.isArray(r.teachers) ? r.teachers : []).filter((t) => t && t.id).map((t) => ({ id: str(t.id, 40), name: str(t.name), off: Object.fromEntries(Object.keys(t.off || {}).filter((k) => /^\d-\d+$/.test(k) && t.off[k]).map((k) => [k, true])), offDates: (Array.isArray(t.offDates) ? t.offDates : []).filter(parse) }));
    const tids = new Set(s.teachers.map((t) => t.id));
    s.apes = (Array.isArray(r.apes) ? r.apes : []).filter((a) => a && a.id).map((a) => ({ id: str(a.id, 40), subject: str(a.subject), level: str(a.level, 40), teacher: tids.has(a.teacher) ? a.teacher : '', meetings: Math.max(0, Math.min(10, Math.round(Number(a.meetings)) || 0)), weekly: !!a.weekly, shift: a.shift === 'm' || a.shift === 't' ? a.shift : '', challenge: !!a.challenge }));
    const aids = new Set(s.apes.map((a) => a.id));
    s.students = (Array.isArray(r.students) ? r.students : []).filter((x) => x && x.id).map((x) => ({ id: str(x.id, 40), name: str(x.name), group: str(x.group, 40), apes: [...new Set((Array.isArray(x.apes) ? x.apes : []).filter((a) => aids.has(a)))] }));
    const keys = new Set(events(s).map((ev) => ev.key));
    for (const k of Object.keys(r.place || {})) { const p = r.place[k]; if (keys.has(k) && p && parse(p.date) && Number.isInteger(p.block) && p.block >= 0 && p.block < s.blocks.length) s.place[k] = { date: p.date, block: p.block, fixed: !!p.fixed }; }
    return s;
  }

  /** Los días en que hay APE: el rango, solo los días de la semana elegidos, sin los que se evitan y con los agregados. */
  function dates(s) {
    const out = new Set(s.extra || []), a = parse(s.from), b = parse(s.to), skip = new Set(s.skip || []);
    if (a && b) for (let d = new Date(a), n = 0; d <= b && n < 200; d.setDate(d.getDate() + 1), n++) { const k = iso(d); if (s.weekdays.includes(d.getDay()) && !skip.has(k)) out.add(k); }
    return [...out].sort();
  }
  const weeks = (s) => [...new Set(dates(s).map(monday))];
  /** Cada APE son varios encuentros en total, o tantas horas por semana (`weekly`); y, si corresponde, un desafío al final. */
  function events(s) {
    const out = [], wk = weeks(s);
    for (const a of s.apes) {
      let k = 0;
      if (a.weekly) for (const w of wk) for (let h = 0; h < a.meetings; h++, k++) out.push({ key: a.id + '@' + w + '#' + h, ape: a.id, k, h, week: w, challenge: false });
      else for (; k < a.meetings; k++) out.push({ key: a.id + '#' + k, ape: a.id, k, challenge: false });
      if (a.challenge) out.push({ key: a.id + '#' + (a.weekly ? 'd' : a.meetings), ape: a.id, k, challenge: true });
    }
    return out;
  }
  const label = (s, ev) => { const a = s.apes.find((x) => x.id === ev.ape); return ev.challenge ? 'Desafío' : ev.week ? (a && a.meetings > 1 ? 'Hora ' + (ev.h + 1) + ' de ' + a.meetings : 'Hora de la semana') : a && a.meetings > 1 ? 'Encuentro ' + (ev.k + 1) : 'Encuentro'; };
  const title = (a) => (a ? [a.subject || 'Sin materia', a.level, SHIFT[a.shift]].filter(Boolean).join(' · ') : '');
  const roster = (s) => { const m = new Map(s.apes.map((a) => [a.id, []])); for (const x of s.students) for (const a of x.apes) if (m.has(a)) m.get(a).push(x.id); return m; };
  const teacherFree = (t, date, block) => !t || (!t.off[weekday(date) + '-' + block] && !t.offDates.includes(date));

  /** Por qué una instancia no puede ir en un lugar (lista vacía = puede). `place` es el calendario a mirar. */
  function reasons(s, key, date, block, place, ctx) {
    ctx = ctx || context(s); place = place || s.place;
    const ev = ctx.ev.get(key), a = ctx.ape.get(ev.ape), out = [];
    if (!ctx.dates.has(date)) out.push('Ese día no está en el calendario.');
    const t = ctx.teacher.get(a.teacher);
    if (t && !teacherFree(t, date, block)) out.push(t.name + ' no puede en ese horario.');
    if (a.shift && ctx.shift[block] && ctx.shift[block] !== a.shift) out.push('Este APE es de la ' + SHIFT[a.shift] + '.');
    if (ev.week && monday(date) !== ev.week) { const w = parse(ev.week); out.push('Esta hora es de la semana del ' + w.getDate() + '/' + (w.getMonth() + 1) + '.'); }
    const mine = new Set(ctx.roster.get(a.id)); let same = 0; const perDay = new Map();
    for (const other of ctx.list) {
      if (other.key === key) continue; const p = place[other.key]; if (!p) continue; const b = ctx.ape.get(other.ape);
      if (other.ape === ev.ape) {
        if (other.week && ev.week) { if (p.date === date && p.block === block) out.push('Este APE ya está en esa hora.'); continue; }
        if (p.date === date && (p.block === block || !a.weekly)) out.push('Ya hay otra instancia de este APE ese día.');
        else if ((other.k < ev.k) !== (p.date === date ? p.block < block : p.date < date)) out.push(ev.challenge ? 'El desafío tiene que ir después de los encuentros.' : 'Quedaría fuera de orden con las otras instancias de este APE.');
        continue;
      }
      const shared = ctx.roster.get(b.id).filter((x) => mine.has(x));
      if (p.date === date && p.block === block) {
        same++;
        if (t && b.teacher === a.teacher) out.push(t.name + ' ya tiene ' + title(b) + ' a esa hora.');
        if (shared.length) out.push((shared.length === 1 ? ctx.student.get(shared[0]).name + ' tiene' : shared.length + ' estudiantes tienen') + ' ' + title(b) + ' a esa hora.');
      }
      if (p.date === date) for (const x of shared) { if (!perDay.has(x)) perDay.set(x, new Set()); perDay.get(x).add(b.id); }
    }
    if (s.maxDay > 0) { const over = [...perDay].filter(([, n]) => n.size + 1 > s.maxDay); if (over.length) out.push((over.length === 1 ? ctx.student.get(over[0][0]).name + ' pasaría' : over.length + ' estudiantes pasarían') + ' de ' + s.maxDay + ' APE por día.'); }
    if (s.maxSame > 0 && same + 1 > s.maxSame) out.push('Ya hay ' + same + ' a esa hora (máximo ' + s.maxSame + ').');
    return [...new Set(out)];
  }
  function context(s) {
    const list = events(s);
    return { list, ev: new Map(list.map((e) => [e.key, e])), ape: new Map(s.apes.map((a) => [a.id, a])), teacher: new Map(s.teachers.map((t) => [t.id, t])), student: new Map(s.students.map((x) => [x.id, x])), roster: roster(s), dates: new Set(dates(s)), shift: s.blocks.map(shiftOf) };
  }
  /** Revisa el calendario armado: devuelve, por instancia, los problemas que tiene. */
  function check(s) {
    const ctx = context(s), out = {};
    for (const ev of ctx.list) { const p = s.place[ev.key]; if (!p) continue; const r = reasons(s, ev.key, p.date, p.block, s.place, ctx); if (r.length) out[ev.key] = r; }
    return out;
  }

  /** Para una instancia sin ubicar: el lugar donde menos cosas chocan y qué es lo que choca. */
  function why(s, key, ctx) {
    ctx = ctx || context(s); let best = null;
    for (const date of [...ctx.dates].sort()) for (let block = 0; block < s.blocks.length; block++) {
      const r = reasons(s, key, date, block, s.place, ctx), score = r.reduce((n, t) => n + (/no puede|es de la|semana del|ya está en esa hora/.test(t) ? 3 : 1), 0);
      if (!best || score < best.score) best = { date, block, reasons: r, score };
    }
    return best;
  }
  /** Carga de un docente por semana: los horarios que tiene libres y las horas que piden sus APE «por semana». */
  function teacherLoad(s, id) {
    const t = s.teachers.find((x) => x.id === id), have = { m: 0, t: 0 }, need = { m: 0, t: 0, x: 0 };
    for (const w of s.weekdays) s.blocks.forEach((b, i) => { if (t && !t.off[w + '-' + i]) have[shiftOf(b) || 'm']++; });
    for (const a of s.apes) if (a.teacher === id && a.weekly) need[a.shift || 'x'] += a.meetings;
    return { have, need, ok: need.m <= have.m && need.t <= have.t && need.m + need.t + need.x <= have.m + have.t };
  }

  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /** Arma el calendario. Respeta lo fijado; prueba muchos órdenes y se queda con el mejor. */
  function generate(s, opt) {
    opt = opt || {}; const rand = rng(opt.seed == null ? Date.now() : opt.seed), until = Date.now() + (opt.ms || 1500), tries = opt.tries || 400;
    const ctx = context(s), days = dates(s), D = days.length, B = s.blocks.length, dayAt = new Map(days.map((d, i) => [d, i])), wk = days.map(monday);
    const fixed = {}; for (const ev of ctx.list) { const p = s.place[ev.key]; if (p && p.fixed && dayAt.has(p.date)) fixed[ev.key] = { date: p.date, block: p.block, fixed: true }; }
    const byApe = new Map(s.apes.map((a) => [a.id, ctx.list.filter((e) => e.ape === a.id)]));
    const todo = s.apes.filter((a) => byApe.get(a.id).length);
    const freeSlots = (a) => { const t = ctx.teacher.get(a.teacher); let n = 0; for (const d of days) for (let b = 0; b < B; b++) if (teacherFree(t, d, b)) n++; return n; };
    const perTeacher = new Map(); for (const a of todo) if (a.teacher) perTeacher.set(a.teacher, (perTeacher.get(a.teacher) || 0) + byApe.get(a.id).length);
    const hard = new Map(todo.map((a) => [a.id, (a.teacher ? Math.max(0, 10 - (freeSlots(a) - perTeacher.get(a.teacher))) * 3 : 0) + ctx.roster.get(a.id).length * 2 + byApe.get(a.id).length * 3 + (D * B - freeSlots(a)) * 0.5 + s.apes.filter((b) => b.teacher && b.teacher === a.teacher).length * 2]));
    let best = null;
    for (let run = 0; run < tries && (run < 3 || Date.now() < until); run++) {
      const place = Object.assign({}, fixed), tBusy = new Map(), sBusy = new Map(), sDay = new Map(), load = new Map();
      const own = new Set(), mark = (a, di, b) => { const k = di + '-' + b; own.add(a.id + '|' + k); load.set(k, (load.get(k) || 0) + 1); if (a.teacher) tBusy.set(a.teacher + '|' + k, a.id); for (const x of ctx.roster.get(a.id)) { sBusy.set(x + '|' + k, 1); if (!sDay.has(x + '|' + di)) sDay.set(x + '|' + di, new Set()); sDay.get(x + '|' + di).add(a.id); } };
      for (const k of Object.keys(fixed)) mark(ctx.ape.get(ctx.ev.get(k).ape), dayAt.get(fixed[k].date), fixed[k].block);
      const order = todo.slice().sort((x, y) => hard.get(y.id) * (1 + rand() * (run ? 0.6 : 0)) - hard.get(x.id) * (1 + rand() * (run ? 0.6 : 0)));
      let cost = 0, missing = [];
      for (const a of order) {
        const evs = byApe.get(a.id), t = ctx.teacher.get(a.teacher), people = ctx.roster.get(a.id), n = evs.length;
        const at = evs.map((e) => (place[e.key] ? dayAt.get(place[e.key].date) : null)), blk = evs.map((e) => (place[e.key] ? place[e.key].block : 0));
        for (let i = 0; i < n; i++) {
          if (at[i] != null) continue;
          // Por semana: cualquier hora de esa semana. Si no: en orden y en días distintos.
          const hour = !!evs[i].week, free = hour || a.weekly; let lo = -1, hi = D, later = 0, ideal = null, last = -1;
          if (free) { if (!hour) for (let j = 0; j < n; j++) if (at[j] != null) last = Math.max(last, at[j] * 100 + blk[j]); }
          else { for (let j = 0; j < i; j++) if (at[j] != null) lo = Math.max(lo, at[j]); for (let j = i + 1; j < n; j++) if (at[j] != null) hi = Math.min(hi, at[j]); later = evs.slice(i + 1).filter((_, j) => at[i + 1 + j] == null).length; ideal = D <= 1 ? 0 : ((i + 0.5) / n) * (D - 1); }
          let pick = null, low = Infinity;
          for (let di = lo + 1; di <= hi - 1 - later; di++) {
            if (hour ? wk[di] !== evs[i].week : !free && at.includes(di)) continue;
            for (let b = 0; b < B; b++) {
              const k = di + '-' + b;
              if (own.has(a.id + '|' + k) || (free && !hour && di * 100 + b <= last) || (a.shift && ctx.shift[b] && ctx.shift[b] !== a.shift)) continue;
              if (!teacherFree(t, days[di], b) || (a.teacher && tBusy.has(a.teacher + '|' + k))) continue;
              if (s.maxSame > 0 && (load.get(k) || 0) >= s.maxSame) continue;
              let c = (ideal == null ? 0 : Math.abs(di - ideal) * 1.2) + (load.get(k) || 0) * 0.4 + b * 0.15 + rand() * (run ? 1.5 : 0), bad = false;
              for (const x of people) { if (sBusy.has(x + '|' + k)) { bad = true; break; } const set = sDay.get(x + '|' + di), d = set ? set.size - (set.has(a.id) ? 1 : 0) : 0; if (s.maxDay > 0 && d >= s.maxDay) { bad = true; break; } c += d * 6; }
              if (bad) continue;
              if (a.teacher && (tBusy.has(a.teacher + '|' + di + '-' + (b - 1)) || tBusy.has(a.teacher + '|' + di + '-' + (b + 1)))) c -= 1.5; // el docente viene una sola vez
              if (c < low) { low = c; pick = [di, b]; }
            }
          }
          if (pick) { at[i] = pick[0]; blk[i] = pick[1]; place[evs[i].key] = { date: days[pick[0]], block: pick[1], fixed: false }; mark(a, pick[0], pick[1]); cost += low; } else missing.push(evs[i].key);
        }
      }
      if (!best || missing.length < best.missing.length || (missing.length === best.missing.length && cost < best.cost)) best = { place, missing, cost };
      if (!todo.length) break;
    }
    return best || { place: fixed, missing: [], cost: 0 };
  }

  /** La ficha de una persona: sus instancias en orden. `who` es {student} o {teacher}. */
  function card(s, who) {
    const ctx = context(s), out = [];
    for (const ev of ctx.list) {
      const a = ctx.ape.get(ev.ape), p = s.place[ev.key];
      if (who.student ? !ctx.roster.get(a.id).includes(who.student) : who.teacher ? a.teacher !== who.teacher : false) continue;
      out.push({ key: ev.key, ape: a, what: label(s, ev), challenge: ev.challenge, date: p ? p.date : '', block: p ? p.block : -1, teacher: (ctx.teacher.get(a.teacher) || {}).name || '', students: ctx.roster.get(a.id).length });
    }
    return out.sort((x, y) => (x.date || '9').localeCompare(y.date || '9') || x.block - y.block);
  }

  /** Lee una lista pegada desde una planilla: Estudiante; Grupo; Materia; Docente. `by`: 'grado' | 'grupo' | 'materia'. */
  function importList(s, text, by) {
    const rows = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(l.includes('\t') ? '\t' : l.includes(';') ? ';' : ',').map((c) => c.trim().replace(/^"(.*)"$/, '$1')));
    if (!rows.length) return { added: 0, notes: ['No hay nada para cargar.'] };
    const head = rows[0].map(norm), find = (...k) => head.findIndex((h) => k.some((x) => h.startsWith(x)));
    let cS = find('estudiante', 'alumn', 'nombre'), cG = find('grupo', 'clase', 'curso'), cM = find('materia', 'asignatura', 'unidad', 'ape'), cD = find('docente', 'profesor');
    const titled = cS >= 0 && cM >= 0; if (!titled) { cS = 0; cG = 1; cM = 2; cD = 3; }
    const made = { students: 0, apes: 0, teachers: 0, links: 0 }, skipped = [];
    for (const r of titled ? rows.slice(1) : rows) {
      const name = (r[cS] || '').slice(0, 120), group = cG >= 0 ? (r[cG] || '').slice(0, 40) : '', subjects = (r[cM] || '').split(/\s*[|/]\s*|\s+y\s+(?=[A-ZÁÉÍÓÚ])/).map((x) => x.trim()).filter(Boolean), doc = cD >= 0 ? (r[cD] || '').slice(0, 120) : '';
      if (!name || !subjects.length) { skipped.push(r.join(' ; ')); continue; }
      let st = s.students.find((x) => norm(x.name) === norm(name) && norm(x.group) === norm(group));
      if (!st) { st = { id: uid('e'), name, group, apes: [] }; s.students.push(st); made.students++; }
      const g = /^\s*(\d+)\s*[°ºo]?/i.exec(group), level = by === 'materia' ? '' : by === 'grupo' ? group : g ? g[1] + '°' : group;
      for (const subject of subjects) {
        let a = s.apes.find((x) => norm(x.subject) === norm(subject) && norm(x.level) === norm(level));
        if (!a) { a = { id: uid('a'), subject: subject.slice(0, 120), level, teacher: '', meetings: 2, challenge: true }; s.apes.push(a); made.apes++; }
        if (doc && !a.teacher) { let t = s.teachers.find((x) => norm(x.name) === norm(doc)); if (!t) { t = { id: uid('d'), name: doc, off: {}, offDates: [] }; s.teachers.push(t); made.teachers++; } a.teacher = t.id; }
        if (!st.apes.includes(a.id)) { st.apes.push(a.id); made.links++; }
      }
    }
    const notes = [made.links + ' inscripciones cargadas: ' + made.students + ' estudiantes nuevos, ' + made.apes + ' APE nuevos' + (made.teachers ? ', ' + made.teachers + ' docentes nuevos' : '') + '.'];
    if (skipped.length) notes.push(skipped.length + ' filas sin nombre o sin materia quedaron afuera.');
    return { added: made.links, notes };
  }

  return { empty, clean, dates, events, label, title, roster, reasons, check, generate, card, importList, weekday, parse, iso, norm, uid, teacherFree, why, teacherLoad, shiftOf, monday };
});
