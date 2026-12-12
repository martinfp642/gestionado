const test = require('node:test');
const assert = require('node:assert');
const { createFake } = require('./fake-google');

// Arma un módulo como lo deja el panel: hoja con «_gestionado», compartida con el conector.
function setup(type, config, status = 'open') {
  const g = createFake();
  const root = g.rest('POST', 'https://www.googleapis.com/drive/v3/files', { name: 'Gestionado Archivos', mimeType: g.FOLDER }).id;
  const proj = g.rest('POST', 'https://www.googleapis.com/drive/v3/files', { name: 'Proyecto', mimeType: g.FOLDER, parents: [root] }).id;
  const add = (parents, shared = true) => {
    const id = g.rest('POST', 'https://www.googleapis.com/drive/v3/files', { name: 'M', mimeType: g.SHEET, parents }).id;
    const f = g.files.get(id);
    f.sheets = { Respuestas: [['encabezado']], 'Padrón': [['Correo'], ['ana@test.com'], ['Beto@Test.com']], _gestionado: [[JSON.stringify({ type, title: 'Prueba', status, config })]] };
    if (shared) g.rest('POST', `https://www.googleapis.com/drive/v3/files/${id}/permissions`, { type: 'user', role: 'writer', emailAddress: g.CONNECTOR });
    return id;
  };
  const setStatus = (id, s) => { const f = g.files.get(id), meta = JSON.parse(f.sheets._gestionado[0][0]); meta.status = s; f.sheets._gestionado[0][0] = JSON.stringify(meta); };
  return { g, id: add([proj]), outside: add([proj], false), setStatus };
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

test('solo opera sobre hojas que el organizador le compartió', () => {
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
  // cierre: se publican los totales y se borran las huellas de quienes votaron
  setStatus(id, 'closed');
  assert.deepEqual(g.script({ a: 'info', m: id }).results, { A: 1, 'Voto en blanco': 1 });
  assert.ok(![...g.props.keys()].some((k) => k.includes(':b:')));
  // reabrir no permite seguir votando
  setStatus(id, 'open');
  assert.equal(g.script({ a: 'voteCode', m: id, email: 'ana@test.com' }).ok, false);
});
