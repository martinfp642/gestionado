import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyProject, validateProject, type Project } from './modelo';
import { aplicar, CLAVE_LS, contexto, cuerpo, describir, ErrorAsistente, guardarClave, HERRAMIENTA, leerClave, leerRespuesta, MODELO_DEF, MODELOS, olvidarClave, pedir, validar } from './asistente';

const CLAVE = 'sk-ant-api03-CLAVE-SECRETA-DE-PRUEBA';
function proyecto(): Project {
  const p = emptyProject('Prueba');
  return { ...p,
    teachers: [{ id: 't1', name: 'Acosta, Ana', short: 'ACO', off: [0], avoid: [3], maxConsec: 0 }, { id: 't2', name: 'Benítez, Luis', short: 'BEN', off: [], avoid: [], maxConsec: 4 }],
    classes: [{ id: 'k1', name: '1º A', short: '1A', off: [], divisions: [] }],
    subjects: [{ id: 's1', name: 'Matemática', short: 'MAT', color: '#00c000', difficulty: 0 }] };
}
const respuesta = (input: unknown, extra: Record<string, unknown> = {}) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: MODELO_DEF, stop_reason: 'tool_use',
  content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'tool_use', id: 'toolu_1', name: HERRAMIENTA, input }], usage: { input_tokens: 1, output_tokens: 1 }, ...extra });
const falso = (status: number, body: unknown, headers: Record<string, string> = {}) => vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } }));
const mensaje = async (pr: Promise<unknown>) => { try { await pr; } catch (e) { expect(e).toBeInstanceOf(ErrorAsistente); return (e as Error).message; } throw new Error('debía fallar'); };

beforeEach(() => localStorage.clear());

