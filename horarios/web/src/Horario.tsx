import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { isRunning, useStore } from './store';
import { applySolution, compile, index, ink, WEIGHT_LABELS, type Index, type Placed, type Project, type Teacher, type Weights } from './modelo';
import { exportIcal } from './formatos';
import { download } from './util';
import { blockers, evaluate, probe, type Blockers, type Probe, type Report } from './motor';

export type Kind = 'clase' | 'docente' | 'salon' | 'mural';
const KINDS: [Kind, string][] = [['clase', 'Por grupo'], ['docente', 'Por docente'], ['salon', 'Por salón'], ['mural', 'Mural por día']];
const corto = (t: Teacher) => t.short || t.name.split(',')[0];
const fmt = (n: number) => (Number.isFinite(n) ? Math.round(n).toLocaleString('es-UY') : '—');

/** Reparte las tarjetas de cada cosa (grupo, docente o salón) por día. */
function bucket(p: Project, ix: Index, kind: Kind): Map<string, Placed[][]> {
  const out = new Map<string, Placed[][]>(), put = (id: string, it: Placed) => { let d = out.get(id); if (!d) { d = p.days.map(() => []); out.set(id, d); } d[it.day]?.push(it); };
  for (const it of ix.all) { if (it.day < 0) continue;
    if (kind === 'docente') it.lesson.teachers.forEach((t) => put(t, it)); else if (kind === 'salon') { if (it.card.room) put(it.card.room, it); } else it.lesson.classes.forEach((k) => put(k, it)); }
  return out;
}
interface Ctx { p: Project; ix: Index; kind: Kind; sel: string | null; probes: Map<number, Probe> | null; onCard?: (id: string) => void; onSlot?: (slot: number) => void }

