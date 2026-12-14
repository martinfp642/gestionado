import { useRef, useState, type ReactNode } from 'react';
import { Asistente } from './Asistente';
import { importCsv } from './formatos';
import { useStore } from './store';
import { Aspiracion } from './Nube';
import { PALETTE, uid, type Klass, type Lesson, type Project } from './modelo';

type Lists = 'subjects' | 'teachers' | 'classes' | 'rooms' | 'lessons';
const st = () => useStore.getState();
function upd<K extends Lists>(k: K, id: string, patch: Partial<Project[K][number]>) { st().change((p) => ({ ...p, [k]: (p[k] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }) as Project, k + id + Object.keys(patch).join()); }
function del(k: Lists, id: string) { st().change((p) => ({ ...p, [k]: (p[k] as { id: string }[]).filter((x) => x.id !== id) }) as Project); }
function add<K extends Lists>(k: K, item: Project[K][number]) { st().change((p) => ({ ...p, [k]: [...p[k], item] }) as Project); }

const Txt = ({ v, on, w, ph, label }: { v: string; on: (v: string) => void; w?: string; ph?: string; label?: string }) => <input className="in" aria-label={label} value={v} placeholder={ph} style={{ width: w }} onChange={(e) => on(e.target.value)} />;
const Num = ({ v, on, min = 0, max = 99, label }: { v: number; on: (v: number) => void; min?: number; max?: number; label?: string }) => <input className="in num" aria-label={label} type="number" min={min} max={max} value={v} onChange={(e) => on(Math.max(min, Math.min(max, Math.round(Number(e.target.value) || 0))))} />;
export function Multi({ options, value, on, empty }: { options: { id: string; label: string }[]; value: string[]; on: (v: string[]) => void; empty: string }) {
  const names = options.filter((o) => value.includes(o.id)).map((o) => o.label);
  return <details className="multi"><summary className={names.length ? '' : 'vacio'}>{names.join(', ') || empty}</summary>
    <div className="pop">{options.length ? options.map((o) => <label key={o.id}><input type="checkbox" checked={value.includes(o.id)} onChange={(e) => on(e.target.checked ? [...value, o.id] : value.filter((x) => x !== o.id))} /> {o.label}</label>) : <em>No hay opciones cargadas.</em>}</div></details>;
}
/** Grilla de la semana: cada clic cambia entre libre, «mejor no» y no disponible. */
function Disponibilidad({ p, off, avoid, on }: { p: Project; off: number[]; avoid?: number[]; on: (off: number[], avoid: number[]) => void }) {
  const n = p.periods.length, o = new Set(off), a = new Set(avoid || []);
  const click = (s: number) => { if (o.has(s)) o.delete(s); else if (avoid && !a.has(s)) a.add(s); else { a.delete(s); o.add(s); } on([...o], [...a]); };
  const day = (d: number) => { const all = p.periods.every((_, i) => o.has(d * n + i)); p.periods.forEach((_, i) => { a.delete(d * n + i); if (all) o.delete(d * n + i); else o.add(d * n + i); }); on([...o], [...a]); };
  return <div className="dispo"><table><thead><tr><th />{p.periods.map((x, i) => <th key={i} title={`${x.start} - ${x.end}`}>{x.name}</th>)}</tr></thead>
    <tbody>{p.days.map((d, di) => <tr key={di}><th><button className="enlace" onClick={() => day(di)} title="Marcar o liberar todo el día">{d.name}</button></th>
      {p.periods.map((_, i) => { const s = di * n + i, c = o.has(s) ? 'no' : a.has(s) ? 'evitar' : 'si'; return <td key={i}><button className={'celda ' + c} onClick={() => click(s)} aria-label={`${d.name} módulo ${i + 1}: ${c === 'no' ? 'no disponible' : c === 'evitar' ? 'mejor no' : 'disponible'}`}>{c === 'no' ? '✕' : c === 'evitar' ? '~' : ''}</button></td>; })}</tr>)}</tbody></table>
    <p className="ayuda"><span className="celda si" /> disponible {avoid && <><span className="celda evitar">~</span> mejor no </>}<span className="celda no">✕</span> no disponible</p></div>;
}
function Tabla({ head, children, onAdd, addLabel }: { head: string[]; children: ReactNode; onAdd: () => void; addLabel: string }) {
  return <><div className="tabla"><table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}<th /></tr></thead><tbody>{children}</tbody></table></div><button className="btn" onClick={onAdd}>＋ {addLabel}</button></>;
}
const Borrar = ({ on }: { on: () => void }) => <button className="btn chico peligro" title="Borrar" onClick={on}>✕</button>;
const hoursOf = (p: Project, f: (l: Lesson) => boolean) => p.lessons.filter(f).reduce((a, l) => a + l.count * l.duration, 0);