describe('asistente: pedido', () => {
  it('llama a la API de Mensajes desde el navegador con la clave solo en el encabezado', async () => {
    const p = proyecto(), f = falso(200, respuesta({ nota: 'Listo.', operaciones: [{ tipo: 'docente_horarios', docente: 't1', campo: 'no_puede', modo: 'agregar', dias: [5], modulos: [] }] }));
    const r = await pedir({ clave: ` ${CLAVE} `, modelo: 'claude-sonnet-5-5', pedido: 'Acosta no puede los viernes', proyecto: p, fetch: f as unknown as typeof fetch });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0], h = init!.headers as Record<string, string>, body = JSON.parse(String(init!.body));
    expect(url).toBe('https://api.anthropic.com/v1/messages'); expect(init!.method).toBe('POST');
    expect(h['x-api-key']).toBe(CLAVE); expect(h['anthropic-version']).toBe('2026-10-21'); expect(h['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(String(init!.body)).not.toContain(CLAVE);
    expect(body.model).toBe('claude-sonnet-5-5'); expect(body.tools[0].name).toBe(HERRAMIENTA); expect(body.tools[0].strict).toBe(true); expect(body.tool_choice).toEqual({ type: 'auto' });
    expect(body.temperature).toBeUndefined(); expect(body.messages[0].content).toContain('Acosta, Ana'); expect(body.messages[0].content).toContain('Acosta no puede los viernes');
    expect(r.nota).toBe('Listo.'); expect(r.descartadas).toEqual([]);
    expect(r.ops).toEqual([{ t: 'docente_horarios', id: 't1', campo: 'off', modo: 'agregar', slots: [40, 41, 42, 43, 44, 45, 46, 47, 48, 49] }]);
  });
  it('manda solo nombres y estructura: nada del horario armado', () => {
    const p = { ...proyecto(), school: 'Liceo Secreto' }, c = JSON.stringify(contexto(p));
    expect(c).toContain('Benítez, Luis'); expect(c).toContain('Viernes'); expect(c).toContain('1º A'); expect(c).toContain('Matemática');
    expect(c).not.toContain('Liceo Secreto'); expect(Object.keys(contexto(p)).sort()).toEqual(['dias', 'docentes', 'grupos', 'materias', 'modulos', 'pesos']);
    expect(cuerpo(p, 'x', 'modelo-inventado').model).toBe(MODELO_DEF); expect(MODELOS.map((m) => m.id)).toContain(MODELO_DEF);
  });
  it('explica en español los errores de la API y de red', async () => {
    const p = proyecto(), base = { clave: CLAVE, modelo: MODELO_DEF, pedido: 'algo', proyecto: p };
    const err = (type: string) => ({ type: 'error', error: { type, message: '<b>x</b>' } });
    expect(await mensaje(pedir({ ...base, fetch: falso(401, err('authentication_error')) as unknown as typeof fetch }))).toMatch(/clave.*inválida/i);
    expect(await mensaje(pedir({ ...base, fetch: falso(429, err('rate_limit_error'), { 'retry-after': '12' }) as unknown as typeof fetch }))).toMatch(/429.*12 segundos/);
    expect(await mensaje(pedir({ ...base, fetch: falso(529, err('overloaded_error')) as unknown as typeof fetch }))).toMatch(/saturado/);
    expect(await mensaje(pedir({ ...base, fetch: falso(400, err('invalid_request_error')) as unknown as typeof fetch }))).not.toContain('<b>');
    expect(await mensaje(pedir({ ...base, fetch: (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch }))).toMatch(/No se pudo conectar/);
    expect(await mensaje(pedir({ ...base, clave: '  ', fetch: falso(200, {}) as unknown as typeof fetch }))).toMatch(/Falta tu clave/);
    expect(await mensaje(pedir({ ...base, fetch: falso(200, { stop_reason: 'refusal', content: [] }) as unknown as typeof fetch }))).toMatch(/se negó/);
    expect(await mensaje(pedir({ ...base, fetch: falso(200, { stop_reason: 'end_turn', content: [] }) as unknown as typeof fetch }))).toMatch(/no devolvió/);
    expect(await mensaje(pedir({ ...base, fetch: falso(200, respuesta({ nota: '', operaciones: [] }, { stop_reason: 'max_tokens' })) as unknown as typeof fetch }))).toMatch(/cortada/);
  });
  it('se puede cancelar', async () => {
    const c = new AbortController(), f = ((_u: unknown, init?: RequestInit) => new Promise((_ok, no) => init!.signal!.addEventListener('abort', () => no(new DOMException('Aborted', 'AbortError'))))) as unknown as typeof fetch;
    const pr = pedir({ clave: CLAVE, modelo: MODELO_DEF, pedido: 'algo', proyecto: proyecto(), signal: c.signal, fetch: f }); c.abort();
    await expect(pr).rejects.toMatchObject({ cancelado: true });
  });
  it('si el modelo contesta con texto suelto, lo muestra como nota sin cambios', () => {
    expect(leerRespuesta(proyecto(), { stop_reason: 'end_turn', content: [{ type: 'text', text: 'No puedo crear docentes.' }] })).toEqual({ ops: [], nota: 'No puedo crear docentes.', descartadas: [] });
  });
});

describe('asistente: validación', () => {
  it('descarta ids desconocidos y operaciones no permitidas, y acota los números', () => {
    const p = proyecto(), r = validar(p, { nota: '<img src=x onerror=alert(1)>', operaciones: [
      { tipo: 'docente_horarios', docente: 'no-existe', campo: 'no_puede', modo: 'agregar', dias: [1], modulos: [] },
      { tipo: 'docente_horarios', docente: 't1', campo: 'mejor_no', modo: 'agregar', dias: [], modulos: [9, 10, 11, 0, -3, 9.5, '10'] },
      { tipo: 'docente_horarios', docente: 't1', campo: 'no_puede', modo: 'agregar', dias: [6, 99], modulos: [] },
      { tipo: 'docente_max_seguidos', docente: 't2', valor: 999 },
      { tipo: 'docente_max_seguidos', docente: 't2', valor: '3' },
      { tipo: 'peso', clave: 'teacher_gap', valor: 5e9 },
      { tipo: 'peso', clave: 'unplaced', valor: 0 },
      { tipo: 'peso', clave: '__proto__', valor: 1 },
      { tipo: 'materia_exigencia', materia: 's1', valor: -7 },
      { tipo: 'materia_exigencia', materia: 's1', valor: 2.4 },
      { tipo: 'grupo_horarios', grupo: 'k1', modo: 'borrar-todo', dias: [1], modulos: [1] },
      { tipo: 'borrar_proyecto' }, 'texto', null,
    ] });
    expect(r.nota).toBe('<img src=x onerror=alert(1)>'); // se guarda como texto; la vista nunca lo interpreta como HTML
    expect(r.ops).toEqual([
      { t: 'docente_horarios', id: 't1', campo: 'avoid', modo: 'agregar', slots: [8, 9, 18, 19, 28, 29, 38, 39, 48, 49] },
      { t: 'docente_seguidos', id: 't2', valor: 20 },
      { t: 'peso', clave: 'teacher_gap', valor: 100000 },
      { t: 'exigencia', id: 's1', valor: 0 },
      { t: 'exigencia', id: 's1', valor: 2 },
    ]);
    expect(r.descartadas).toHaveLength(9); expect(r.descartadas).toContain('docente desconocido'); expect(r.descartadas).toContain('criterio desconocido');
  });
  it('aguanta cualquier cosa como entrada', () => {
    for (const x of [null, undefined, 7, 'hola', [], { operaciones: 'no' }, { nota: 5, operaciones: [[]] }]) expect(validar(proyecto(), x).ops).toEqual([]);
    expect(validar(proyecto(), { operaciones: Array.from({ length: 300 }, () => ({ tipo: 'docente_max_seguidos', docente: 't1', valor: 2 })) }).ops).toHaveLength(200);
  });
});

describe('asistente: aplicar', () => {
  it('produce el proyecto esperado sin tocar el original ni el resto de los datos', () => {
    const p = proyecto(), antes = JSON.stringify(p);
    const { ops } = validar(p, { nota: '', operaciones: [
      { tipo: 'docente_horarios', docente: 't1', campo: 'no_puede', modo: 'agregar', dias: [5], modulos: [1, 2] },
      { tipo: 'docente_horarios', docente: 't1', campo: 'mejor_no', modo: 'reemplazar', dias: [1], modulos: [9, 10] },
      { tipo: 'docente_limpiar', docente: 't2', que: 'todo' },
      { tipo: 'docente_max_seguidos', docente: 't2', valor: 6 },
      { tipo: 'grupo_horarios', grupo: 'k1', modo: 'reemplazar', dias: [3], modulos: [10] },
      { tipo: 'peso', clave: 'teacher_gap', valor: 80 },
      { tipo: 'materia_exigencia', materia: 's1', valor: 3 },
    ] });
    const q = aplicar(p, ops);
    expect(JSON.stringify(p)).toBe(antes);
    expect(q.teachers[0]).toMatchObject({ off: [0, 40, 41], avoid: [8, 9], maxConsec: 0 });
    expect(q.teachers[1]).toMatchObject({ off: [], avoid: [], maxConsec: 6 });
    expect(q.classes[0].off).toEqual([29]); expect(q.weights.teacher_gap).toBe(80); expect(q.weights.unplaced).toBe(p.weights.unplaced); expect(q.subjects[0].difficulty).toBe(3);
    expect(q.lessons).toBe(p.lessons); expect(q.cards).toBe(p.cards);
    expect(validateProject(JSON.parse(JSON.stringify(q))).teachers).toEqual(q.teachers);
    expect(aplicar(p, [{ t: 'docente_limpiar', id: 't1', que: 'avoid' }]).teachers[0]).toMatchObject({ off: [0], avoid: [] });
  });
  it('ignora lo que dejó de existir y vuelve a acotar al aplicar', () => {
    const p = proyecto(), q = aplicar(p, [{ t: 'docente_seguidos', id: 'borrado', valor: 5 }, { t: 'docente_horarios', id: 't2', campo: 'off', modo: 'agregar', slots: [2, 2, 9999, -1, 1.5] }, { t: 'exigencia', id: 's1', valor: 50 }, { t: 'peso', clave: 'unplaced' as never, valor: 0 }]);
    expect(q.teachers[1].off).toEqual([2]); expect(q.subjects[0].difficulty).toBe(3); expect(q.weights).toEqual(p.weights);
  });
  it('describe los cambios en español llano', () => {
    const p = proyecto();
    expect(describir(p, { t: 'docente_horarios', id: 't1', campo: 'off', modo: 'agregar', slots: [40, 41, 42, 43, 44, 45, 46, 47, 48, 49] })).toBe('Acosta, Ana: agregar a «no puede» → viernes: todo el día');
    expect(describir(p, { t: 'docente_horarios', id: 't1', campo: 'avoid', modo: 'agregar', slots: [8, 9, 18, 19, 28, 29, 38, 39, 48, 49] })).toBe('Acosta, Ana: agregar a «mejor no» → todos los días, módulos 9, 10');
    expect(describir(p, { t: 'docente_seguidos', id: 't2', valor: 0 })).toContain('sin límite');
    expect(describir(p, { t: 'peso', clave: 'teacher_gap', valor: 80 })).toContain('Horas puente de docentes');
  });
});

describe('asistente: la clave', () => {
  it('vive solo en localStorage y no aparece en nada derivado del proyecto', async () => {
    guardarClave(CLAVE); expect(localStorage.getItem(CLAVE_LS)).toBe(CLAVE); expect(leerClave()).toBe(CLAVE);
    const p = proyecto(), f = falso(200, respuesta({ nota: '', operaciones: [{ tipo: 'docente_max_seguidos', docente: 't1', valor: 3 }] }));
    const r = await pedir({ clave: leerClave(), modelo: MODELO_DEF, pedido: 'Acosta hasta 3 seguidos', proyecto: p, fetch: f as unknown as typeof fetch }), q = aplicar(p, r.ops);
    for (const x of [p, q, r, contexto(p), cuerpo(p, 'Acosta hasta 3 seguidos', MODELO_DEF), validateProject(JSON.parse(JSON.stringify(q)))]) expect(JSON.stringify(x)).not.toContain(CLAVE);
    expect(q.teachers[0].maxConsec).toBe(3);
    olvidarClave(); expect(localStorage.getItem(CLAVE_LS)).toBeNull(); expect(leerClave()).toBe('');
  });
});
