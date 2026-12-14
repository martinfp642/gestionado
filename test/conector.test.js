const test = require('node:test');
const assert = require('node:assert');
const { createFake } = require('./fake-google');

// Arma «Gestionado Archivos/Proyecto/<módulo>» como lo deja el panel.
function setup(type, config, status = 'open') {
  const g = createFake();
  const root = g.rest('POST', 'https://www.googleapis.com/drive/v3/files', { name: 'Gestionado Archivos', mimeType: g.FOLDER }).id;
  const proj = g.rest('POST', 'https://www.googleapis.com/drive/v3/files', { name: 'Proyecto', mimeType: g.FOLDER, parents: [root] }).id;
  const add = (parents) => {
    const id = g.rest('POST', 'https://www.googleapis.com/drive/v3/files', { name: 'M', mimeType: g.SHEET, parents }).id;
    const f = g.files.get(id);
    f.sheets = { Respuestas: [['encabezado']], 'Padrón': [['Correo'], ['ana@test.com'], ['Beto@Test.com']], _gestionado: [[JSON.stringify({ type, title: 'Prueba', status, config })]] };
    return id;
  };
  const setStatus = (id, s) => { const f = g.files.get(id), meta = JSON.parse(f.sheets._gestionado[0][0]); meta.status = s; f.sheets._gestionado[0][0] = JSON.stringify(meta); };
  return { g, id: add([proj]), outside: add([]), setStatus };
}
const fields = [{ id: 'c1', label: 'Nombre', type: 'text', required: true }, { id: 'c2', label: 'Tel', type: 'tel', required: false }];

test('formulario: guarda la fila como texto y valida obligatorios', () => {
  const { g, id } = setup('form', { fields });
  const bad = g.script({ a: 'submit', m: id, values: {} });
  assert.equal(bad.ok, false);
  assert.ok(bad.fields.c1);
  assert.equal(g.script({ a: 'submit', m: id, values: { c1: '=HYPERLINK("x")', c2: '099123456' } }).ok, true);
  const row = g.files.get(id).sheets.Respuestas[1];
  assert.deepEqual(row.slice(1), ['=HYPERLINK("x")', '099123456']);
});

test('solo opera sobre hojas dentro de «Gestionado Archivos»', () => {
  const { g, outside } = setup('form', { fields });
  assert.equal(g.script({ a: 'info', m: outside }).ok, false);
  assert.equal(g.script({ a: 'submit', m: outside, values: { c1: 'x' } }).ok, false);
});

test('no acepta respuestas en borrador o cerrado', () => {
  const { g, id } = setup('form', { fields }, 'draft');
  assert.equal(g.script({ a: 'submit', m: id, values: { c1: 'x' } }).ok, false);
});

test('turnos: nunca supera el cupo de la franja', () => {
  const config = { fields, dates: ['2026-12-22'], ranges: [{ from: '09:00', to: '10:00' }], slotMinutes: 15, capacity: 2 };
  const { g, id } = setup('turnos', config);
  const book = (slot) => g.script({ a: 'book', m: id, slot, values: { c1: 'Ana' } });
  assert.equal(book('2026-12-22 09:00').ok, true);
  assert.equal(book('2026-12-22 09:00').ok, true);
  assert.equal(book('2026-12-22 09:00').ok, false);
  assert.equal(book('2026-12-22 10:00').ok, false); // fuera de horario
  assert.equal(book('2026-12-23 09:00').ok, false); // día no habilitado
  assert.deepEqual(g.script({ a: 'info', m: id }).taken, { '2026-12-22 09:00': 2 });
});