/** Cambia la cantidad de días o módulos y reubica las marcas que dependen de la grilla. */
function resize(p: Project, days: number, periods: number): Project {
  const n = p.periods.length, map = (s: number) => { const d = Math.floor(s / n), i = s % n; return d < days && i < periods ? d * periods + i : -1; }, all = (v: number[]) => v.map(map).filter((x) => x >= 0);
  const names = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  return { ...p, days: Array.from({ length: days }, (_, i) => p.days[i] || { name: names[i], short: names[i].slice(0, 2) }), periods: Array.from({ length: periods }, (_, i) => p.periods[i] || { name: String(i + 1), start: '', end: '' }), noSpan: p.noSpan.filter((x) => x < periods - 1),
    teachers: p.teachers.map((t) => ({ ...t, off: all(t.off), avoid: all(t.avoid) })), classes: p.classes.map((k) => ({ ...k, off: all(k.off) })),
    cards: p.cards.map((c) => { const s = c.slot == null ? -1 : map(c.slot); return { ...c, slot: s < 0 ? null : s, fixed: s < 0 ? false : c.fixed }; }) };
}

function Estructura({ p }: { p: Project }) {
  const { change } = useStore(), set = (i: number, patch: Partial<Project['periods'][number]>) => change((q) => ({ ...q, periods: q.periods.map((x, k) => (k === i ? { ...x, ...patch } : x)) }), 'per' + i);
  return <div className="cols">
    <section><h3>Centro</h3><label className="campo">Nombre que sale en los impresos<Txt v={p.school} on={(v) => change((q) => ({ ...q, school: v }), 'school')} w="100%" ph="Colegio y Liceo…" /></label>
      <h3>Días</h3><p className="linea">{p.days.map((d, i) => <Txt key={i} v={d.name} w="7.5rem" label={'Día ' + (i + 1)} on={(v) => change((q) => ({ ...q, days: q.days.map((x, k) => (k === i ? { name: v, short: v.slice(0, 2) } : x)) }), 'dia' + i)} />)}</p>
      <p className="linea"><button className="btn chico" disabled={p.days.length >= 7} onClick={() => change((q) => resize(q, q.days.length + 1, q.periods.length))}>＋ Día</button><button className="btn chico" disabled={p.days.length <= 1} onClick={() => change((q) => resize(q, q.days.length - 1, q.periods.length))}>− Quitar el último</button></p></section>
    <section><h3>Módulos del día</h3>
      <div className="tabla"><table><thead><tr><th>Nombre</th><th>Empieza</th><th>Termina</th><th title="Un bloque de dos módulos no puede quedar partido por este recreo">Recreo después</th></tr></thead>
        <tbody>{p.periods.map((x, i) => <tr key={i}><td><Txt v={x.name} w="4rem" on={(v) => set(i, { name: v })} /></td><td><Txt v={x.start} w="5rem" ph="7:45" on={(v) => set(i, { start: v })} /></td><td><Txt v={x.end} w="5rem" ph="8:25" on={(v) => set(i, { end: v })} /></td>
          <td>{i < p.periods.length - 1 && <input type="checkbox" checked={p.noSpan.includes(i)} aria-label={'Recreo después del módulo ' + x.name} onChange={(e) => change((q) => ({ ...q, noSpan: e.target.checked ? [...q.noSpan, i] : q.noSpan.filter((k) => k !== i) }))} />}</td></tr>)}</tbody></table></div>
      <p className="linea"><button className="btn chico" disabled={p.periods.length >= 20} onClick={() => change((q) => resize(q, q.days.length, q.periods.length + 1))}>＋ Módulo</button><button className="btn chico" disabled={p.periods.length <= 1} onClick={() => change((q) => resize(q, q.days.length, q.periods.length - 1))}>− Quitar el último</button></p>
      <p className="ayuda">Marcá «Recreo después» donde un bloque de varios módulos no deba cortarse.</p></section>
  </div>;
}
function Materias({ p }: { p: Project }) {
  return <Tabla head={['Color', 'Materia', 'Sigla', 'Exigencia', 'Horas']} addLabel="Materia" onAdd={() => add('subjects', { id: uid('s'), name: '', short: '', color: PALETTE[p.subjects.length % PALETTE.length], difficulty: 0 })}>
    {p.subjects.map((s) => <tr key={s.id}><td><input type="color" aria-label="Color" value={s.color} onChange={(e) => upd('subjects', s.id, { color: e.target.value })} /></td><td><Txt v={s.name} w="16rem" ph="Matemática" on={(v) => upd('subjects', s.id, { name: v })} /></td><td><Txt v={s.short} w="5rem" ph="M" on={(v) => upd('subjects', s.id, { short: v })} /></td>
      <td><select className="in" value={s.difficulty} title="Las materias exigentes se prefieren temprano" onChange={(e) => upd('subjects', s.id, { difficulty: Number(e.target.value) })}><option value={0}>Normal</option><option value={1}>Algo exigente</option><option value={2}>Exigente</option><option value={3}>Muy exigente</option></select></td>
      <td className="n">{hoursOf(p, (l) => l.subject === s.id)}</td><td><Borrar on={() => del('subjects', s.id)} /></td></tr>)}
  </Tabla>;
}
function Docentes({ p }: { p: Project }) {
  const [open, setOpen] = useState('');
  return <><Aspiracion p={p} /><Tabla head={['Docente', 'Sigla', 'Máx. seguidos', 'Horas', 'Disponibilidad']} addLabel="Docente" onAdd={() => add('teachers', { id: uid('t'), name: '', short: '', off: [], avoid: [], maxConsec: 0 })}>
    {p.teachers.map((t) => <tr key={t.id}><td><Txt v={t.name} w="15rem" ph="Apellido, Nombre" on={(v) => upd('teachers', t.id, { name: v })} /></td><td><Txt v={t.short} w="6rem" on={(v) => upd('teachers', t.id, { short: v })} /></td>
      <td><Num v={t.maxConsec} max={20} label="Máximo de módulos seguidos (0 = sin límite)" on={(v) => upd('teachers', t.id, { maxConsec: v })} /></td><td className="n">{hoursOf(p, (l) => l.teachers.includes(t.id))}</td>
      <td><button className="btn chico" onClick={() => setOpen(open === t.id ? '' : t.id)}>{t.off.length || t.avoid.length ? `${t.off.length} no · ${t.avoid.length} mejor no` : 'Siempre'} {open === t.id ? '▴' : '▾'}</button>
        {open === t.id && <Disponibilidad p={p} off={t.off} avoid={t.avoid} on={(off, avoid) => upd('teachers', t.id, { off, avoid })} />}</td>
      <td><Borrar on={() => del('teachers', t.id)} /></td></tr>)}
  </Tabla></>;
}
function Divisiones({ k }: { k: Klass }) {
  // cada división parte al grupo en subgrupos que tienen clase al mismo tiempo (por ejemplo, dos niveles de Inglés)
  const save = (i: number, text: string) => { const names = text.split(',').map((x) => x.trim()).filter(Boolean), old = k.divisions[i];
    const divisions = names.length < 2 ? k.divisions.filter((_, j) => j !== i) : k.divisions.map((d, j) => (j === i ? { ...d, groups: names.map((name, g) => ({ id: old.groups[g]?.id || uid('g'), name })) } : d));
    upd('classes', k.id, { divisions }); };
  return <div className="divs">{k.divisions.map((d, i) => <input key={d.id + d.groups.length} className="in" style={{ width: '13rem' }} defaultValue={d.groups.map((g) => g.name).join(', ')} aria-label="Subgrupos separados por coma" onBlur={(e) => save(i, e.target.value)} />)}
    <button className="btn chico" title="Partir el grupo en subgrupos" onClick={() => upd('classes', k.id, { divisions: [...k.divisions, { id: uid('d'), groups: [{ id: uid('g'), name: 'Grupo 1' }, { id: uid('g'), name: 'Grupo 2' }] }] })}>＋</button></div>;
}
function Grupos({ p }: { p: Project }) {
  const [open, setOpen] = useState('');
  return <><Tabla head={['Grupo', 'Sigla', 'Horas', 'Subgrupos (separados por coma)', 'Disponibilidad']} addLabel="Grupo" onAdd={() => add('classes', { id: uid('k'), name: '', short: '', off: [], divisions: [] })}>
    {p.classes.map((k) => <tr key={k.id}><td><Txt v={k.name} w="9rem" ph="7°1" on={(v) => upd('classes', k.id, { name: v, short: k.short === k.name ? v : k.short })} /></td><td><Txt v={k.short} w="5rem" on={(v) => upd('classes', k.id, { short: v })} /></td>
      <td className="n">{hoursOf(p, (l) => l.classes.includes(k.id) && !l.groups.length)}</td><td><Divisiones k={k} /></td>
      <td><button className="btn chico" onClick={() => setOpen(open === k.id ? '' : k.id)}>{k.off.length ? `${k.off.length} bloqueados` : 'Siempre'} {open === k.id ? '▴' : '▾'}</button>{open === k.id && <Disponibilidad p={p} off={k.off} on={(off) => upd('classes', k.id, { off })} />}</td>
      <td><Borrar on={() => del('classes', k.id)} /></td></tr>)}
  </Tabla><p className="ayuda">Un grupo se parte en subgrupos cuando una materia se da en paralelo (por ejemplo «Inglés A, Inglés B»). En «Horas» se cuentan solo las del grupo entero.</p></>;
}
function Salones({ p }: { p: Project }) {
  return <Tabla head={['Salón', 'Sigla']} addLabel="Salón" onAdd={() => add('rooms', { id: uid('r'), name: '', short: '' })}>
    {p.rooms.map((r) => <tr key={r.id}><td><Txt v={r.name} w="16rem" ph="Laboratorio" on={(v) => upd('rooms', r.id, { name: v })} /></td><td><Txt v={r.short} w="6rem" on={(v) => upd('rooms', r.id, { short: v })} /></td><td><Borrar on={() => del('rooms', r.id)} /></td></tr>)}
  </Tabla>;
}
function Lecciones({ p }: { p: Project }) {
  const [f, setF] = useState(p.classes[0] ? 'k:' + p.classes[0].id : ''), id = f.slice(2), file = useRef<HTMLInputElement>(null);
  const csv = async (x: File) => { try { const r = importCsv(new TextDecoder().decode(await x.arrayBuffer()), p); st().change(() => r.project); st().say(r.notes.join(' ') || 'Planilla importada.'); setF(''); } catch (e) { st().say(e instanceof Error ? e.message : String(e)); } };
  const rows = p.lessons.filter((l) => !f || (f[0] === 'k' ? l.classes.includes(id) : l.teachers.includes(id))), shown = rows.slice(0, 300);
  const T = p.teachers.map((t) => ({ id: t.id, label: t.name || t.short })), K = p.classes.map((k) => ({ id: k.id, label: k.name })), R = p.rooms.map((r) => ({ id: r.id, label: r.name || r.short }));
  const groups = (l: Lesson) => p.classes.filter((k) => l.classes.includes(k.id)).flatMap((k) => k.divisions.flatMap((d) => d.groups.map((g) => ({ id: g.id, label: (l.classes.length > 1 ? k.name + ' · ' : '') + g.name }))));
  return <><p className="linea"><label>Ver las lecciones de <select className="in" value={f} onChange={(e) => setF(e.target.value)}><option value="">todos</option><optgroup label="Grupos">{p.classes.map((k) => <option key={k.id} value={'k:' + k.id}>{k.name}</option>)}</optgroup><optgroup label="Docentes">{p.teachers.map((t) => <option key={t.id} value={'t:' + t.id}>{t.name}</option>)}</optgroup></select></label>
    <span className="ayuda">{rows.length} lecciones · {rows.reduce((a, l) => a + l.count * l.duration, 0)} módulos por semana</span></p>
    <Tabla head={['Materia', 'Docentes', 'Grupos', 'Subgrupos', 'Veces por semana', 'Módulos seguidos', 'Salones posibles']} addLabel="Lección"
      onAdd={() => add('lessons', { id: uid('l'), subject: p.subjects[0]?.id || '', teachers: f[0] === 't' ? [id] : [], classes: f[0] === 'k' ? [id] : [], groups: [], count: 1, duration: 1, rooms: [] })}>
      {shown.map((l) => { const g = groups(l); return <tr key={l.id}>
        <td><select className="in" value={l.subject} aria-label="Materia" onChange={(e) => upd('lessons', l.id, { subject: e.target.value })}><option value="">—</option>{p.subjects.map((s) => <option key={s.id} value={s.id}>{s.name || s.short}</option>)}</select></td>
        <td><Multi options={T} value={l.teachers} empty="Sin docente" on={(v) => upd('lessons', l.id, { teachers: v })} /></td>
        <td><Multi options={K} value={l.classes} empty="Sin grupo" on={(v) => upd('lessons', l.id, { classes: v })} /></td>
        <td>{g.length ? <Multi options={g} value={l.groups} empty="Grupo entero" on={(v) => upd('lessons', l.id, { groups: v })} /> : <span className="ayuda">—</span>}</td>
        <td><Num v={l.count} max={40} label="Veces por semana" on={(v) => upd('lessons', l.id, { count: v })} /></td><td><Num v={l.duration} min={1} max={p.periods.length} label="Módulos seguidos" on={(v) => upd('lessons', l.id, { duration: v })} /></td>
        <td><Multi options={R} value={l.rooms} empty="Cualquiera" on={(v) => upd('lessons', l.id, { rooms: v })} /></td><td><Borrar on={() => del('lessons', l.id)} /></td></tr>; })}
    </Tabla>
    <p className="linea"><button className="btn chico" onClick={() => file.current?.click()}>Importar planilla (.csv)</button><span className="ayuda">Columnas: Materia; Docente; Grupo; Veces; Módulos; Salón. Lo que no exista se crea.</span>
      <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) csv(x); }} /></p>
    {rows.length > shown.length && <p className="ayuda">Se muestran las primeras {shown.length}. Elegí un grupo o un docente para ver el resto.</p>}
    <p className="ayuda">Una lección de 5 horas con un bloque doble se carga en dos renglones: uno de 1 vez × 2 módulos y otro de 3 veces × 1 módulo.</p></>;
}

