// Google Drive: guardar y abrir horarios, enlace público de solo lectura y cuestionario de aspiración horaria.
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { useStore } from './store';
import { validateProject, type Project } from './modelo';
import * as G from './google';
import { applyAnswers, readAnswers, type Answer } from './aspiracion';

interface Cloud { on: boolean; who: string; busy: boolean; saved: string; connect(interactive: boolean): Promise<boolean>; save(): Promise<string | null> }
const say = (m: string) => useStore.getState().say(m), fail = (e: unknown) => say(e instanceof Error ? e.message : String(e));
const linked = (): string[] => { try { return JSON.parse(localStorage.getItem('gst-h-nube') || '[]'); } catch { return []; } };
export const useCloud = create<Cloud>((set, get) => ({
  on: false, who: '', busy: false, saved: '',
  async connect(interactive) {
    if (get().on && G.connected()) return true;
    const ok = await G.connect(interactive); if (!ok) { if (interactive) say('No se pudo conectar con Google.'); set({ on: false }); return false; }
    set({ on: true }); G.user().then((u) => set({ who: u.emailAddress })).catch(() => {}); return true;
  },
  async save() {
    const p = useStore.getState().project; if (!p || !(await get().connect(true))) return null;
    set({ busy: true });
    try { const id = await G.driveSave(p); const l = linked(); if (!l.includes(p.id)) try { localStorage.setItem('gst-h-nube', JSON.stringify([...l.slice(-50), p.id])); } catch { /* nada */ }
      set({ saved: new Date().toLocaleTimeString('es-UY', { hour: '2-digit', minute: '2-digit' }) }); return id; } catch (e) { fail(e); return null; } finally { set({ busy: false }); }
  },
}));
// Una vez que un horario se guardó en Drive desde este navegador, los cambios se suben solos.
let timer: ReturnType<typeof setTimeout> | null = null;
useStore.subscribe((s, old) => { if (s.project === old.project || !s.project || s.readonly || !useCloud.getState().on || !linked().includes(s.project.id)) return;
  if (timer) clearTimeout(timer); timer = setTimeout(() => { if (!useStore.getState().gen?.running) useCloud.getState().save(); }, 5000); });

async function copy(text: string) { try { await navigator.clipboard.writeText(text); say('Enlace copiado.'); } catch { prompt('Copiá el enlace:', text); } }
async function needConnector(min: number): Promise<string | null> {
  const dep = await G.connector(); if (!dep) { say('Para esto hace falta el conector. Instalalo desde el panel de Gestionado, en Cuenta → Conector.'); return null; }
  try { const j = await (await fetch(`https://script.google.com/macros/s/${dep}/exec`, { method: 'POST', body: JSON.stringify({ a: 'ping' }), redirect: 'follow' })).json(); if (!(Number(j.gestionado) >= min)) { say(`Hay que actualizar el conector a la versión ${min}. Los pasos están en el panel, en Cuenta → Conector.`); return null; } } catch { say('No pudimos comunicarnos con el conector.'); return null; }
  return dep;
}

export function MenuDrive() {
  const p = useStore((s) => s.project)!, change = useStore((s) => s.change), { on, who, busy, saved, connect, save } = useCloud(), [link, setLink] = useState('');
  useEffect(() => { if (G.remembered()) connect(false); }, [connect]);
  useEffect(() => { setLink(''); }, [p.id, p.shared]);
  async function publish(yes: boolean) {
    if (yes && !confirm('Cualquiera que tenga el enlace va a poder ver el horario completo, con los nombres de docentes y grupos, sin iniciar sesión. ¿Publicarlo?')) return;
    if (!(await connect(true))) return; const dep = yes ? await needConnector(4) : null; if (yes && !dep) return;
    change((q) => ({ ...q, shared: yes || undefined })); const id = await save(); if (!id) return;
    if (yes && dep) { const l = G.publicLink(dep, id); setLink(l); copy(l); } else say('El horario dejó de estar publicado.');
  }
  async function show() { if (!(await connect(true))) return; const dep = await needConnector(4), id = dep && await save(); if (dep && id) { const l = G.publicLink(dep, id); setLink(l); copy(l); } }
  return <details className="multi menu"><summary className="btn chico">{busy ? 'Guardando…' : on ? '☁ Drive' : 'Drive'}</summary><div className="pop der nube">
    {!on ? <><button onClick={() => connect(true)}>Conectar con Google</button><em>Guarda el horario en tu Drive, en «Gestionado Archivos/Horarios».</em></> : <>
      <em>{who || 'Conectado'}{saved ? ` · guardado ${saved}` : ''}</em>
      <button onClick={() => save().then((id) => id && say('Guardado en Drive. Desde ahora los cambios se suben solos.'))}>Guardar en Drive</button>
      {p.shared ? <><button onClick={show}>Copiar enlace de solo lectura</button><button onClick={() => publish(false)}>Dejar de publicar</button></> : <button onClick={() => publish(true)}>Publicar enlace de solo lectura…</button>}
      {link && <input className="in" readOnly value={link} aria-label="Enlace de solo lectura" onFocus={(e) => e.target.select()} />}</>}
  </div></details>;
}

