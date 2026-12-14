// Compatibilidad con aSc Horarios: lee y escribe el archivo «aSc Timetables XML»
// (en aSc: Archivo → Exportar → aSc Timetables XML). El formato nativo .roz es cerrado y no se puede leer.
import { emptyProject, PALETTE, syncCards, uid, type Card, type Project } from './modelo';

/** aSc suele guardar el XML en la codificación de Windows; se respeta la que declara el archivo. */
export function decodeXml(buf: ArrayBuffer): string {
  const head = new TextDecoder('ascii').decode(buf.slice(0, 200)), enc = (/encoding\s*=\s*["']([\w-]+)["']/i.exec(head) || [])[1] || 'utf-8';
  try { return new TextDecoder(enc).decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}
const list = (v: string | null) => (v || '').split(',').map((x) => x.trim()).filter(Boolean);

export function importAsc(xml: string, name = 'Horario importado de aSc'): { project: Project; notes: string[] } {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror') || !doc.querySelector('timetable')) throw new Error('El archivo no es un «aSc Timetables XML». En aSc elegí Archivo → Exportar → aSc Timetables XML.');
  const all = (tag: string) => Array.from(doc.getElementsByTagName(tag)), at = (e: Element, k: string) => (e.getAttribute(k) || '').trim();
  const p = emptyProject(name), notes: string[] = [];
  const shown = at(doc.querySelector('timetable')!, 'displayname'); p.school = /^aSc\b/i.test(shown) ? '' : shown; // aSc pone ahí el nombre del formato, no el de la institución
  // módulos
  const periods = all('period').map((e) => ({ key: at(e, 'period') || at(e, 'name'), name: at(e, 'short') || at(e, 'name') || at(e, 'period'), start: at(e, 'starttime'), end: at(e, 'endtime') })).filter((x) => x.key);
  if (periods.length) p.periods = periods.slice(0, 20).map(({ name, start, end }) => ({ name, start, end }));
  const periodAt = new Map(periods.map((x, i) => [x.key, i] as const));
  // días: las definiciones con un solo «1» nombran cada día
  const defs = all('daysdef').map((e) => ({ days: list(at(e, 'days')), name: at(e, 'name'), short: at(e, 'short') }));
  const width = Math.max(0, ...defs.flatMap((d) => d.days.map((x) => x.length)));
  if (width > 0 && width <= 7) p.days = Array.from({ length: width }, (_, i) => { const d = defs.find((x) => x.days.length === 1 && x.days[0].indexOf('1') === i && x.days[0].lastIndexOf('1') === i); return { name: d?.name || p.days[i]?.name || `Día ${i + 1}`, short: d?.short || p.days[i]?.short || String(i + 1) }; });
  const n = p.periods.length;
  // recreos: donde hay tiempo entre el fin de un módulo y el comienzo del siguiente
  const min = (t: string) => { const m = /^(\d+):(\d+)/.exec(t); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
  p.noSpan = p.periods.map((x, i) => (i + 1 < n && min(p.periods[i + 1].start) - min(x.end) > 0 ? i : -1)).filter((i) => i >= 0);
  const ids = new Map<string, string>(), map = (kind: string, old: string) => { const k = kind + ':' + old; if (!ids.has(k)) ids.set(k, uid(kind)); return ids.get(k)!; };
  p.subjects = all('subject').filter((e) => at(e, 'id')).map((e, i) => ({ id: map('s', at(e, 'id')), name: at(e, 'name'), short: at(e, 'short') || at(e, 'name').slice(0, 4), color: PALETTE[i % PALETTE.length], difficulty: 0 }));
  p.teachers = all('teacher').filter((e) => at(e, 'id')).map((e) => ({ id: map('t', at(e, 'id')), name: at(e, 'name') || [at(e, 'lastname'), at(e, 'firstname')].filter(Boolean).join(', '), short: at(e, 'short'), off: [], avoid: [], maxConsec: 0 }));
  p.rooms = all('classroom').filter((e) => at(e, 'id')).map((e) => ({ id: map('r', at(e, 'id')), name: at(e, 'name'), short: at(e, 'short') || at(e, 'name') }));
  p.classes = all('class').filter((e) => at(e, 'id')).map((e) => ({ id: map('k', at(e, 'id')), name: at(e, 'name'), short: at(e, 'short') || at(e, 'name'), off: [], divisions: [] }));
  // grupos: los de una misma división de una clase son paralelos entre sí
  const whole = new Set<string>(), groupOk = new Set<string>();
  for (const e of all('group')) {
    const gid = at(e, 'id'), k = p.classes.find((c) => c.id === ids.get('k:' + at(e, 'classid'))); if (!gid || !k) continue;
    if (at(e, 'entireclass') === '1') { whole.add(gid); continue; }
    const tag = map('d', at(e, 'classid') + '/' + (at(e, 'divisiontag') || '1'));
    let d = k.divisions.find((x) => x.id === tag); if (!d) { d = { id: tag, groups: [] }; k.divisions.push(d); }
    d.groups.push({ id: map('g', gid), name: at(e, 'name') }); groupOk.add(gid);
  }
  const has = (kind: string, v: string | null) => list(v).filter((x) => ids.has(kind + ':' + x)).map((x) => ids.get(kind + ':' + x)!);
  const lessonAt = new Map<string, string>();
  for (const e of all('lesson')) {
    const per = Math.max(1, Math.round(Number(at(e, 'periodspercard')) || 1)), week = Number(at(e, 'periodsperweek').replace(',', '.')) || per;
    const id = uid('l'); lessonAt.set(at(e, 'id'), id);
    const classes = has('k', at(e, 'classids') || at(e, 'classid')), subject = has('s', at(e, 'subjectid'))[0] || '';
    if (!subject) notes.push('Hay lecciones sin materia.');
    p.lessons.push({ id, subject, teachers: has('t', at(e, 'teacherids') || at(e, 'teacherid')), classes, groups: list(at(e, 'groupids')).filter((g) => groupOk.has(g)).map((g) => ids.get('g:' + g)!), count: Math.max(0, Math.round(week / per)), duration: Math.min(per, n), rooms: has('r', at(e, 'classroomids')) });
  }
  // tarjetas: dónde quedó cada lección en el horario de aSc
  // aSc escribe una fila por módulo: una clase doble son dos filas seguidas del mismo día, que acá se vuelven a unir.
  const cards: Card[] = []; let lost = 0;
  const rows = new Map<string, { day: number; per: number; room: string | null }[]>();
  for (const e of all('card')) {
    const lesson = lessonAt.get(at(e, 'lessonid')), day = at(e, 'days').indexOf('1'), per = periodAt.get(at(e, 'period'));
    if (!lesson) { lost++; continue; }
    const ok = day >= 0 && day < p.days.length && per != null && per < n;
    if (!rows.has(lesson)) rows.set(lesson, []);
    rows.get(lesson)!.push({ day: ok ? day : -1, per: ok ? per! : -1, room: has('r', at(e, 'classroomids'))[0] || null });
  }
  for (const [lesson, list] of rows) {
    const dur = p.lessons.find((l) => l.id === lesson)?.duration || 1, loose = list.filter((x) => x.day < 0);
    const seen = list.filter((x) => x.day >= 0).sort((x, y) => x.day - y.day || x.per - y.per);
    for (let i = 0; i < seen.length;) {
      let j = i + 1; while (j < seen.length && j - i < dur && seen[j].day === seen[i].day && seen[j].per === seen[j - 1].per + 1) j++;
      cards.push({ id: uid('c'), lesson, slot: seen[i].day * n + seen[i].per, room: seen[i].room, fixed: false }); i = j;
    }
    for (let i = 0; i < loose.length; i += dur) cards.push({ id: uid('c'), lesson, slot: null, room: loose[i].room, fixed: false });
  }
  const placed = cards.filter((c) => c.slot != null).length;
  const out = syncCards({ ...p, cards });
  notes.push(`${p.classes.length} grupos, ${p.teachers.length} docentes, ${p.subjects.length} materias, ${p.rooms.length} salones y ${p.lessons.length} lecciones.`);
  notes.push(placed ? `${placed} clases ya ubicadas en la grilla.` : 'El archivo no trae el horario armado: solo los datos.');
  if (lost) notes.push(`${lost} tarjetas hacían referencia a lecciones que no están en el archivo.`);
  if (all('lesson').length === 10 || all('card').length === 10) notes.push('Atención: tu licencia de aSc exporta solo 10 lecciones. Los grupos, docentes y materias vienen completos; las lecciones que faltan podés cargarlas en Datos → Lecciones, a mano o con «Importar planilla (.csv)».');
  return { project: out, notes: [...new Set(notes)] };
}

const esc = (s: unknown) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Escribe un «aSc Timetables XML» con los datos y el horario, para abrirlo en aSc (Archivo → Importar). */
export function exportAsc(p: Project): string {
  const row = (tag: string, a: Record<string, unknown>) => `      <${tag} ${Object.entries(a).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`;
  const table = (tag: string, cols: string, rows: string[]) => `   <${tag} options="canadd,export:silent" columns="${cols}">\n${rows.join('\n')}\n   </${tag}>`;
  const d = p.days.length, bits = (i: number) => Array.from({ length: d }, (_, k) => (k === i ? '1' : '0')).join('');
  const wholeId = (k: string) => 'W' + k, lessons = new Map(p.lessons.map((l) => [l.id, l] as const));
  const parts = [
    table('periods', 'period,name,short,starttime,endtime', p.periods.map((x, i) => row('period', { name: x.name, short: x.name, period: i + 1, starttime: x.start, endtime: x.end }))),
    table('daysdefs', 'id,days,name,short', [row('daysdef', { id: 'DANY', name: 'Cualquier día', short: 'X', days: p.days.map((_, i) => bits(i)).join(',') }), row('daysdef', { id: 'DALL', name: 'Todos los días', short: 'T', days: '1'.repeat(d) }), ...p.days.map((x, i) => row('daysdef', { id: 'D' + i, name: x.name, short: x.short, days: bits(i) }))]),
    table('weeksdefs', 'id,weeks,name,short', [row('weeksdef', { id: 'WALL', name: 'Todas las semanas', short: 'Todas', weeks: '1' })]),
    table('termsdefs', 'id,terms,name,short', [row('termsdef', { id: 'TALL', name: 'Todo el año', short: 'Año', terms: '1' })]),
    table('subjects', 'id,name,short,partner_id', p.subjects.map((s) => row('subject', { id: s.id, name: s.name, short: s.short, partner_id: '' }))),
    table('teachers', 'id,name,short,gender,color,partner_id', p.teachers.map((t) => row('teacher', { id: t.id, name: t.name, short: t.short, gender: '', color: '', partner_id: '' }))),
    table('classrooms', 'id,name,short,capacity,partner_id', p.rooms.map((r) => row('classroom', { id: r.id, name: r.name, short: r.short, capacity: '*', partner_id: '' }))),
    table('classes', 'id,name,short,teacherid,classroomids,grade,partner_id', p.classes.map((k) => row('class', { id: k.id, name: k.name, short: k.short, teacherid: '', classroomids: '', grade: '', partner_id: '' }))),
    table('groups', 'id,classid,name,entireclass,divisiontag,studentcount', p.classes.flatMap((k) => [row('group', { id: wholeId(k.id), name: 'Clase completa', classid: k.id, entireclass: 1, divisiontag: 0, studentcount: '' }),
      ...k.divisions.flatMap((dv, i) => dv.groups.map((g) => row('group', { id: g.id, name: g.name, classid: k.id, entireclass: 0, divisiontag: i + 1, studentcount: '' })))])),
    table('lessons', 'id,subjectid,classids,groupids,teacherids,classroomids,periodspercard,periodsperweek,daysdefid,weeksdefid,termsdefid,seminargroup,capacity,partner_id', p.lessons.map((l) => {
      const owner = (g: string) => p.classes.find((k) => k.divisions.some((dv) => dv.groups.some((x) => x.id === g)))?.id;
      const groups = l.classes.flatMap((k) => { const own = l.groups.filter((g) => owner(g) === k); return own.length ? own : [wholeId(k)]; });
      return row('lesson', { id: l.id, classids: l.classes.join(','), subjectid: l.subject, periodspercard: l.duration, periodsperweek: (l.count * l.duration).toFixed(1), teacherids: l.teachers.join(','), classroomids: l.rooms.join(','), groupids: groups.join(','), capacity: '*', seminargroup: '', termsdefid: 'TALL', weeksdefid: 'WALL', daysdefid: 'DANY', partner_id: '' }); })),
    table('cards', 'lessonid,classroomids,period,weeks,terms,days', p.cards.filter((c) => c.slot != null && lessons.has(c.lesson)).flatMap((c) => Array.from({ length: lessons.get(c.lesson)!.duration }, (_, k) => row('card', { lessonid: c.lesson, classroomids: c.room || '', period: (c.slot! % p.periods.length) + 1 + k, weeks: '1', terms: '1', days: bits(Math.floor(c.slot! / p.periods.length)) })))),
  ];
  return `<?xml version="1.0" encoding="utf-8"?>\n<timetable ascttversion="2026.1.1" importtype="database" options="idprefix:GST" displayname="${esc(p.school || p.name)}" displaycountries="uy">\n${parts.join('\n')}\n</timetable>\n`;
}