const SECTIONS = [['estructura', 'Días y módulos'], ['materias', 'Materias'], ['docentes', 'Docentes'], ['grupos', 'Grupos'], ['salones', 'Salones'], ['lecciones', 'Lecciones'], ['asistente', 'Asistente']] as const;
export function Datos() {
  const p = useStore((s) => s.project)!, [sec, setSec] = useState<(typeof SECTIONS)[number][0]>('lecciones');
  const count: Record<string, number> = { materias: p.subjects.length, docentes: p.teachers.length, grupos: p.classes.length, salones: p.rooms.length, lecciones: p.lessons.length };
  return <main className="datos">
    <nav className="sub">{SECTIONS.map(([k, t]) => <button key={k} className={sec === k ? 'activa' : ''} onClick={() => setSec(k)}>{t}{count[k] != null && <small>{count[k]}</small>}</button>)}</nav>
    {sec === 'estructura' ? <Estructura p={p} /> : sec === 'materias' ? <Materias p={p} /> : sec === 'docentes' ? <Docentes p={p} /> : sec === 'grupos' ? <Grupos p={p} /> : sec === 'salones' ? <Salones p={p} /> : sec === 'asistente' ? <div className="asistente-caja"><Asistente /></div> : <Lecciones p={p} />}
  </main>;
}