export function AbrirDrive() {
  const open = useStore((s) => s.open), { connect } = useCloud(), [list, setList] = useState<G.DriveItem[] | null>(null), [busy, setBusy] = useState(false);
  async function load() { setBusy(true); try { if (await connect(true)) setList(await G.driveList()); } catch (e) { fail(e); } finally { setBusy(false); } }
  async function pick(id: string) { setBusy(true); try { const p = validateProject(await G.driveOpen(id)); const l = linked(); if (!l.includes(p.id)) try { localStorage.setItem('gst-h-nube', JSON.stringify([...l, p.id])); } catch { /* nada */ } open(p); } catch (e) { fail(e); } finally { setBusy(false); } }
  return <>
    <button className="opcion" onClick={load} disabled={busy}><b>Abrir de Google Drive</b><span>Los horarios guardados en «Gestionado Archivos/Horarios» de tu cuenta.</span></button>
    {list && <div className="drive-lista">{list.length ? <ul className="guardados">{list.map((f) => <li key={f.id}><button className="enlace" disabled={busy} onClick={() => pick(f.id)}><b>{f.name}</b><small>{f.modified ? new Date(f.modified).toLocaleString('es-UY') : ''}</small></button></li>)}</ul> : <p className="ayuda">Todavía no hay horarios guardados en tu Drive.</p>}</div>}
  </>;
}

