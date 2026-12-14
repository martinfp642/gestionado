import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from './store';
import { aplicar, describir, ErrorAsistente, guardarAcepto, guardarClave, guardarModelo, leerAcepto, leerClave, leerModelo, MAX_TEXTO, MODELOS, olvidarClave, pedir, type Propuesta } from './asistente';
import './asistente.css';

/** Panel opcional: la persona escribe un pedido, el modelo propone cambios de datos y nada se aplica sin confirmar. */
export function Asistente() {
  const p = useStore((s) => s.project), change = useStore((s) => s.change), say = useStore((s) => s.say), uid = useId();
  const [clave, setClave] = useState(leerClave), [modelo, setModelo] = useState(leerModelo), [acepto, setAcepto] = useState(leerAcepto);
  const [texto, setTexto] = useState(''), [ocupado, setOcupado] = useState(false), [error, setError] = useState(''), [prop, setProp] = useState<Propuesta | null>(null), [marcas, setMarcas] = useState<boolean[]>([]);
  const corte = useRef<AbortController | null>(null), abiertoAlInicio = useRef(!leerClave());
  useEffect(() => () => corte.current?.abort(), []);
  if (!p) return null;

  const enviar = async () => {
    if (ocupado || !acepto) return;
    const c = new AbortController(); corte.current = c; setOcupado(true); setError(''); setProp(null);
    try { const r = await pedir({ clave, modelo, pedido: texto, proyecto: p, signal: c.signal }); if (c.signal.aborted) return; setProp(r); setMarcas(r.ops.map(() => true)); }
    catch (e) { if (!(e instanceof ErrorAsistente && e.cancelado)) setError(e instanceof ErrorAsistente ? e.message : 'Algo falló al preparar la propuesta. Probá de nuevo.'); }
    finally { if (corte.current === c) { corte.current = null; setOcupado(false); } }
  };
  const cancelar = () => { corte.current?.abort(); corte.current = null; setOcupado(false); };
  const elegidas = prop ? prop.ops.filter((_, i) => marcas[i]) : [];
  const confirmar = () => {
    if (!elegidas.length) return;
    change((q) => aplicar(q, elegidas));
    say(`${elegidas.length === 1 ? 'Se aplicó 1 cambio' : `Se aplicaron ${elegidas.length} cambios`}. Podés deshacerlo con «Deshacer».`);
    setProp(null); setTexto('');
  };
  const falta = !clave.trim();

  return <section className="panel asistente" aria-labelledby={uid + 't'}>
    <h3 id={uid + 't'}>Asistente <small>opcional</small></h3>
    <p className="ayuda">Escribí un cambio con tus palabras y te propongo cómo cargarlo. No arma el horario ni cambia nada hasta que lo confirmes.</p>
    <label className="asis-rot" htmlFor={uid + 'x'}>¿Qué querés cambiar?</label>
    <textarea id={uid + 'x'} className="in asis-texto" rows={3} maxLength={MAX_TEXTO} value={texto} disabled={ocupado} placeholder="Ej.: «Acosta no puede los viernes y prefiere no dar clase después del módulo 8»"
      onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (texto.trim() && !falta) enviar(); } }} />

    {!acepto && <div className="asis-aviso" role="group" aria-labelledby={uid + 'a'}>
      <b id={uid + 'a'}>Antes de usarlo por primera vez</b>
      <p>Al enviar un pedido, este navegador le manda a Anthropic (la empresa que ofrece el modelo Claude), usando tu clave:</p>
      <ul><li>los <b>nombres</b> de docentes, grupos y materias de este horario;</li><li>los nombres de los días y los módulos con sus horas;</li><li>el texto que escribas acá.</li></ul>
      <p>No se envía el horario armado ni las lecciones, y Gestionado no guarda ni mide nada de esto. Anthropic trata esos datos según las condiciones de tu cuenta.</p>
      <button className="btn chico" onClick={() => { guardarAcepto(true); setAcepto(true); }}>Entiendo y acepto</button>
    </div>}

    <p className="linea">
      {ocupado ? <><span className="ayuda" role="status">Preparando la propuesta…</span><button className="btn chico" onClick={cancelar}>Cancelar</button></>
        : <button className="btn primario" onClick={enviar} disabled={!acepto || falta || !texto.trim()}>Proponer cambios</button>}
      {!ocupado && falta && <span className="ayuda">Primero cargá tu clave acá abajo.</span>}
    </p>
    {error && <p className="asis-error" role="alert">{error}</p>}

    {prop && <div className="asis-prop" role="group" aria-label="Cambios propuestos">
      {prop.nota && <p className="asis-nota">{prop.nota}</p>}
      {prop.ops.length > 0 ? <>
        <h4>Cambios propuestos</h4>
        <ul className="asis-ops">{prop.ops.map((op, i) => <li key={i}><label><input type="checkbox" checked={Boolean(marcas[i])} onChange={(e) => setMarcas((m) => m.map((v, j) => (j === i ? e.target.checked : v)))} /> <span>{describir(p, op)}</span></label></li>)}</ul>
      </> : <p className="ayuda">No hay cambios para aplicar.</p>}
      {prop.descartadas.length > 0 && <p className="asis-error">Se {prop.descartadas.length === 1 ? 'descartó 1 cambio propuesto' : `descartaron ${prop.descartadas.length} cambios propuestos`} por no ser válidos ({[...new Set(prop.descartadas)].join('; ')}).</p>}
      <p className="linea">
        {prop.ops.length > 0 && <button className="btn primario" onClick={confirmar} disabled={!elegidas.length}>Aplicar{elegidas.length ? ` (${elegidas.length})` : ''}</button>}
        <button className="btn chico" onClick={() => setProp(null)}>Descartar</button>
      </p>
    </div>}

    <details className="asis-ajustes" open={abiertoAlInicio.current}>
      <summary>Clave y modelo</summary>
      <label className="asis-rot" htmlFor={uid + 'k'}>Tu clave de API de Anthropic</label>
      <p className="linea">
        <input id={uid + 'k'} className="in asis-clave" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={clave} onChange={(e) => { setClave(e.target.value); guardarClave(e.target.value); }} />
        <button className="btn chico" disabled={!clave} onClick={() => { olvidarClave(); setClave(''); say('La clave se borró de este navegador.'); }}>Olvidar la clave</button>
      </p>
      <p className="ayuda">Cada persona usa su propia clave (se crea en platform.claude.com y el uso se cobra en esa cuenta). Queda guardada solo en este navegador: no va al archivo del horario, ni a Drive, ni a Gestionado. En una computadora compartida, borrala al terminar.</p>
      <label className="asis-rot" htmlFor={uid + 'm'}>Modelo</label>
      <select id={uid + 'm'} className="in" value={modelo} onChange={(e) => { setModelo(e.target.value); guardarModelo(e.target.value); }}>{MODELOS.map((m) => <option key={m.id} value={m.id}>{m.nombre} — {m.detalle}</option>)}</select>
      {acepto && <p className="ayuda">Aceptaste que se envíen a Anthropic los nombres de docentes, grupos y materias, los días y módulos, y el texto del pedido. <button className="asis-enlace" onClick={() => { guardarAcepto(false); setAcepto(false); }}>Retirar la aceptación</button></p>}
    </details>
  </section>;
}
