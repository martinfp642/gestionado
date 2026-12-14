// Modelo de datos de un proyecto de horarios y su traducción al problema que resuelve el motor.
export interface Period { name: string; start: string; end: string }
export interface Day { name: string; short: string }
export interface Subject { id: string; name: string; short: string; color: string; difficulty: number }
export interface Teacher { id: string; name: string; short: string; off: number[]; avoid: number[]; maxConsec: number }
export interface Group { id: string; name: string }
export interface Division { id: string; groups: Group[] }
export interface Klass { id: string; name: string; short: string; off: number[]; divisions: Division[] }
export interface Room { id: string; name: string; short: string }
/** Qué se dicta, quién, a quién y cuántas veces por semana. `groups` vacío = las clases enteras. */
export interface Lesson { id: string; subject: string; teachers: string[]; classes: string[]; groups: string[]; count: number; duration: number; rooms: string[] }
/** Cada una de las veces que una lección aparece en la grilla. */
export interface Card { id: string; lesson: string; slot: number | null; room: string | null; fixed: boolean }
export interface Weights { unplaced: number; class_gap: number; class_late_start: number; teacher_gap: number; teacher_day: number; teacher_avoid: number; teacher_consec: number; repeat_day: number; hard_late: number }
export interface Project {
  schema: 1; id: string; name: string; school: string; updated: string;
  days: Day[]; periods: Period[]; noSpan: number[];
  subjects: Subject[]; teachers: Teacher[]; classes: Klass[]; rooms: Room[]; lessons: Lesson[]; cards: Card[];
  weights: Weights;
  /** Publicado: quien tenga el enlace de solo lectura puede verlo. */
  shared?: boolean;
  /** Hoja del cuestionario de aspiración horaria. */
  survey?: string;
}

export const WEIGHTS: Weights = { unplaced: 100000, class_gap: 1000, class_late_start: 60, teacher_gap: 30, teacher_day: 20, teacher_avoid: 40, teacher_consec: 50, repeat_day: 200, hard_late: 2 };
export const WEIGHT_LABELS: Record<Exclude<keyof Weights, 'unplaced'>, [string, string]> = {
  class_gap: ['Horas libres de los grupos', 'Módulos vacíos entre dos clases de un mismo grupo.'],
  class_late_start: ['Entrada tardía de los grupos', 'Módulos vacíos al comienzo del día.'],
  teacher_gap: ['Horas puente de docentes', 'Módulos vacíos entre dos clases de un docente.'],
  teacher_day: ['Días de trabajo de docentes', 'Cada día que un docente tiene que venir.'],
  teacher_avoid: ['Preferencias de docentes', 'Clases en módulos que el docente prefiere evitar.'],
  teacher_consec: ['Módulos seguidos', 'Exceso sobre el máximo de módulos seguidos de un docente.'],
  repeat_day: ['Materia repetida en el día', 'La misma materia dos veces el mismo día (fuera de un bloque).'],
  hard_late: ['Materias exigentes tarde', 'Materias marcadas como exigentes en las últimas horas.'],
};
export const PALETTE = ['#00c000', '#00b0f0', '#ff6666', '#c09c00', '#b79cff', '#ffc266', '#00bfbf', '#ff9bff', '#9cff9c', '#5a8bff', '#ffff66', '#c0c0c0', '#ff00d0', '#80c000', '#ff8055', '#66e0ff', '#d9ff99', '#a05cff', '#ffbf9c', '#33cc99', '#ffd9ff', '#c2185b', '#8d6e63', '#90a4ae'];
export const DAYS: Day[] = [['Lunes', 'Lu'], ['Martes', 'Ma'], ['Miércoles', 'Mi'], ['Jueves', 'Ju'], ['Viernes', 'Vi']].map(([name, short]) => ({ name, short }));

let seq = 0;
export const uid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
export const slotsOf = (p: Project) => p.days.length * p.periods.length;
/** Texto negro o blanco según el fondo. */
export function ink(color: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(color); if (!m) return '#111';
  const n = parseInt(m[1], 16), l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 140 ? '#111' : '#fff';
}

