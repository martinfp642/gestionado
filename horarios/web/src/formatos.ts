// Otros formatos de entrada y salida: FET (.fet), planillas CSV y calendarios iCalendar (.ics).
// OJO: el lector de FET está escrito a partir de lo que se conoce del formato (XML de FET 5/6);
// todavía NO se validó contra un archivo real. Lo que no se entiende se ignora y se avisa en las notas.
import { emptyProject, index, PALETTE, syncCards, uid, type Card, type Klass, type Lesson, type Project } from './modelo';

// ---------- FET ----------
export function importFet(xml: string, name = 'Horario importado de FET'): { project: Project; notes: string[] } {
  const doc = new DOMParser().parseFromString(xml, 'application/xml'), root = doc.documentElement;
  if (doc.querySelector('parsererror') || !root || root.tagName !== 'fet') throw new Error('El archivo no es un archivo de datos de FET (.fet).');
  const kids = (e: Element | undefined, tag?: string) => (e ? Array.from(e.children).filter((c) => !tag || c.tagName === tag) : []);
  const txt = (e: Element, tag: string) => (kids(e, tag)[0]?.textContent || '').trim(), texts = (e: Element, tag: string) => kids(e, tag).map((c) => (c.textContent || '').trim()).filter(Boolean);
  const sec = (tag: string) => kids(root, tag)[0], names = (list: string, item: string) => [...new Set(kids(sec(list), item).map((e) => txt(e, 'Name')).filter(Boolean))];
  const yes = (v: string) => /^(true|yes|1)$/i.test(v), uniq = <T,>(l: T[]) => [...new Set(l)];
  const p = emptyProject(name), notes: string[] = [];
  p.school = txt(root, 'Institution_Name').slice(0, 200);
  const days = names('Days_List', 'Day').slice(0, 7), hours = names('Hours_List', 'Hour').slice(0, 20);
  if (!days.length || !hours.length) throw new Error('El archivo de FET no trae la lista de días o de horas.');
  p.days = days.map((d) => ({ name: d, short: d.slice(0, 2) }));
  // FET solo guarda el nombre de cada hora: los horarios de entrada y salida quedan para completar a mano
  p.periods = hours.map((h) => ({ name: h.slice(0, 10), start: '', end: '' })); p.noSpan = [];
  const n = hours.length, dayAt = new Map(days.map((d, i) => [d, i] as const)), hourAt = new Map(hours.map((h, i) => [h, i] as const));
  const slotOf = (d: string, h: string) => { const a = dayAt.get(d), b = hourAt.get(h); return a == null || b == null ? null : a * n + b; };
  p.subjects = names('Subjects_List', 'Subject').map((s, i) => ({ id: uid('s'), name: s, short: initials(s), color: PALETTE[i % PALETTE.length], difficulty: 0 }));
  p.teachers = names('Teachers_List', 'Teacher').map((t) => ({ id: uid('t'), name: t, short: t.split(',')[0].trim().slice(0, 12), off: [], avoid: [], maxConsec: 0 }));
  p.rooms = names('Rooms_List', 'Room').map((r) => ({ id: uid('r'), name: r, short: r.slice(0, 12) }));
  const subjectAt = new Map(p.subjects.map((s) => [s.name, s.id] as const)), teacherAt = new Map(p.teachers.map((t) => [t.name, t] as const)), roomAt = new Map(p.rooms.map((r) => [r.name, r.id] as const));
  // estudiantes: año → clase; sus grupos → una sola división; los subgrupos cuentan como su grupo
  const students = new Map<string, { k: Klass; g?: string }>(); let subgroups = 0, extra = 0;
  for (const y of kids(sec('Students_List'), 'Year')) {
    const yn = txt(y, 'Name'); if (!yn || students.has(yn)) continue;
    const k: Klass = { id: uid('k'), name: yn, short: yn.slice(0, 12), off: [], divisions: [] }; p.classes.push(k); students.set(yn, { k });
    const groups: { id: string; name: string }[] = [];
    for (const g of kids(y, 'Group')) {
      const gn = txt(g, 'Name'); if (!gn) continue;
      // un grupo repetido en otro año, o más de 12 en un año, se toma como la clase entera
      const ok = !students.has(gn) && groups.length < 12, id = ok ? uid('g') : undefined, ref = students.get(gn) || { k, g: id };
      if (ok) { groups.push({ id: id!, name: gn.slice(0, 40) }); students.set(gn, ref); } else if (!students.has(gn)) { students.set(gn, { k }); extra++; }
      for (const s of kids(g, 'Subgroup')) { const sn = txt(s, 'Name'); if (sn && !students.has(sn)) { students.set(sn, ref); subgroups++; } }
    }
    if (groups.length) k.divisions.push({ id: uid('d'), groups });
  }
  // actividades: las que coinciden en materia, docentes, estudiantes y duración son una sola lección
  const lessons = new Map<string, { lesson: Lesson; acts: string[] }>(), lessonOf = new Map<string, Lesson>();
  let inactive = 0, clipped = 0; const unknown = new Set<string>();
  for (const a of kids(sec('Activities_List'), 'Activity')) {
    const active = txt(a, 'Active'); if (active && !yes(active)) { inactive++; continue; }
    const subject = subjectAt.get(txt(a, 'Subject')) || '', teachers = uniq(texts(a, 'Teacher').map((t) => teacherAt.get(t)?.id).filter((x): x is string => !!x));
    const refs = texts(a, 'Students').map((s) => { const r = students.get(s); if (!r) unknown.add(s); return r; }).filter((x): x is { k: Klass; g?: string } => !!x);
    const classes = uniq(refs.map((r) => r.k.id)), whole = new Set(refs.filter((r) => !r.g).map((r) => r.k.id)), groups = uniq(refs.filter((r) => r.g && !whole.has(r.k.id)).map((r) => r.g!));
    let duration = Math.max(1, Math.round(Number(txt(a, 'Duration')) || 1)); if (duration > n) { duration = n; clipped++; }
    if (!subject) notes.push('Hay actividades sin materia.');
    const key = JSON.stringify([subject, [...teachers].sort(), [...classes].sort(), [...groups].sort(), duration]);
    let e = lessons.get(key); if (!e) { e = { lesson: { id: uid('l'), subject, teachers, classes, groups, count: 0, duration, rooms: [] }, acts: [] }; lessons.set(key, e); }
    e.lesson.count++; const id = txt(a, 'Id'); e.acts.push(id); if (id) lessonOf.set(id, e.lesson);
  }
  // restricciones de tiempo
  const where = new Map<string, { slot: number; fixed: boolean }>(), ignored = new Map<string, number>(), skip = (e: Element) => ignored.set(e.tagName, (ignored.get(e.tagName) || 0) + 1);
  const times = (e: Element) => kids(e, 'Not_Available_Time').map((t) => slotOf(txt(t, 'Day'), txt(t, 'Hour'))).filter((x): x is number => x != null);
  const add = (off: number[], more: number[]) => { for (const s of more) if (!off.includes(s)) off.push(s); off.sort((a, b) => a - b); };
  const silent = /^(ConstraintBasicCompulsory(Time|Space)|ConstraintBreakTimes)$/;
  for (const c of kids(sec('Time_Constraints_List'))) {
    if (silent.test(c.tagName)) continue;
    const act = txt(c, 'Active'); if (act && !yes(act)) continue;
    if (c.tagName === 'ConstraintTeacherNotAvailableTimes') { const t = teacherAt.get(txt(c, 'Teacher')); if (t) add(t.off, times(c)); else skip(c); }
    else if (c.tagName === 'ConstraintStudentsSetNotAvailableTimes') { const r = students.get(txt(c, 'Students')); if (r && !r.g) add(r.k.off, times(c)); else skip(c); }
    else if (c.tagName === 'ConstraintActivityPreferredStartingTime') { const id = txt(c, 'Activity_Id'), slot = slotOf(txt(c, 'Preferred_Day'), txt(c, 'Preferred_Hour')); if (lessonOf.has(id) && slot != null) where.set(id, { slot, fixed: yes(txt(c, 'Permanently_Locked')) }); else skip(c); }
    else skip(c);
  }
  // restricciones de espacio: salones por actividad y, si la lección no tiene ninguno, los de la materia
  const roomOf = new Map<string, string>(), bySubject = new Map<string, string[]>();
  for (const c of kids(sec('Space_Constraints_List'))) {
    if (silent.test(c.tagName)) continue;
    const act = txt(c, 'Active'); if (act && !yes(act)) continue;
    if (c.tagName === 'ConstraintActivityPreferredRoom') { const id = txt(c, 'Activity_Id'), l = lessonOf.get(id), r = roomAt.get(txt(c, 'Room')); if (l && r) { roomOf.set(id, r); if (!l.rooms.includes(r)) l.rooms.push(r); } else skip(c); }
    else if (c.tagName === 'ConstraintSubjectPreferredRoom' || c.tagName === 'ConstraintSubjectPreferredRooms') {
      const s = subjectAt.get(txt(c, 'Subject')), rs = [...texts(c, 'Room'), ...texts(c, 'Preferred_Room')].map((r) => roomAt.get(r)).filter((x): x is string => !!x);
      if (s && rs.length) bySubject.set(s, uniq([...(bySubject.get(s) || []), ...rs])); else skip(c);
    } else skip(c);
  }
  const cards: Card[] = [];
  for (const { lesson, acts } of lessons.values()) {
    if (!lesson.rooms.length) lesson.rooms = (bySubject.get(lesson.subject) || []).slice();
    p.lessons.push(lesson);
    for (const id of acts) { const w = where.get(id); cards.push({ id: uid('c'), lesson: lesson.id, slot: w ? w.slot : null, room: (w && roomOf.get(id)) || null, fixed: !!w && w.fixed }); }
  }
  const out = syncCards({ ...p, cards }), placed = out.cards.filter((c) => c.slot != null).length, fixed = out.cards.filter((c) => c.fixed).length;
  notes.push(`${p.classes.length} grupos, ${p.teachers.length} docentes, ${p.subjects.length} materias, ${p.rooms.length} salones y ${p.lessons.length} lecciones (${out.cards.length} clases por semana).`);
  notes.push(placed ? `${placed} clases ya ubicadas en la grilla (${fixed} fijas).` : 'El archivo no trae clases ubicadas: solo los datos.');
  notes.push('FET no guarda la hora de entrada y salida de cada módulo: completalas en Datos.');
  if (subgroups) notes.push(`${subgroups} subgrupos se tomaron como el grupo al que pertenecen.`);
  if (extra) notes.push(`${extra} grupos de más (se admiten hasta 12 por año) se tomaron como la clase entera.`);
  if (inactive) notes.push(`${inactive} actividades inactivas no se importaron.`);
  if (clipped) notes.push(`${clipped} actividades duraban más que el día y se recortaron.`);
  if (unknown.size) notes.push(`Hay actividades para estudiantes que no están en la lista: ${[...unknown].slice(0, 5).join(', ')}${unknown.size > 5 ? '…' : ''}.`);
  const ign = [...ignored.values()].reduce((a, b) => a + b, 0);
  if (ign) notes.push(`Se ignoraron ${ign} restricciones que no tienen equivalente acá (${[...ignored.keys()].map((k) => k.replace(/^Constraint/, '')).slice(0, 8).join(', ')}${ignored.size > 8 ? '…' : ''}).`);
  return { project: out, notes: uniq(notes) };
}

