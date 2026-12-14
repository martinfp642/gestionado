// Calendario de APE: días, coincidencias y armado.
const test = require('node:test'), assert = require('node:assert');
const M = require('../secretaria/ape/motor.js');

function base() {
  const s = M.empty(); s.from = '2027-02-01'; s.to = '2027-02-12'; s.skip = ['2027-02-08', '2027-02-09']; s.extra = ['2027-02-13'];
  return s;
}
test('días: respeta la semana, los que se evitan y los agregados', () => {
  const d = M.dates(base());
  assert.equal(d.length, 9); assert.ok(!d.includes('2027-02-08')); assert.ok(!d.includes('2027-02-06')); assert.ok(d.includes('2027-02-13'));
});
test('importa la lista pegada y agrupa por materia y grado', () => {
  const s = base();
  const r = M.importList(s, 'Estudiante\tGrupo\tMateria\tDocente\nAna Sosa\t7°1\tMatemática\tPérez\nLuis Paz\t7°2\tMatemática\tPérez\nAna Sosa\t7°1\tHistoria / Inglés\t\n\t7°1\tX\t', 'grado');
  assert.equal(s.students.length, 2); assert.equal(s.apes.length, 3); assert.equal(s.teachers.length, 1); assert.equal(r.added, 4); assert.equal(r.notes.length, 2);
  assert.equal(s.apes[0].level, '7°'); assert.equal(M.roster(s).get(s.apes[0].id).length, 2);
});
test('arma sin coincidencias, en orden y respetando docentes y fijados', () => {
  const s = base(); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const subjects = ['Matemática', 'Historia', 'Inglés', 'Biología', 'Física', 'Geografía', 'Idioma Español', 'Química'];
  s.teachers = subjects.slice(0, 5).map((n, i) => ({ id: 't' + i, name: 'Docente ' + i, off: i === 0 ? { '1-0': true, '1-1': true, '3-0': true } : {}, offDates: i === 1 ? ['2027-02-02'] : [] }));
  s.apes = []; for (const lv of ['7°', '8°', '9°']) subjects.forEach((sub, i) => s.apes.push({ id: 'a' + s.apes.length, subject: sub, level: lv, teacher: 't' + (i % 5), meetings: 2, challenge: true }));
  s.students = Array.from({ length: 45 }, (_, i) => { const lv = i % 3, n = 1 + Math.floor(rnd() * 4), mine = new Set(); while (mine.size < n) mine.add('a' + (lv * 8 + Math.floor(rnd() * 8))); return { id: 'e' + i, name: 'Estudiante ' + i, group: ['7°', '8°', '9°'][lv] + '1', apes: [...mine] }; });
  s.place = { 'a0#0': { date: '2027-02-03', block: 2, fixed: true } };
  const r = M.generate(s, { seed: 1, tries: 60, ms: 4000 });
  assert.deepEqual(r.missing, []); assert.equal(Object.keys(r.place).length, 72);
  assert.deepEqual(r.place['a0#0'], { date: '2027-02-03', block: 2, fixed: true });
  s.place = r.place; assert.deepEqual(M.check(s), {});
  for (const a of s.apes) { const d = [0, 1, 2].map((k) => s.place[a.id + '#' + k].date); assert.ok(d[0] < d[1] && d[1] < d[2], 'orden'); }
  for (const k of Object.keys(s.place)) if (k.startsWith('a0#') || k.startsWith('a5#')) { const p = s.place[k]; assert.ok(M.teacherFree(s.teachers[0], p.date, p.block)); }
  const c = M.card(s, { student: 'e0' }); assert.equal(c.length, s.students[0].apes.length * 3); assert.ok(c[0].date <= c[1].date);
  // una coincidencia hecha a mano se detecta
  const two = s.students.find((x) => x.apes.length > 1), [x, y] = two.apes; s.place[y + '#0'] = Object.assign({}, s.place[x + '#0'], { fixed: false });
  assert.ok(Object.keys(M.check(s)).length >= 2);
  assert.ok(M.reasons(s, y + '#0', s.place[x + '#0'].date, s.place[x + '#0'].block).some((t) => /a esa hora/.test(t)));
});
test('avisa lo que no entra y limpia archivos rotos', () => {
  const s = M.empty(); s.from = s.to = '2027-02-01'; s.blocks = [{ start: '08:00', end: '09:00' }];
  s.apes = [{ id: 'a', subject: 'M', level: '', teacher: '', meetings: 1, challenge: true }, { id: 'b', subject: 'H', level: '', teacher: '', meetings: 1, challenge: false }];
  s.students = [{ id: 'e', name: 'E', group: '', apes: ['a', 'b'] }];
  const r = M.generate(s, { seed: 2, tries: 20 }); assert.equal(Object.keys(r.place).length, 1); assert.equal(r.missing.length, 2);
  const c = M.clean({ apes: [{ id: 'a', teacher: 'no', meetings: 99 }], students: [{ id: 'e', apes: ['a', 'zz'] }], place: { 'a#0': { date: '2027-02-01', block: 0 }, 'zz#0': { date: 'x', block: 0 } }, skip: ['hola'] });
  assert.equal(c.apes[0].teacher, ''); assert.equal(c.apes[0].meetings, 10); assert.deepEqual(c.students[0].apes, ['a']); assert.deepEqual(Object.keys(c.place), ['a#0']); assert.deepEqual(c.skip, []);
});