/** Pedir la aspiración horaria con un cuestionario de Gestionado y volcar las respuestas a los docentes. */
export function Aspiracion({ p }: { p: Project }) {
  const change = useStore((s) => s.change), { connect } = useCloud(), [busy, setBusy] = useState(false), [link, setLink] = useState(''), [res, setRes] = useState<{ answers: Answer[]; unknown: string[]; missing: string[] } | null>(null), [pick, setPick] = useState<Set<string>>(new Set());
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); } };
  const start = () => run(async () => {
    if (!p.teachers.some((t) => t.name.trim())) { say('Primero cargá los docentes: el cuestionario les pide que elijan su nombre.'); return; }
    if (!(await connect(true))) return; const dep = await needConnector(1); if (!dep) return;
    const id = await G.surveyCreate(p); change((q) => ({ ...q, survey: id })); setLink(G.surveyLink(dep, id)); say('Cuestionario creado. Compartí el enlace con los docentes.');
  });
  const share = () => run(async () => { if (!(await connect(true))) return; const dep = await needConnector(1); if (dep && p.survey) { const l = G.surveyLink(dep, p.survey); setLink(l); copy(l); } });
  const fetchAll = () => run(async () => { if (!p.survey || !(await connect(true))) return; const s = await G.surveyRead(p.survey), r = readAnswers(p, s.fields, s.rows); setRes(r); setPick(new Set(r.answers.map((a) => a.teacher!))); if (!s.rows.length) say('Todavía no respondió nadie.'); });
  const apply = () => { if (!res) return; const chosen = res.answers.filter((a) => pick.has(a.teacher!)); change((q) => applyAnswers(q, chosen)); setRes(null); say(`Disponibilidad actualizada para ${chosen.length} ${chosen.length === 1 ? 'docente' : 'docentes'}. Se puede deshacer.`); };
  const dayText = (slots: number[]) => { const n = p.periods.length, by = new Map<number, number[]>(); slots.forEach((s) => { const d = Math.floor(s / n); by.set(d, [...(by.get(d) || []), s % n]); });
    return [...by].sort((a, b) => a[0] - b[0]).map(([d, l]) => `${p.days[d]?.short || d + 1} ${l.length === n ? 'todo' : l.sort((a, b) => a - b).map((i) => p.periods[i]?.name).join(',')}`).join(' · ') || '—'; };
  return <section className="panel aspiracion"><h3>Aspiración horaria</h3>
    <p className="ayuda">Mandales a los docentes un cuestionario de Gestionado: eligen su nombre y marcan en una grilla cuándo pueden, cuándo prefieren que no y cuándo no pueden. Después traés las respuestas y se cargan como disponibilidad.</p>
    <p className="linea">{!p.survey ? <button className="btn primario" disabled={busy} onClick={start}>Crear el cuestionario</button> : <>
      <button className="btn" disabled={busy} onClick={share}>Copiar enlace para docentes</button><button className="btn primario" disabled={busy} onClick={fetchAll}>Traer respuestas</button>
      <a className="btn" href={G.surveySheet(p.survey)} target="_blank" rel="noopener">Ver la hoja</a>
      <button className="btn chico" disabled={busy} title="Crea un cuestionario nuevo con los docentes y módulos de ahora" onClick={() => { if (confirm('Se crea un cuestionario nuevo, con otro enlace. Las respuestas del anterior quedan en su hoja. ¿Seguir?')) start(); }}>Rehacer</button></>}</p>
    {link && <p className="linea"><input className="in enlace-in" readOnly value={link} aria-label="Enlace del cuestionario" onFocus={(e) => e.target.select()} /><a className="btn chico" href={link} target="_blank" rel="noopener">Abrir</a></p>}
    {p.survey && <p className="ayuda">El cuestionario también aparece en el panel, en el proyecto «Secretaría», donde se puede cerrar, editar o ver su código QR. Si cambiás los módulos o agregás docentes, rehacelo.</p>}
    {res && <div className="respuestas"><h4>{res.answers.length} {res.answers.length === 1 ? 'respuesta' : 'respuestas'}</h4>
      {res.answers.length > 0 && <div className="tabla"><table><thead><tr><th>Aplicar</th><th>Docente</th><th>No puede</th><th>Prefiere que no</th><th>Máx. seguidos</th><th>Observaciones</th></tr></thead><tbody>{res.answers.map((a) => <tr key={a.teacher}>
        <td><input type="checkbox" aria-label={'Aplicar la respuesta de ' + a.name} checked={pick.has(a.teacher!)} onChange={(e) => { const s = new Set(pick); if (e.target.checked) s.add(a.teacher!); else s.delete(a.teacher!); setPick(s); }} /></td>
        <td>{a.name}<br /><small className="ayuda">{a.when}</small></td><td>{dayText(a.off)}</td><td>{dayText(a.avoid)}</td><td>{a.maxConsec ?? '—'}</td><td>{a.note}</td></tr>)}</tbody></table></div>}
      {res.unknown.length > 0 && <p className="mal-t">Respuestas con un nombre que no está entre los docentes: {res.unknown.join('; ')}</p>}
      {res.missing.length > 0 && <p className="ayuda"><b>Faltan responder ({res.missing.length}):</b> {res.missing.join('; ')}</p>}
      <p className="linea"><button className="btn primario" disabled={!pick.size} onClick={apply}>Aplicar {pick.size} {pick.size === 1 ? 'respuesta' : 'respuestas'}</button><button className="btn" onClick={() => setRes(null)}>Cancelar</button></p>
      <p className="ayuda">Aplicar reemplaza la disponibilidad de esos docentes por lo que respondieron. Las observaciones no se cargan solas: leelas.</p></div>}
  </section>;
}

/** Enlace público: trae el horario publicado y lo deja listo para ver e imprimir. No guarda nada en este navegador. */
export function useVisor(): 'no' | 'cargando' | 'listo' | string {
  const [state, setState] = useState<string>(() => { const q = new URLSearchParams(location.search); return q.get('d') && q.get('v') ? 'cargando' : 'no'; });
  useEffect(() => { if (state !== 'cargando') return; const q = new URLSearchParams(location.search);
    G.fetchPublic(q.get('d') || '', q.get('v') || '').then((raw) => { useStore.setState({ project: validateProject(raw), readonly: true, past: [], future: [] }); setState('listo'); }).catch((e) => setState(e instanceof Error ? e.message : String(e))); }, []); // eslint-disable-line
  return state;
}