export function emptyProject(name: string): Project {
  const times = ['7:45', '8:25', '9:10', '9:50', '10:35', '11:15', '12:15', '12:55', '13:40', '14:20'], ends = ['8:25', '9:05', '9:50', '10:30', '11:15', '11:55', '12:55', '13:35', '14:20', '15:00'];
  return { schema: 1, id: uid('h'), name, school: '', updated: new Date().toISOString(), days: DAYS.map((d) => ({ ...d })), periods: times.map((start, i) => ({ name: String(i + 1), start, end: ends[i] })), noSpan: [1, 3, 5, 7],
    subjects: [], teachers: [], classes: [], rooms: [], lessons: [], cards: [], weights: { ...WEIGHTS } };
}

/** Deja exactamente `count` tarjetas por lección, conservando las que ya están ubicadas. */
export function syncCards(p: Project): Project {
  const byLesson = new Map<string, Card[]>(); for (const c of p.cards) { const l = byLesson.get(c.lesson); if (l) l.push(c); else byLesson.set(c.lesson, [c]); }
  const cards: Card[] = []; let changed = false;
  for (const l of p.lessons) {
    const have = (byLesson.get(l.id) || []).slice().sort((a, b) => Number(a.slot == null) - Number(b.slot == null));
    const n = Math.max(0, Math.min(40, Math.round(l.count)));
    if (have.length !== n) changed = true;
    for (let i = 0; i < n; i++) cards.push(have[i] || { id: uid('c'), lesson: l.id, slot: null, room: null, fixed: false });
  }
  if (!changed && cards.length === p.cards.length) return p;
  return { ...p, cards };
}

// ---------- problema para el motor ----------
export interface Problem { days: number; periods: number; no_span: number[]; teachers: { off: number[]; avoid: number[]; max_consec: number }[]; atoms: number; atom_class: number[]; classes: { off: number[] }[]; rooms: number;
  activities: { teachers: number[]; atoms: number[]; classes: number[]; duration: number; rooms: number[]; fixed?: number; group: number; difficulty: number }[]; weights: Weights }
export interface Solution { start: number[]; room: number[] }
export interface Compiled { problem: Problem; cards: string[]; solution: Solution; warnings: string[] }