function Tarjeta({ g, it, style }: { g: Ctx; it: Placed; style: CSSProperties }) {
  const color = it.subject?.color || '#d8d8d8', room = it.card.room ? g.ix.rooms.get(it.card.room)?.short || '' : '', teachers = it.teachers.map(corto).join(' / '), classes = it.classes.map((k) => k.short || k.name).join(' ');
  const sub = it.groups.join(' / '), lines = g.kind === 'docente' ? [classes + (sub ? ' · ' + sub : ''), room] : g.kind === 'salon' ? [classes, teachers] : g.kind === 'mural' ? [teachers] : [teachers, [room, sub].filter(Boolean).join(' · ')];
  const title = `${it.subject?.name || 'Sin materia'} · ${it.teachers.map((t) => t.name).join(', ') || 'sin docente'} · ${classes}${sub ? ' (' + sub + ')' : ''}${room ? ' · ' + room : ''}${it.card.fixed ? ' · fijada' : ''}`;
  return <button className={'tarjeta' + (g.sel === it.card.id ? ' sel' : '') + (it.card.fixed ? ' fija' : '')} style={{ ...style, background: color, color: ink(color) }} title={title} draggable={Boolean(g.onCard)}
    onDragStart={(e) => { e.dataTransfer.setData('text/plain', it.card.id); e.dataTransfer.effectAllowed = 'move'; if (g.sel !== it.card.id) g.onCard?.(it.card.id); }} onClick={(e) => { e.stopPropagation(); g.onCard?.(it.card.id); }}>
    <b>{it.subject?.short || it.subject?.name || '?'}</b>{lines.filter(Boolean).map((l, i) => <span key={i}>{l}</span>)}{it.card.fixed && <i aria-hidden="true">📌</i>}</button>;
}
/** Un día de un grupo, docente o salón. Las clases simultáneas (subgrupos) van en carriles. */
function Tira({ g, items, day, mark }: { g: Ctx; items: Placed[]; day: number; mark: boolean }) {
  const n = g.p.periods.length, its = items.slice().sort((a, b) => a.period - b.period), ends: number[] = [], lane = new Map<string, number>();
  for (const it of its) { let l = ends.findIndex((e) => e <= it.period); if (l < 0) { l = ends.length; ends.push(0); } ends[l] = it.period + it.duration; lane.set(it.card.id, l); }
  const alone = (it: Placed) => !its.some((o) => o !== it && o.period < it.period + it.duration && it.period < o.period + o.duration);
  return <div className="tira" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.max(1, ends.length)}, minmax(0, 1fr))` }}>
    {g.p.periods.map((_, i) => <div key={i} className={'hueco-celda' + (g.p.noSpan.includes(i) ? ' recreo' : '')} style={{ gridColumn: i + 1, gridRow: '1 / -1' }} />)}
    {its.map((it) => <Tarjeta key={it.card.id} g={g} it={it} style={{ gridColumn: `${it.period + 1} / span ${it.duration}`, gridRow: alone(it) ? '1 / -1' : lane.get(it.card.id)! + 1 }} />)}
    {mark && g.probes && g.p.periods.map((_, i) => { const pr = g.probes!.get(day * n + i); if (!pr || !pr.ok) return null;
      return <button key={'m' + i} className={'lugar ' + (pr.delta < 0 ? 'mejor' : pr.delta > 0 ? 'peor' : 'igual')} style={{ gridColumn: i + 1, gridRow: '1 / -1' }} title={pr.delta < 0 ? `Mejora el horario (${fmt(pr.delta)})` : pr.delta > 0 ? `Empeora el horario (+${fmt(pr.delta)})` : 'Queda igual'}
        onClick={(e) => { e.stopPropagation(); g.onSlot?.(pr.slot); }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); g.onSlot?.(pr.slot); }}>{pr.delta < 0 ? '▲' : pr.delta > 0 ? '▽' : '＋'}</button>; })}
  </div>;
}
const Cabecera = ({ p, times }: { p: Project; times: boolean }) => <div className="tira cab" style={{ gridTemplateColumns: `repeat(${p.periods.length}, minmax(0, 1fr))` }}>{p.periods.map((x, i) => <div key={i}><b>{x.name}</b>{times && <small>{x.start} - {x.end}</small>}</div>)}</div>;
function Semana({ g, days }: { g: Ctx; days: Placed[][] | undefined }) {
  return <div className="semana"><div className="fila"><div className="rot" /><Cabecera p={g.p} times /></div>
    {g.p.days.map((d, i) => <div className="fila" key={i}><div className="rot">{d.name}</div><Tira g={g} items={days?.[i] || []} day={i} mark /></div>)}</div>;
}
function Mural({ g, by, days, only }: { g: Ctx; by: Map<string, Placed[][]>; days: number[]; only: Set<string> | null }) {
  return <div className="mural" style={{ gridTemplateColumns: `4.2rem repeat(${days.length}, minmax(${days.length > 1 ? 30 : 20}rem, 1fr))` }}>
    <div className="rot" />{days.map((d) => <div key={d} className="dia-cab"><strong>{g.p.days[d].name}</strong><Cabecera p={g.p} times={days.length === 1} /></div>)}
    {g.p.classes.map((k) => [<div className="rot" key={k.id}>{k.short || k.name}</div>, ...days.map((d) => <Tira key={k.id + d} g={g} items={by.get(k.id)?.[d] || []} day={d} mark={!only || only.has(k.id)} />)])}
  </div>;
}

/** Evalúa el horario cada vez que cambia y lo corrige si quedaron choques (por ejemplo, al cambiar los datos). */
function useReport(p: Project, running: boolean) {
  const [report, setReport] = useState<Report | null>(null);
  useEffect(() => {
    let live = true; const t = setTimeout(() => { const c = compile(p); evaluate(c.problem, c.solution).then((r) => { if (!live) return; setReport(r.report);
      if (running) return; const lost = r.solution.start.filter((s, i) => s !== c.solution.start[i]).length, rooms = r.solution.room.some((s, i) => s !== c.solution.room[i]);
      if (lost || rooms) { useStore.getState().quiet((q) => applySolution(q, c.cards, r.solution)); if (lost) useStore.getState().say(`${lost} ${lost === 1 ? 'clase se quitó' : 'clases se quitaron'} de la grilla porque chocaban con otras o con una restricción.`); }
    }).catch((e) => { if (live) { setReport(null); useStore.getState().say(String(e)); } }); }, running ? 400 : 120);
    return () => { live = false; clearTimeout(t); };
  }, [p, running]);
  return report;
}

function Generacion({ report }: { report: Report | null }) {
  const { gen, generate, pause, resume, stop, project } = useStore(), run = isRunning(gen), placed = project!.cards.some((c) => c.slot != null);
  return <div className="gen">
    {!gen || gen.workers === 0 ? <>
      <button className="btn primario" onClick={() => generate(false)}>▶ Generar horario</button>
      {placed && <button className="btn" onClick={() => generate(true)} title="Sigue buscando a partir de lo que está en la grilla">Mejorar el actual</button>}
    </> : <>
      {run ? <button className="btn" onClick={pause}>⏸ Pausar</button> : <button className="btn primario" onClick={resume}>▶ Seguir</button>}
      <button className="btn" onClick={stop}>■ Detener</button>
      <span className="pulso" aria-hidden="true" data-on={run} />
    </>}
    <span className="dato"><small>Sin ubicar</small><b className={report && report.unplaced.length ? 'mal' : 'bien'}>{report ? report.unplaced.length : '—'}</b></span>
    <span className="dato"><small>Costo</small><b>{report ? fmt(report.cost - report.parts.unplaced) : '—'}</b></span>
    {gen && <><span className="dato"><small>Tiempo</small><b>{gen.seconds.toFixed(0)} s</b></span><span className="dato"><small>Pruebas</small><b>{gen.iterations > 1e6 ? (gen.iterations / 1e6).toFixed(1) + ' M' : fmt(gen.iterations)}</b></span>
      {gen.workers > 0 && <span className="dato"><small>Motores</small><b>{gen.workers}</b></span>}</>}
  </div>;
}

function Calidad({ p, report }: { p: Project; report: Report }) {
  const { change } = useStore(), keys = Object.keys(WEIGHT_LABELS) as Exclude<keyof Weights, 'unplaced'>[];
  const worst = p.teachers.map((t, i) => ({ t, gaps: report.teacher_gaps[i] || 0, days: report.teacher_days[i] || 0 })).filter((x) => x.gaps > 0).sort((a, b) => b.gaps - a.gaps).slice(0, 8);
  const classes = p.classes.map((k, i) => ({ k, gaps: report.class_gaps[i] || 0 })).filter((x) => x.gaps > 0);
  return <section className="panel"><h3>Calidad</h3>
    <table className="pesos"><thead><tr><th>Criterio</th><th title="Cuánto importa: más alto, más se evita">Peso</th><th>Costo</th></tr></thead><tbody>{keys.map((k) => <tr key={k}><td title={WEIGHT_LABELS[k][1]}>{WEIGHT_LABELS[k][0]}</td>
      <td><input className="in num" type="number" min={0} max={100000} aria-label={'Peso: ' + WEIGHT_LABELS[k][0]} value={p.weights[k]} onChange={(e) => change((q) => ({ ...q, weights: { ...q.weights, [k]: Math.max(0, Math.min(100000, Math.round(Number(e.target.value) || 0))) } }), 'w' + k)} /></td><td className="n">{fmt(report.parts[k])}</td></tr>)}</tbody></table>
    {classes.length > 0 && <p className="mal-t">Grupos con horas libres: {classes.map((x) => `${x.k.name} (${x.gaps})`).join(', ')}</p>}
    {worst.length > 0 && <><h4>Docentes con más horas puente</h4><ul className="lista">{worst.map((x) => <li key={x.t.id}>{x.t.name} <small>{x.gaps} puente · {x.days} días</small></li>)}</ul></>}
  </section>;
}

function Detalle({ p, ix, it, why }: { p: Project; ix: Index; it: Placed; why: Blockers | null }) {
  const { change, gen } = useStore(), set = (patch: Partial<Placed['card']>) => change((q) => ({ ...q, cards: q.cards.map((c) => (c.id === it.card.id ? { ...c, ...patch } : c)) }));
  const total = p.days.length * p.periods.length;
  return <section className="panel sel-panel"><h3>{it.subject?.name || 'Sin materia'}</h3>
    <p>{it.teachers.map((t) => t.name).join(', ') || 'Sin docente'}<br />{it.classes.map((k) => k.name).join(', ')}{it.groups.length ? ' · ' + it.groups.join(', ') : ''}{it.duration > 1 ? ` · bloque de ${it.duration}` : ''}
      {it.card.slot != null && <><br />{p.days[it.day].name}, módulo {p.periods[it.period].name}{it.card.room ? ' · ' + (ix.rooms.get(it.card.room)?.name || '') : ''}</>}</p>
    {isRunning(gen) ? <p className="ayuda">Detené la generación para mover clases a mano.</p> : <>
      <p className="ayuda">Los lugares marcados son los que no chocan: ▲ mejora, ＋ igual, ▽ empeora. Hacé clic o arrastrá la clase.</p>
      {it.card.slot != null && <p className="linea"><button className="btn chico" onClick={() => set({ fixed: !it.card.fixed })}>{it.card.fixed ? 'Soltar' : '📌 Fijar acá'}</button><button className="btn chico" onClick={() => set({ slot: null, room: null, fixed: false })}>Quitar de la grilla</button></p>}</>}
    {why && it.card.slot == null && <div className="porque"><b>{why.slots ? `Entra en ${why.slots} ${why.slots === 1 ? 'lugar' : 'lugares'} sin mover nada.` : 'No entra en ningún lugar sin mover otras clases.'}</b>
      <ul>{why.teachers.map(([t, n]) => <li key={'t' + t}>{p.teachers[t]?.name}: ocupado o no disponible en {n} de {total} lugares</li>)}{why.classes.map(([k, n]) => <li key={'k' + k}>{p.classes[k]?.name}: ocupado en {n} de {total}</li>)}
        {why.rooms > 0 && <li>Sin salón libre en {why.rooms} lugares</li>}{why.shape > 0 && <li>El bloque no entra (recreo o fin del día) en {why.shape} lugares</li>}</ul></div>}
  </section>;
}

export function Horario() {
  const p = useStore((s) => s.project)!, gen = useStore((s) => s.gen), move = useStore((s) => s.move), run = isRunning(gen);
  const [kind, setKind] = useState<Kind>('clase'), [who, setWho] = useState(''), [day, setDay] = useState(-1), [sel, setSel] = useState<string | null>(null), [probes, setProbes] = useState<Map<number, Probe> | null>(null), [why, setWhy] = useState<Blockers | null>(null);
  const ix = useMemo(() => index(p), [p]), by = useMemo(() => bucket(p, ix, kind), [p, ix, kind]), report = useReport(p, run);
  const list = kind === 'docente' ? p.teachers.map((t) => ({ id: t.id, label: t.name || t.short })) : kind === 'salon' ? p.rooms.map((r) => ({ id: r.id, label: r.name || r.short })) : p.classes.map((k) => ({ id: k.id, label: k.name || k.short }));
  const cur = list.find((x) => x.id === who) || list[0], pos = cur ? list.indexOf(cur) : -1, selected = sel ? ix.all.find((x) => x.card.id === sel) || null : null;
  useEffect(() => { if (sel && !selected) setSel(null); }, [sel, selected]);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setSel(null); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, []);
  useEffect(() => {
    setProbes(null); setWhy(null); if (!sel || run) return; let live = true;
    const c = compile(p), i = c.cards.indexOf(sel); if (i < 0) return;
    probe(c.problem, c.solution, i).then((r) => { if (live) setProbes(new Map(r.filter((x) => x.slot !== c.solution.start[i]).map((x) => [x.slot, x] as const))); }).catch(() => {});
    if (c.solution.start[i] < 0) blockers(c.problem, c.solution, i).then((b) => { if (live) setWhy(b); }).catch(() => {});
    return () => { live = false; };
  }, [sel, p, run]);
  const g: Ctx = { p, ix, kind, sel, probes: run ? null : probes, onCard: (id) => setSel((s) => (s === id ? null : id)), onSlot: (slot) => { if (sel) move(sel, slot); } };
  const unplaced = ix.all.filter((x) => x.card.slot == null), only = selected ? new Set(selected.lesson.classes) : null;
  if (!p.lessons.length) return <main className="vacio-total"><h2>Todavía no hay lecciones</h2><p>Cargá materias, docentes, grupos y lecciones en la pestaña <b>Datos</b>. Después volvé acá para generar el horario.</p></main>;
  return <main className="horario" onClick={() => setSel(null)}>
    <div className="herr no-imprimir" onClick={(e) => e.stopPropagation()}>
      <Generacion report={report} />
      <div className="vistas"><div className="seg">{KINDS.map(([k, t]) => <button key={k} className={kind === k ? 'activa' : ''} onClick={() => setKind(k)}>{t}</button>)}</div>
        {kind === 'mural' ? <select className="in" value={day} aria-label="Día" onChange={(e) => setDay(Number(e.target.value))}><option value={-1}>Toda la semana</option>{p.days.map((d, i) => <option key={i} value={i}>{d.name}</option>)}</select>
          : cur && <span className="quien"><button className="btn chico" aria-label="Anterior" onClick={() => setWho(list[(pos - 1 + list.length) % list.length].id)}>‹</button>
            <select className="in" value={cur.id} aria-label="Ver" onChange={(e) => setWho(e.target.value)}>{list.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
            <button className="btn chico" aria-label="Siguiente" onClick={() => setWho(list[(pos + 1) % list.length].id)}>›</button></span>}</div>
    </div>
    <div className="cuerpo">
      <div className="grilla" data-kind={kind}>{kind === 'mural' ? <Mural g={g} by={by} days={day < 0 ? p.days.map((_, i) => i) : [day]} only={only} /> : cur ? <Semana g={g} days={by.get(cur.id)} /> : <p className="ayuda">No hay nada cargado para mostrar en esta vista.</p>}</div>
      <aside className="lado no-imprimir" onClick={(e) => e.stopPropagation()}>
        {selected && <Detalle p={p} ix={ix} it={selected} why={why} />}
        <section className="panel"><h3>Sin ubicar <small>{unplaced.length}</small></h3>
          {unplaced.length ? <div className="bandeja">{unplaced.slice(0, 120).map((it) => <Tarjeta key={it.card.id} g={{ ...g, kind: 'salon' }} it={it} style={{}} />)}</div> : <p className="ayuda">{p.cards.length ? 'Todas las clases están en la grilla.' : 'No hay clases para ubicar.'}</p>}
          {unplaced.length > 0 && !run && <p className="ayuda">Elegí una para ver dónde entra y por qué no entra.</p>}</section>
        {report && <Calidad p={p} report={report} />}
      </aside>
    </div>
  </main>;
}

/** Hojas para imprimir o guardar como PDF desde el navegador. */
export function Imprimir() {
  const p = useStore((s) => s.project)!, [kind, setKind] = useState<Kind>('clase'), [who, setWho] = useState('');
  const ix = useMemo(() => index(p), [p]), by = useMemo(() => bucket(p, ix, kind), [p, ix, kind]), g: Ctx = { p, ix, kind, sel: null, probes: null };
  const list = kind === 'docente' ? p.teachers.map((t) => ({ id: t.id, label: t.name })) : kind === 'salon' ? p.rooms.map((r) => ({ id: r.id, label: r.name })) : kind === 'clase' ? p.classes.map((k) => ({ id: k.id, label: k.name })) : p.days.map((d, i) => ({ id: String(i), label: d.name }));
  const sheets = list.filter((x) => !who || x.id === who), when = new Date().toLocaleDateString('es-UY');
  const names = new Map(p.subjects.map((s) => [s.short || s.name, s.name] as const));
  const monday = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); }, [from, setFrom] = useState(monday), [until, setUntil] = useState(() => new Date().getFullYear() + '-12-15');
  const ical = () => { if (kind !== 'clase' && kind !== 'docente') return; const d = new Date(from + 'T12:00:00'); if (Number.isNaN(d.getTime()) || d.getDay() !== 1 || !(until > from)) { useStore.getState().say('Elegí un lunes como comienzo y una fecha de fin posterior.'); return; }
    download((list.find((x) => x.id === who)?.label || 'horario').replace(/[^\w° -]/g, '') + '.ics', exportIcal(p, kind, who, from, until), 'text/calendar'); };
  return <main className="imprimir">
    <div className="herr no-imprimir"><div className="vistas"><div className="seg">{KINDS.map(([k, t]) => <button key={k} className={kind === k ? 'activa' : ''} onClick={() => { setKind(k); setWho(''); }}>{t}</button>)}</div>
      <select className="in" value={who} aria-label="Qué imprimir" onChange={(e) => setWho(e.target.value)}><option value="">Todos ({list.length} hojas)</option>{list.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
      <button className="btn primario" onClick={() => window.print()}>Imprimir o guardar como PDF</button></div>
      {who && (kind === 'clase' || kind === 'docente') && <p className="linea"><label>Calendario desde el lunes <input className="in" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>hasta <input className="in" type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></label>
        <button className="btn" onClick={ical}>Descargar calendario (.ics)</button><span className="ayuda">Para Google Calendar, Outlook o el teléfono.</span></p>}
      <p className="ayuda">Se imprime una hoja apaisada por cada uno. En el cuadro de impresión elegí «Guardar como PDF» y activá «Gráficos de fondo» para que salgan los colores.</p></div>
    {sheets.map((x) => <section className="hoja" key={x.id} data-kind={kind}>
      <header><span>{p.school || p.name}</span><h2>{kind === 'docente' ? 'Profesor ' : kind === 'mural' ? 'Horario del ' : ''}{x.label}</h2></header>
      <div className="grilla" data-kind={kind}>{kind === 'mural' ? <Mural g={g} by={by} days={[Number(x.id)]} only={null} /> : <Semana g={g} days={by.get(x.id)} />}</div>
      {kind !== 'mural' && <p className="leyenda">{[...new Set((by.get(x.id) || []).flat().map((it) => it.subject?.short || it.subject?.name || ''))].filter(Boolean).sort().map((s) => `${s}: ${names.get(s) || s}`).join(' · ')}</p>}
      <footer><span>Horario generado: {when}</span><span>Gestionado · Horarios</span></footer>
    </section>)}
    {!sheets.length && <p className="ayuda">No hay nada para imprimir en esta vista.</p>}
  </main>;
}