// ---------- CSV ----------
/** Sin tildes ni mayúsculas, para comparar nombres. */
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Sigla: iniciales de las palabras, o las primeras letras si es una sola. */
function initials(name: string): string {
  const words = name.split(/[^\p{L}\p{N}°º]+/u).filter((w) => w && !/^(de|del|la|las|el|los|y|e|en|a)$/i.test(w));
  return (words.length > 1 ? words.map((w) => w[0].toUpperCase()).join('') : (words[0] || name).slice(0, 3)).slice(0, 6);
}
function parseCsv(text: string): string[][] {
  const src = text.replace(/^\ufeff/, ''), first = src.split(/\r?\n/).find((l) => l.trim()) || '';
  const count = (c: string) => first.replace(/"[^"]*"/g, '').split(c).length - 1, sep = [';', '\t', ','].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) { if (c !== '"') cell += c; else if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { cell = ''; quoted = true; }
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell.trim()); rows.push(row);
  return rows.filter((r) => r.some(Boolean));
}

/** Agrega lecciones desde una planilla: Materia; Docente; Grupo; Veces; Módulos; Salón. Crea lo que falte. */
export function importCsv(text: string, base: Project): { project: Project; notes: string[] } {
  const rows = parseCsv(text), head = (rows[0] || []).map(norm), col = (...keys: string[]) => head.findIndex((h) => keys.some((k) => h === k || h.startsWith(k)));
  const cM = col('materia', 'asignatura'), cD = col('docente', 'profesor'), cG = col('grupo', 'clase', 'curso'), cV = col('veces', 'frecuencia'), cP = col('modulo', 'duracion', 'bloque'), cR = col('salon', 'aula');
  if (cM < 0 || cG < 0) throw new Error('La planilla tiene que tener una primera fila de títulos con, por lo menos, las columnas «Materia» y «Grupo».');
  const p: Project = { ...base, subjects: [...base.subjects], teachers: [...base.teachers], classes: [...base.classes], rooms: [...base.rooms], lessons: [...base.lessons], updated: new Date().toISOString() };
  const made = { s: 0, t: 0, k: 0, r: 0 }, cut = (s: string, n = 120) => s.slice(0, n), split = (v: string | undefined, re: RegExp) => [...new Set((v || '').split(re).map((x) => x.trim()).filter(Boolean))];
  const finder = <T extends { id: string; name: string; short: string }>(list: T[], make: (name: string) => T, kind: keyof typeof made) => {
    const at = new Map<string, string>(); for (const x of list) for (const k of [x.short, x.name]) if (k && !at.has(norm(k))) at.set(norm(k), x.id);
    return (name: string) => { const k = norm(name); let id = at.get(k); if (!id) { const x = make(cut(name)); list.push(x); id = x.id; at.set(k, id); made[kind]++; } return id; };
  };
  const subject = finder(p.subjects, (name) => ({ id: uid('s'), name, short: initials(name), color: PALETTE[p.subjects.length % PALETTE.length], difficulty: 0 }), 's');
  const teacher = finder(p.teachers, (name) => ({ id: uid('t'), name, short: cut(name.split(',')[0].trim(), 12), off: [], avoid: [], maxConsec: 0 }), 't');
  const klass = finder(p.classes, (name) => ({ id: uid('k'), name, short: cut(name, 12), off: [], divisions: [] }), 'k');
  const room = finder(p.rooms, (name) => ({ id: uid('r'), name, short: cut(name, 12) }), 'r');
  const int = (v: string | undefined, max: number) => { const x = Math.round(Number((v || '').replace(',', '.'))); return Number.isFinite(x) && x >= 1 ? Math.min(max, x) : 1; };
  let added = 0, skipped = 0;
  for (const r of rows.slice(1)) {
    const m = r[cM] || ''; if (!m) { skipped++; continue; }
    p.lessons.push({ id: uid('l'), subject: subject(m), teachers: cD < 0 ? [] : split(r[cD], /[/+]/).map(teacher), classes: split(r[cG], /[/+]/).map(klass), groups: [],
      count: cV < 0 ? 1 : int(r[cV], 40), duration: cP < 0 ? 1 : int(r[cP], p.periods.length), rooms: cR < 0 ? [] : split(r[cR], /[/+]/).map(room) });
    added++;
  }
  const notes = [`${added} lecciones agregadas.`];
  const news = [[made.k, 'grupos'], [made.t, 'docentes'], [made.s, 'materias'], [made.r, 'salones']].filter(([c]) => c).map(([c, w]) => `${c} ${w}`);
  if (news.length) notes.push(`Se crearon ${news.join(', ')} que no estaban cargados.`);
  if (skipped) notes.push(`${skipped} filas sin materia se saltearon.`);
  return { project: syncCards(p), notes };
}