/** Los estudiantes de una clase se parten en «átomos»: una combinación de un grupo por cada división. */
export function compile(p: Project): Compiled {
  const idx = <T extends { id: string }>(list: T[]) => new Map(list.map((x, i) => [x.id, i] as const));
  const ti = idx(p.teachers), ci = idx(p.classes), ri = idx(p.rooms), li = idx(p.lessons), si = idx(p.subjects);
  const base: number[] = [], sizes: number[][] = [], where = new Map<string, { c: number; d: number; g: number }>();
  let atoms = 0; const atomClass: number[] = [];
  p.classes.forEach((k, c) => {
    const divs = k.divisions.filter((d) => d.groups.length > 1);
    base.push(atoms); sizes.push(divs.map((d) => d.groups.length));
    divs.forEach((d, di) => d.groups.forEach((g, gi) => where.set(g.id, { c, d: di, g: gi })));
    const count = sizes[c].reduce((a, b) => a * b, 1); atoms += count; for (let a = 0; a < count; a++) atomClass.push(c);
  });
  const classAtoms = (c: number, pick?: { d: number; g: number }[]) => {
    const total = sizes[c].reduce((a, b) => a * b, 1), out: number[] = [];
    for (let a = 0; a < total; a++) {
      let rest = a, ok = !pick || pick.length === 0;
      const coord = sizes[c].map((n) => { const v = rest % n; rest = Math.floor(rest / n); return v; });
      if (pick) ok = pick.some((q) => coord[q.d] === q.g) || pick.length === 0;
      if (ok) out.push(base[c] + a);
    }
    return out;
  };
  const warnings: string[] = [], cards: string[] = [], solution: Solution = { start: [], room: [] };
  const problem: Problem = { days: p.days.length, periods: p.periods.length, no_span: p.noSpan, atoms, atom_class: atomClass, rooms: p.rooms.length, weights: p.weights,
    teachers: p.teachers.map((t) => ({ off: t.off, avoid: t.avoid, max_consec: t.maxConsec || 0 })), classes: p.classes.map((k) => ({ off: k.off })), activities: [] };
  const lessons = new Map(p.lessons.map((l) => [l.id, l] as const));
  for (const card of p.cards) {
    const l = lessons.get(card.lesson); if (!l) continue;
    const cls = l.classes.map((id) => ci.get(id)).filter((x): x is number => x != null);
    const picks = l.groups.map((g) => where.get(g)).filter((x): x is { c: number; d: number; g: number } => x != null);
    const at = new Set<number>(); for (const c of cls) for (const a of classAtoms(c, picks.filter((q) => q.c === c))) at.add(a);
    const fixed = card.fixed && card.slot != null ? card.slot : undefined;
    problem.activities.push({ teachers: l.teachers.map((id) => ti.get(id)).filter((x): x is number => x != null), atoms: [...at], classes: cls, duration: Math.max(1, Math.min(p.periods.length, Math.round(l.duration) || 1)),
      rooms: l.rooms.map((id) => ri.get(id)).filter((x): x is number => x != null), ...(fixed != null ? { fixed } : {}), group: li.get(l.id) || 0, difficulty: (p.subjects[si.get(l.subject) ?? -1] || { difficulty: 0 }).difficulty || 0 });
    cards.push(card.id); solution.start.push(card.slot == null ? -1 : card.slot); solution.room.push(card.room ? ri.get(card.room) ?? -1 : -1);
  }
  for (const l of p.lessons) { if (!l.classes.length && !l.teachers.length) warnings.push('Hay una lección sin grupo ni docente.'); }
  return { problem, cards, solution, warnings: [...new Set(warnings)] };
}
/** Vuelca al proyecto el horario que devuelve el motor. */
export function applySolution(p: Project, cards: string[], sol: Solution): Project {
  const at = new Map(cards.map((id, i) => [id, i] as const));
  return { ...p, cards: p.cards.map((c) => { const i = at.get(c.id); if (i == null) return c; const slot = sol.start[i] < 0 ? null : sol.start[i], room = sol.room[i] < 0 ? null : (p.rooms[sol.room[i]] || { id: null }).id;
    return c.slot === slot && c.room === room ? c : { ...c, slot, room }; }) };
}

// ---------- lectura cómoda para las vistas ----------
export interface Placed { card: Card; lesson: Lesson; subject: Subject | undefined; teachers: Teacher[]; classes: Klass[]; groups: string[]; day: number; period: number; duration: number }
export function index(p: Project) {
  const by = <T extends { id: string }>(l: T[]) => new Map(l.map((x) => [x.id, x] as const));
  const subjects = by(p.subjects), teachers = by(p.teachers), classes = by(p.classes), rooms = by(p.rooms), lessons = by(p.lessons);
  const groupName = new Map<string, string>(); for (const k of p.classes) for (const d of k.divisions) for (const g of d.groups) groupName.set(g.id, g.name);
  const n = p.periods.length;
  const all: Placed[] = p.cards.map((card) => { const lesson = lessons.get(card.lesson)!; return lesson && { card, lesson, subject: subjects.get(lesson.subject), teachers: lesson.teachers.map((t) => teachers.get(t)!).filter(Boolean), classes: lesson.classes.map((c) => classes.get(c)!).filter(Boolean),
    groups: lesson.groups.map((g) => groupName.get(g) || '').filter(Boolean), day: card.slot == null ? -1 : Math.floor(card.slot / n), period: card.slot == null ? -1 : card.slot % n, duration: lesson.duration }; }).filter(Boolean);
  return { all, rooms, subjects, teachers, classes, lessons, groupName };
}
export type Index = ReturnType<typeof index>;

