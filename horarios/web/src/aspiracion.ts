// Convierte las respuestas del cuestionario de aspiración horaria en disponibilidad de docentes.
import type { Project } from './modelo';
import type { SurveyField } from './google';

export interface Answer { teacher: string | null; name: string; when: string; off: number[]; avoid: number[]; maxConsec: number | null; note: string; email: string }
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
/** La grilla viaja como una letra por módulo y día: s puedo, p prefiero que no, n no puedo; los días se separan con «|». */
export function parseGrid(code: string, p: Project): { off: number[]; avoid: number[] } | null {
  if (!/^[spn|]+$/.test(code || '')) return null;
  const n = p.periods.length, off: number[] = [], avoid: number[] = [];
  code.split('|').slice(0, p.days.length).forEach((day, d) => [...day].slice(0, n).forEach((c, i) => { if (c === 'n') off.push(d * n + i); else if (c === 'p') avoid.push(d * n + i); }));
  return { off, avoid };
}
/** Una respuesta por docente: si alguien respondió varias veces, vale la última. */
export function readAnswers(p: Project, fields: SurveyField[], rows: string[][]): { answers: Answer[]; unknown: string[]; missing: string[] } {
  const col = (type: string) => { const i = fields.findIndex((f) => f.type === type); return i < 0 ? -1 : i + 1; };
  const cName = col('select') > 0 ? col('select') : col('text'), cGrid = col('horario'), cMax = col('number'), cNote = col('textarea'), cMail = col('email');
  if (cName < 0 || cGrid < 0) throw new Error('El cuestionario no tiene el nombre del docente o la grilla de disponibilidad.');
  const byName = new Map(p.teachers.map((t) => [norm(t.name), t.id] as const)), last = new Map<string, Answer>(), unknown: string[] = [];
  for (const r of rows) {
    const name = String(r[cName] || '').trim(), grid = parseGrid(String(r[cGrid] || ''), p); if (!name || !grid) continue;
    const teacher = byName.get(norm(name)) || null, max = cMax > 0 ? Number(String(r[cMax] || '').replace(',', '.')) : NaN;
    if (!teacher) { if (!unknown.includes(name)) unknown.push(name); continue; }
    last.set(teacher, { teacher, name, when: String(r[0] || ''), ...grid, maxConsec: Number.isFinite(max) && max >= 1 && max <= 20 ? Math.round(max) : null, note: cNote > 0 ? String(r[cNote] || '').slice(0, 500) : '', email: cMail > 0 ? String(r[cMail] || '') : '' });
  }
  return { answers: [...last.values()], unknown, missing: p.teachers.filter((t) => t.name.trim() && !last.has(t.id)).map((t) => t.name) };
}
/** Aplica las respuestas elegidas. Reemplaza la disponibilidad de esos docentes; el resto no se toca. */
export function applyAnswers(p: Project, answers: Answer[]): Project {
  const by = new Map(answers.map((a) => [a.teacher, a] as const));
  return { ...p, teachers: p.teachers.map((t) => { const a = by.get(t.id); return a ? { ...t, off: a.off, avoid: a.avoid, maxConsec: a.maxConsec ?? t.maxConsec } : t; }) };
}