test('votación: padrón, código, voto único y resultados solo al cierre', () => {
  const { g, id, setStatus } = setup('votacion', { question: '¿?', options: ['A', 'B'], allowBlank: true });
  const code = () => g.mails.at(-1).subject.match(/(\d{6})/)[1];
  // fuera del padrón: misma respuesta, ningún correo
  assert.equal(g.script({ a: 'voteCode', m: id, email: 'intruso@test.com' }).ok, true);
  assert.equal(g.mails.length, 0);
  assert.equal(g.script({ a: 'voteVerify', m: id, email: 'intruso@test.com', code: '123456' }).ok, false);
  // votante habilitado
  g.script({ a: 'voteCode', m: id, email: 'ANA@test.com' });
  assert.equal(g.mails.length, 1);
  assert.equal(g.script({ a: 'voteVerify', m: id, email: 'ana@test.com', code: '000000' }).ok, false);
  const { token } = g.script({ a: 'voteVerify', m: id, email: 'ana@test.com', code: code() });
  assert.ok(token);
  assert.equal(g.script({ a: 'voteCast', m: id, token, choice: 'Z' }).ok, false);
  assert.equal(g.script({ a: 'voteCast', m: id, token, choice: 'A' }).ok, true);
  assert.equal(g.script({ a: 'voteCast', m: id, token, choice: 'B' }).ok, false); // el pase se usa una sola vez
  // segundo intento del mismo correo: aviso, sin código nuevo
  g.script({ a: 'voteCode', m: id, email: 'ana@test.com' });
  assert.match(g.mails.at(-1).body, /ya hay un voto registrado/);
  // segundo votante
  g.script({ a: 'voteCode', m: id, email: 'beto@test.com' });
  const t2 = g.script({ a: 'voteVerify', m: id, email: 'beto@test.com', code: code() }).token;
  assert.equal(g.script({ a: 'voteCast', m: id, token: t2, choice: 'Voto en blanco' }).ok, true);
  // abierta: participación sí, resultados no
  const open = g.script({ a: 'info', m: id });
  assert.deepEqual(open.vote, { total: 2, voted: 2 });
  assert.equal(open.results, undefined);
  // nada en las hojas ni en lo guardado une correo y voto
  const stored = JSON.stringify([...g.props]) + JSON.stringify(g.files.get(id).sheets);
  assert.ok(!/ana@test\.com[^[]*"A"/.test(stored));
  assert.equal(g.files.get(id).sheets['Padrón'].length, 3); // el padrón no se modifica
  // cierre
  setStatus(id, 'closed');
  assert.deepEqual(g.script({ a: 'info', m: id }).results, { A: 1, 'Voto en blanco': 1 });
  // reabrir no permite seguir votando
  setStatus(id, 'open');
  assert.equal(g.script({ a: 'voteCode', m: id, email: 'ana@test.com' }).ok, false);
});

const grid = { id: 'c2', label: 'Disponibilidad', type: 'horario', required: true, days: ['Lunes', 'Martes'], periods: [{ name: '1', start: '07:30', end: '08:15' }, { name: '2', start: '', end: '' }, { name: '3', start: '', end: '' }] };

test('campo horario: acepta solo una grilla con las dimensiones guardadas', () => {
  const { g, id } = setup('form', { fields: [fields[0], grid] });
  const send = (c2, extra = {}) => g.script({ a: 'submit', m: id, values: { c1: 'Ana', c2 }, ...extra });
  assert.equal(send('ssp|nns').ok, true);
  assert.equal(g.files.get(id).sheets.Respuestas[1][2], 'ssp|nns');
  for (const bad of ['ssp', 'ssp|nn', 'ssp|nnss', 'ssp|nns|sss', 'ssx|nns', 'ssp,nns', 'ssp|nns\n=1+1', '|||']) {
    const r = send(bad);
    assert.equal(r.ok, false, bad);
    assert.equal(r.fields.c2, 'Marcá tu disponibilidad en la grilla.', bad);
  }
  // las dimensiones que mande el navegador no cuentan: valen las del campo guardado
  assert.equal(g.script({ a: 'submit', m: id, values: { c1: 'Ana', c2: 's' }, days: ['L'], periods: [{ name: '1' }], fields: [{ ...grid, days: ['L'], periods: [{}] }] }).ok, false);
  assert.equal(g.files.get(id).sheets.Respuestas.length, 2);
});

test('campo horario: obligatorio u opcional cuando llega vacío', () => {
  const req = setup('form', { fields: [fields[0], grid] });
  const empty = req.g.script({ a: 'submit', m: req.id, values: { c1: 'Ana', c2: '' } });
  assert.equal(empty.ok, false);
  assert.equal(empty.fields.c2, 'Este dato es obligatorio.');
  assert.equal(req.g.script({ a: 'submit', m: req.id, values: { c1: 'Ana' } }).fields.c2, 'Este dato es obligatorio.');
  const opt = setup('form', { fields: [fields[0], { ...grid, required: false }] });
  assert.equal(opt.g.script({ a: 'submit', m: opt.id, values: { c1: 'Ana' } }).ok, true);
  assert.equal(opt.g.files.get(opt.id).sheets.Respuestas[1][2], '');
  // un campo guardado sin días ni módulos no acepta ninguna grilla
  const broken = setup('form', { fields: [fields[0], { id: 'c2', label: 'D', type: 'horario', required: false }] });
  assert.equal(broken.g.script({ a: 'submit', m: broken.id, values: { c1: 'Ana', c2: 's' } }).ok, false);
});

test('horario publicado: solo devuelve archivos JSON marcados como compartidos', () => {
  const { g, id } = setup('form', { fields });
  const put = (content, extra = {}) => { const f = g.rest('POST', 'https://www.googleapis.com/drive/v3/files', { name: 'horario.json', mimeType: 'application/json' }); Object.assign(g.files.get(f.id), { content }, extra); return f.id; };
  const project = { schema: 1, shared: true, name: 'Liceo', teachers: [{ id: 't1', name: 'Ana' }] };
  const ok = g.script({ a: 'horario', f: put(JSON.stringify(project)) });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.project, project);
  const no = 'Este horario no está publicado.';
  const refused = [
    put(JSON.stringify({ ...project, shared: false })), put(JSON.stringify({ ...project, shared: 'true' })), put(JSON.stringify({ schema: 1, name: 'x' })),
    put(JSON.stringify({ ...project, schema: 2 })), put('no es json'), put('null'), put('[1]'), put(''),
    put(JSON.stringify(project), { trashed: true }), put(JSON.stringify(project), { size: 5 * 1024 * 1024 + 1 }),
    id, // una hoja de cálculo
    'noexiste1234567890', 'corto', 'con espacios 1234567890', 'x'.repeat(81), '', undefined, { a: 1 },
  ];
  for (const f of refused) assert.deepEqual(g.script({ a: 'horario', f }), { ok: false, error: no, fields: null, code: null }, String(f));
});