/** Revisa un proyecto leído de un archivo: tipos, referencias y límites. */
export function validateProject(raw: unknown): Project {
  const o = raw as Partial<Project>;
  if (!o || typeof o !== 'object' || o.schema !== 1 || !Array.isArray(o.days) || !Array.isArray(o.periods)) throw new Error('El archivo no es un proyecto de horarios de Gestionado.');
  const T = (v: unknown, n = 120) => String(v == null ? '' : v).slice(0, n), N = (v: unknown, min: number, max: number, def: number) => { const x = Number(v); return Number.isFinite(x) ? Math.max(min, Math.min(max, Math.round(x))) : def; };
  const arr = <X,>(v: unknown): X[] => (Array.isArray(v) ? v as X[] : []);
  const days = arr<Day>(o.days).slice(0, 7).map((d) => ({ name: T(d.name, 30), short: T(d.short, 6) })), periods = arr<Period>(o.periods).slice(0, 20).map((x) => ({ name: T(x.name, 10), start: T(x.start, 8), end: T(x.end, 8) }));
  if (!days.length || !periods.length) throw new Error('El proyecto no tiene días o módulos.');
  const slots = days.length * periods.length, sl = (v: unknown) => [...new Set(arr<number>(v).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x < slots))];
  const color = (v: unknown) => (/^#[0-9a-f]{6}$/i.test(T(v)) ? T(v) : '#c0c0c0'), ids = new Set<string>(), id = (v: unknown, p: string) => { let x = T(v, 60).replace(/[^\w-]/g, ''); if (!x || ids.has(x)) x = uid(p); ids.add(x); return x; };
  const subjects = arr<Subject>(o.subjects).slice(0, 500).map((s) => ({ id: id(s.id, 's'), name: T(s.name), short: T(s.short, 12), color: color(s.color), difficulty: N(s.difficulty, 0, 3, 0) }));
  const teachers = arr<Teacher>(o.teachers).slice(0, 2000).map((t) => ({ id: id(t.id, 't'), name: T(t.name), short: T(t.short, 12), off: sl(t.off), avoid: sl(t.avoid), maxConsec: N(t.maxConsec, 0, 20, 0) }));
  const classes = arr<Klass>(o.classes).slice(0, 1000).map((k) => ({ id: id(k.id, 'k'), name: T(k.name), short: T(k.short, 12), off: sl(k.off), divisions: arr<Division>(k.divisions).slice(0, 6).map((d) => ({ id: id(d.id, 'd'), groups: arr<Group>(d.groups).slice(0, 12).map((g) => ({ id: id(g.id, 'g'), name: T(g.name, 40) })) })) }));
  const rooms = arr<Room>(o.rooms).slice(0, 1000).map((r) => ({ id: id(r.id, 'r'), name: T(r.name), short: T(r.short, 12) }));
  const has = (l: { id: string }[]) => { const s = new Set(l.map((x) => x.id)); return (v: unknown) => arr<string>(v).map((x) => T(x, 60)).filter((x) => s.has(x)); };
  const hs = has(subjects), ht = has(teachers), hk = has(classes), hr = has(rooms), hg = has(classes.flatMap((k) => k.divisions.flatMap((d) => d.groups)));
  const lessons = arr<Lesson>(o.lessons).slice(0, 20000).map((l) => ({ id: id(l.id, 'l'), subject: hs([l.subject])[0] || '', teachers: ht(l.teachers), classes: hk(l.classes), groups: hg(l.groups), count: N(l.count, 0, 40, 1), duration: N(l.duration, 1, periods.length, 1), rooms: hr(l.rooms) }));
  const hl = has(lessons);
  const cards = arr<Card>(o.cards).slice(0, 100000).filter((c) => hl([c.lesson]).length).map((c) => ({ id: id(c.id, 'c'), lesson: T(c.lesson, 60), slot: c.slot == null ? null : (sl([c.slot])[0] ?? null), room: hr([c.room])[0] || null, fixed: Boolean(c.fixed) }));
  const w = (o.weights || {}) as Partial<Weights>, weights = { ...WEIGHTS }; (Object.keys(WEIGHTS) as (keyof Weights)[]).forEach((k) => { if (k !== 'unplaced') weights[k] = N(w[k], 0, 100000, WEIGHTS[k]); });
  return syncCards({ schema: 1, id: T(o.id, 60).replace(/[^\w-]/g, '') || uid('h'), name: T(o.name) || 'Horario', school: T(o.school, 200), updated: T(o.updated, 40), days, periods, noSpan: arr<number>(o.noSpan).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x < periods.length), subjects, teachers, classes, rooms, lessons, cards, weights,
    ...(o.shared === true ? { shared: true } : {}), ...(/^[\w-]{10,80}$/.test(T(o.survey)) ? { survey: T(o.survey) } : {}) });
}