/** Las tarjetas ubicadas de una clase o un docente, con el módulo en que empieza y termina cada una. */
function placedOf(p: Project, kind: 'clase' | 'docente', id: string) {
  const ix = index(p), n = p.periods.length;
  return { ix, list: ix.all.filter((x) => x.day >= 0 && x.day < p.days.length && (kind === 'clase' ? x.lesson.classes : x.lesson.teachers).includes(id)).map((x) => ({ ...x, last: Math.min(n - 1, x.period + Math.max(1, x.duration) - 1) })) };
}

/** Una grilla por clase o por docente, para abrir en Excel o en cualquier planilla. */
export function exportCsv(p: Project, kind: 'clase' | 'docente'): string {
  const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? "'" + v : v; return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['', ...p.periods.map((x) => x.name + (x.start || x.end ? ` (${x.start}-${x.end})` : ''))], lines: string[] = [];
  const owners: { id: string; name: string }[] = kind === 'clase' ? p.classes : p.teachers;
  for (const o of owners) {
    const { list } = placedOf(p, kind, o.id);
    if (lines.length) lines.push('');
    lines.push(cell(o.name), head.map(cell).join(';'));
    p.days.forEach((d, di) => lines.push([d.name, ...p.periods.map((_, q) => list.filter((x) => x.day === di && x.period <= q && q <= x.last).map((x) => {
      const who = (kind === 'clase' ? x.teachers : x.classes).map((y) => y.short || y.name).filter(Boolean).join(', ');
      return (x.subject ? x.subject.short || x.subject.name : '?') + (who ? ' · ' + who : '');
    }).join(' / '))].map(cell).join(';')));
  }
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}

