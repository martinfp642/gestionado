const test = require('node:test');
const assert = require('node:assert');
const os = require('os'), fs = require('fs'), path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gst-'));
const L = require('../src/lib');
const { encrypt, decrypt } = require('../src/crypto');

test('la plantilla de inscripciones ofrece 192 turnos', () => {
  const s = L.turnosState({ id: 0, config: L.TEMPLATE_INSCRIPCIONES.config });
  assert.equal(s.total, 192);
  assert.equal(s.times.length, 24);
  assert.equal(s.times[0], '09:00');
  assert.equal(s.times.at(-1), '16:45');
});
test('valida campos obligatorios, correos y opciones', () => {
  const fields = L.sanitizeFields(JSON.stringify([
    { label: 'Nombre', type: 'text', required: true }, { label: 'Correo', type: 'email' },
    { label: 'Turno', type: 'radio', options: ['Mañana', 'Tarde'] }, { label: '', type: 'text' }]));
  assert.equal(fields.length, 3);
  const bad = L.validateAnswers(fields, { c2: 'no-es-correo', c3: 'Noche' });
  assert.deepEqual(Object.keys(bad.errors), ['c1', 'c2', 'c3']);
  const ok = L.validateAnswers(fields, { c1: ' Ana ', c2: 'ana@test.com', c3: 'Tarde' });
  assert.deepEqual(ok.errors, {});
  assert.deepEqual(ok.values, ['Ana', 'ana@test.com', 'Tarde']);
});
test('el cifrado detecta manipulación', () => {
  const c = encrypt('secreto', 'x');
  assert.equal(decrypt(c, 'x'), 'secreto');
  assert.equal(decrypt(c, 'otro'), null);
  assert.equal(decrypt(c.slice(0, -2) + 'AA', 'x'), null);
});
