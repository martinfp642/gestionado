// Estado de la aplicación: proyecto abierto, deshacer/rehacer, guardado local y generación.
import { create } from 'zustand';
import { applySolution, compile, syncCards, validateProject, type Project, type Solution } from './modelo';
import { evaluate, Portfolio, type Progress } from './motor';
import { dbAll, dbDel, dbPut } from './db';

interface Store {
  project: Project | null; past: Project[]; future: Project[]; list: Project[]; gen: Progress | null; notice: string; readonly: boolean;
  load(): Promise<void>; open(p: Project): void; close(): void; remove(id: string): void; say(m: string): void;
  change(fn: (p: Project) => Project, tag?: string): void; quiet(fn: (p: Project) => Project): void; undo(): void; redo(): void;
  generate(fromCurrent: boolean): void; pause(): void; resume(): void; stop(): void;
  move(card: string, slot: number): Promise<void>;
}
let saveTimer: ReturnType<typeof setTimeout> | null = null, lastTag = '', lastAt = 0, genCards: string[] = [], pending: Solution | null = null, applyTimer: ReturnType<typeof setTimeout> | null = null;

/** Saca las referencias a cosas borradas y ajusta las tarjetas a las lecciones. */
function clean(p: Project): Project {
  const set = (l: { id: string }[]) => new Set(l.map((x) => x.id)), s = set(p.subjects), t = set(p.teachers), k = set(p.classes), r = set(p.rooms), g = set(p.classes.flatMap((c) => c.divisions.flatMap((d) => d.groups)));
  const keep = (v: string[], ok: Set<string>) => (v.every((x) => ok.has(x)) ? v : v.filter((x) => ok.has(x)));
  let touched = false;
  const lessons = p.lessons.map((l) => { const n = { ...l, subject: s.has(l.subject) ? l.subject : '', teachers: keep(l.teachers, t), classes: keep(l.classes, k), rooms: keep(l.rooms, r), groups: keep(l.groups, g), duration: Math.max(1, Math.min(p.periods.length, l.duration)) };
    if (n.subject === l.subject && n.teachers === l.teachers && n.classes === l.classes && n.rooms === l.rooms && n.groups === l.groups && n.duration === l.duration) return l; touched = true; return n; });
  return syncCards(touched ? { ...p, lessons } : p);
}

export const useStore = create<Store>((set, get) => {
  const persist = () => { if (get().readonly) return; if (saveTimer) clearTimeout(saveTimer); saveTimer = setTimeout(() => { const p = get().project; if (!p) return; dbPut(p).then(() => set((s) => ({ list: [p, ...s.list.filter((x) => x.id !== p.id)] }))).catch(() => get().say('No se pudo guardar en este navegador.')); }, 500); };
  const flush = () => { applyTimer = null; const sol = pending, p = get().project; pending = null; if (!sol || !p) return; set({ project: applySolution(p, genCards, sol) }); persist(); };
  const portfolio = new Portfolio((prog, sol) => { set({ gen: prog }); if (sol) { pending = sol; if (!applyTimer) applyTimer = setTimeout(flush, 200); } }, (m) => { get().stop(); get().say('El motor falló: ' + m); });
  return {
    project: null, past: [], future: [], list: [], gen: null, notice: '', readonly: false,
    async load() { try { const all = await dbAll(); set({ list: all.sort((a, b) => (a.updated < b.updated ? 1 : -1)) }); } catch { /* sin almacenamiento local: se trabaja en memoria */ } },
    open(p) { get().stop(); set({ project: clean(validateProject(p)), past: [], future: [], gen: null }); persist(); },
    close() { get().stop(); const p = get().project; if (p) dbPut(p).catch(() => {}); set({ project: null, past: [], future: [], gen: null }); get().load(); },
    remove(id) { dbDel(id).catch(() => {}); set((s) => ({ list: s.list.filter((x) => x.id !== id) })); },
    say(m) { set({ notice: m }); if (m) setTimeout(() => { if (get().notice === m) set({ notice: '' }); }, 6000); },
    change(fn, tag) {
      const p = get().project; if (!p || get().readonly) return; if (get().gen) get().stop();
      const next = clean({ ...fn(p), updated: new Date().toISOString() }), now = Date.now(), merge = Boolean(tag) && tag === lastTag && now - lastAt < 1500;
      lastTag = tag || ''; lastAt = now;
      set((s) => ({ project: next, past: merge ? s.past : [...s.past.slice(-80), p], future: [], gen: null })); persist();
    },
    quiet(fn) { const p = get().project; if (!p) return; set({ project: fn(p) }); persist(); },
    undo() { get().stop(); const { past, project, future } = get(); if (!project || !past.length) return; lastTag = ''; set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future] }); persist(); },
    redo() { get().stop(); const { past, project, future } = get(); if (!project || !future.length) return; lastTag = ''; set({ project: future[0], past: [...past, project], future: future.slice(1) }); persist(); },
    generate(fromCurrent) {
      const p = get().project; if (!p) return; get().stop();
      const c = compile(p); if (!c.problem.activities.length) { get().say('Todavía no hay lecciones para ubicar. Cargalas en Datos → Lecciones.'); return; }
      lastTag = ''; set((s) => ({ past: [...s.past.slice(-80), p], future: [], gen: { cost: Infinity, unplaced: 0, iterations: 0, seconds: 0, workers: 0, running: true } }));
      genCards = c.cards;
      try { portfolio.start(c.problem, fromCurrent ? c.solution : null); } catch (e) { set({ gen: null }); get().say('No se pudo iniciar el motor: ' + String(e)); }
    },
    pause() { portfolio.pause(); }, resume() { portfolio.resume(); },
    stop() { if (!get().gen) return; portfolio.stop(); if (applyTimer) { clearTimeout(applyTimer); flush(); } set((s) => ({ gen: s.gen ? { ...s.gen, running: false, workers: 0 } : null })); },
    async move(card, slot) {
      const p = get().project; if (!p) return; const c = compile(p), i = c.cards.indexOf(card); if (i < 0) return;
      const sol = { start: c.solution.start.slice(), room: c.solution.room.slice() }; sol.start[i] = slot; sol.room[i] = -1;
      const r = await evaluate(c.problem, sol);
      if (r.solution.start[i] !== slot) { get().say('Ahí no entra: choca con otra clase o con una restricción.'); return; }
      get().change((q) => applySolution(q, c.cards, r.solution));
    },
  };
});
/** Trabajadores detenidos: el resumen de la última generación queda a la vista. */
export const isRunning = (g: Progress | null) => Boolean(g && g.running);