// ---------- iCalendar ----------
/** Calendario (.ics) con una cita semanal por cada clase ubicada; horas locales «flotantes», sin zona horaria. */
export function exportIcal(p: Project, kind: 'clase' | 'docente', id: string, firstMonday: string /* AAAA-MM-DD */, until: string /* AAAA-MM-DD */): string {
  const date = (s: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim()), t = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; if (Number.isNaN(t)) throw new Error('La fecha tiene que ser del tipo AAAA-MM-DD.'); return t; };
  const two = (x: number) => String(x).padStart(2, '0'), ymd = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}`; };
  const time = (s: string) => { const m = /^\s*(\d{1,2})[:.h](\d{2})\s*$/.exec(s || ''); return m && +m[1] < 24 && +m[2] < 60 ? `${two(+m[1])}${m[2]}00` : null; };
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n|\r/g, '\\n');
  // líneas de hasta 75 octetos (UTF-8), sin partir un carácter al medio
  const fold = (line: string) => { let out = '', len = 0; for (const ch of line) { const c = ch.codePointAt(0)!, b = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; if (len + b > 75) { out += '\r\n '; len = 1; } out += ch; len += b; } return out; };
  const start = date(firstMonday), end = ymd(date(until)), now = new Date(), stamp = `${ymd(now.getTime())}T${two(now.getUTCHours())}${two(now.getUTCMinutes())}${two(now.getUTCSeconds())}Z`;
  const { ix, list } = placedOf(p, kind, id), owner = kind === 'clase' ? ix.classes.get(id) : ix.teachers.get(id), safe = (s: string) => s.replace(/[^\w-]/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gestionado//Horarios//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc([p.name, owner?.name].filter(Boolean).join(' · '))}`];
  for (const x of list.sort((a, b) => a.card.slot! - b.card.slot!)) {
    const from = time(p.periods[x.period]?.start), to = time(p.periods[x.last]?.end); if (!from || !to || to <= from) continue;
    const day = ymd(start + x.day * 86400000), room = x.card.room ? ix.rooms.get(x.card.room) : undefined;
    const who = kind === 'clase' ? x.teachers.map((t) => t.name) : x.classes.map((k) => k.short || k.name), detail = [...who, ...(kind === 'docente' ? x.groups : [])].filter(Boolean).join(', ');
    lines.push('BEGIN:VEVENT', `UID:${safe(x.card.id)}-${kind}-${safe(id)}@horarios.gestionado`, `DTSTAMP:${stamp}`, `DTSTART:${day}T${from}`, `DTEND:${day}T${to}`, `RRULE:FREQ=WEEKLY;UNTIL=${end}T235959`,
      `SUMMARY:${esc((x.subject?.name || 'Clase') + (detail ? ' · ' + detail : ''))}`, ...(kind === 'clase' && x.groups.length ? [`DESCRIPTION:${esc(x.groups.join(', '))}`] : []), ...(room ? [`LOCATION:${esc(room.name)}`] : []), 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
