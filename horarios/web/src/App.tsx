import { useEffect, useRef, useState } from 'react';
import { useStore } from './store';
import { emptyProject, validateProject } from './modelo';
import { exampleProject } from './ejemplo';
import { decodeXml, exportAsc, importAsc } from './asc';
import { Datos } from './Datos';
import { download, fileName } from './util';
import { exportCsv, importFet } from './formatos';
import { Horario, Imprimir } from './Horario';
import { AbrirDrive, MenuDrive, useVisor } from './Nube';

function Inicio() {
  const { list, open, remove, say } = useStore(), file = useRef<HTMLInputElement>(null), [notes, setNotes] = useState<string[]>([]);
  async function read(f: File) {
    try {
      if (f.size > 30e6) throw new Error('El archivo es demasiado grande.');
      const buf = await f.arrayBuffer();
      if (/\.json$/i.test(f.name)) { open(validateProject(JSON.parse(new TextDecoder().decode(buf)))); return; }
      const text = decodeXml(buf), title = f.name.replace(/\.[^.]+$/, ''), fet = /\.fet$/i.test(f.name) || /<fet[\s>]/i.test(text.slice(0, 2000));
      const r = fet ? importFet(text, title) : importAsc(text, title); setNotes(r.notes); open(r.project); say(`Importado de ${fet ? 'FET' : 'aSc'}: ${r.notes[0] || ''}`);
    } catch (e) { say(e instanceof Error ? e.message : String(e)); }
  }
  return <main className="inicio">
    <h1>Horarios</h1>
    <p className="bajada">Armá el horario del centro: cargás docentes, grupos y lecciones, y el motor busca la mejor distribución. Todo corre en tu navegador; los datos no salen de tu computadora.</p>
    <div className="tarjetas">
      <button className="opcion" onClick={() => open(emptyProject('Horario ' + new Date().getFullYear()))}><b>Horario nuevo</b><span>Empezar de cero con 5 días y 10 módulos.</span></button>
      <button className="opcion" onClick={() => open(exampleProject())}><b>Ver un ejemplo</b><span>Un liceo chico ya cargado, para probar cómo funciona.</span></button>
      <button className="opcion" onClick={() => file.current?.click()}><b>Importar archivo</b><span>Un proyecto de Gestionado (.json), un «aSc Timetables XML» de aSc Horarios o un archivo de FET (.fet).</span></button>
      <AbrirDrive />
      <input ref={file} type="file" accept=".json,.xml,.fet,application/json,text/xml" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) read(f); }} />
    </div>
    {notes.length > 0 && <ul className="notas">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    {list.length > 0 && <><h2>Guardados en este navegador</h2>
      <ul className="guardados">{list.map((p) => <li key={p.id}>
        <button className="enlace" onClick={() => open(p)}><b>{p.name}</b><small>{p.classes.length} grupos · {p.teachers.length} docentes · {new Date(p.updated).toLocaleDateString('es-UY')}</small></button>
        <button className="btn chico" title="Borrar" onClick={() => { if (confirm(`¿Borrar «${p.name}» de este navegador?`)) remove(p.id); }}>Borrar</button>
      </li>)}</ul></>}
    <p className="pie">Para traer un horario de aSc: en aSc Horarios elegí <i>Archivo → Exportar → aSc Timetables XML</i> y subí ese archivo acá. El formato .roz no se puede leer.</p>
  </main>;
}

type Tab = 'datos' | 'horario' | 'imprimir';
export function App() {
  const { project, past, future, notice, load, close, change, undo, redo } = useStore(), [tab, setTab] = useState<Tab>('horario');
  const visor = useVisor();
  useEffect(() => { if (visor === 'no') load(); }, [load, visor]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const el = e.target as HTMLElement; if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); } };
    const click = (e: MouseEvent) => document.querySelectorAll<HTMLDetailsElement>('details.multi[open]').forEach((d) => { if (!d.contains(e.target as Node)) d.open = false; });
    window.addEventListener('keydown', key); window.addEventListener('click', click); return () => { window.removeEventListener('keydown', key); window.removeEventListener('click', click); };
  }, [undo, redo]);
  useEffect(() => { if (project && !project.lessons.length) setTab('datos'); }, [project?.id]); // eslint-disable-line
  if (visor !== 'no') return <>
    <header className="barra no-imprimir"><span className="marca"><span>{project ? project.school || project.name : 'Horarios'}</span></span><span className="hueco" /><span className="ayuda">Solo lectura · Gestionado</span></header>
    {visor === 'listo' && project ? <Imprimir /> : <main className="vacio-total"><h2>{visor === 'cargando' ? 'Cargando el horario…' : 'No se puede mostrar'}</h2>{visor !== 'cargando' && <p>{visor}</p>}</main>}
  </>;
  return <>
    <header className="barra no-imprimir">
      <a className="marca" href="../../app/" title="Volver al panel de Gestionado"><svg viewBox="0 0 64 64" width="26" height="26" aria-hidden="true"><rect width="64" height="64" rx="12" fill="#293d32" /><path d="M45 19H20V45H45V32H32" fill="none" stroke="#f8f6ef" strokeWidth="5" strokeLinejoin="round" /></svg><span>Horarios</span></a>
      {project && <>
        <input className="nombre" aria-label="Nombre del horario" value={project.name} onChange={(e) => change((p) => ({ ...p, name: e.target.value }), 'nombre')} />
        <nav className="pestanas">{([['datos', 'Datos'], ['horario', 'Horario'], ['imprimir', 'Imprimir']] as [Tab, string][]).map(([k, t]) => <button key={k} className={tab === k ? 'activa' : ''} onClick={() => setTab(k)}>{t}</button>)}</nav>
        <span className="hueco" />
        <button className="btn chico" onClick={undo} disabled={!past.length} title="Deshacer (Ctrl+Z)">↶ Deshacer</button>
        <button className="btn chico" onClick={redo} disabled={!future.length} title="Rehacer (Ctrl+Y)">↷</button>
        <details className="multi menu"><summary className="btn chico">Exportar</summary><div className="pop der">
          <button onClick={() => download(fileName(project) + '.json', JSON.stringify(project), 'application/json')}>Proyecto de Gestionado (.json)</button>
          <button onClick={() => download(fileName(project) + '-asc.xml', exportAsc(project), 'text/xml')}>aSc Timetables XML</button>
          <button onClick={() => download(fileName(project) + '-grupos.csv', exportCsv(project, 'clase'), 'text/csv')}>Planilla por grupo (.csv)</button>
          <button onClick={() => download(fileName(project) + '-docentes.csv', exportCsv(project, 'docente'), 'text/csv')}>Planilla por docente (.csv)</button>
        </div></details>
        <MenuDrive />
        <button className="btn chico" onClick={close}>Cerrar</button>
      </>}
    </header>
    {!project ? <Inicio /> : tab === 'datos' ? <Datos /> : tab === 'horario' ? <Horario /> : <Imprimir />}
    {notice && <div className="aviso no-imprimir" role="status">{notice}</div>}
  </>;
}
