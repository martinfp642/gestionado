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

// El caso de referencia: cada docente viene solo en las horas que tuvo en el año y cumple su carga por nivel
// (3 h de mañana y 3 h de tarde); quien tiene varios APE no los tiene a la vez.
function reference() {
  const s = M.empty(); s.from = '2027-02-01'; s.to = '2027-02-05'; s.maxDay = 0;
  const T = (id, on) => { const off = {}; for (const w of [1, 2, 3, 4, 5]) for (let b = 0; b < 5; b++) if (!on.includes(w + '-' + b)) off[w + '-' + b] = true; s.teachers.push({ id, name: 'Docente ' + id, off, offDates: [] }); };
  T('bio', ['1-0', '1-1', '3-0', '2-3', '2-4', '4-3']); T('ing', ['1-1', '1-2', '3-1', '3-2', '4-0']); T('fis', ['1-2', '3-1', '5-0']);
  const A = (id, subject, level, teacher, meetings, shift) => s.apes.push({ id, subject, level, teacher, meetings, weekly: true, shift, challenge: false });
  A('b5', 'Biología', '5°', 'bio', 3, 'm'); A('b2', 'Biología', '2°', 'bio', 3, 't'); A('i5', 'Inglés', '5°', 'ing', 3, ''); A('f5', 'Física', '5°', 'fis', 2, '');
  s.students = [['j', ['b5', 'i5', 'f5']], ['a', ['b5']], ['c', ['b5', 'i5']], ['d', ['i5', 'f5']], ['f', ['b2']]].map(([id, apes]) => ({ id, name: 'Estudiante ' + id, group: '', apes }));
  return s;
}
test('caso de referencia: horas por semana en el horario del año, sin superponer a quien tiene varios APE', () => {
  const s = reference(), load = M.teacherLoad(s, 'bio');
  assert.deepEqual(load, { have: { m: 3, t: 3 }, need: { m: 3, t: 3, x: 0 }, ok: true });
  assert.equal(M.events(s).length, 11);
  for (const seed of [1, 2, 3]) {
    const r = M.generate(s, { seed, tries: 80, ms: 3000 }); assert.deepEqual(r.missing, [], 'semilla ' + seed);
    const t = Object.assign({}, s, { place: r.place }); assert.deepEqual(M.check(t), {});
    const slots = (ape) => Object.keys(r.place).filter((k) => k.startsWith(ape + '@')).map((k) => M.weekday(r.place[k].date) + '-' + r.place[k].block).sort();
    assert.deepEqual(slots('b5'), ['1-0', '1-1', '3-0']); assert.deepEqual(slots('b2'), ['2-3', '2-4', '4-3']); // toda su carga, en sus horas
    const mine = M.card(t, { student: 'j' }).map((c) => c.date + '|' + c.block); assert.equal(mine.length, 8); assert.equal(new Set(mine).size, 8);
    for (const c of M.card(t, { teacher: 'ing' })) assert.ok(M.teacherFree(s.teachers[1], c.date, c.block));
  }
  // dos semanas: la carga se repite cada semana
  s.to = '2027-02-12'; assert.equal(M.events(s).length, 22); const r2 = M.generate(s, { seed: 4, tries: 80 }); assert.deepEqual(r2.missing, []);
  assert.ok(Object.keys(r2.place).every((k) => !k.includes('@') || M.monday(r2.place[k].date) === k.split('@')[1].split('#')[0]));
});
test('caso de referencia: si un docente pide más horas de las que tiene, se avisa por qué', () => {
  const s = reference(); s.teachers[2].off['5-0'] = true; // Física se queda con dos horas que chocan con Inglés o Biología
  s.teachers[1].off['4-0'] = true;
  assert.equal(M.teacherLoad(s, 'fis').ok, true); s.apes[3].meetings = 3; assert.equal(M.teacherLoad(s, 'fis').ok, false); s.apes[3].meetings = 2;
  const r = M.generate(s, { seed: 1, tries: 80 }); assert.ok(r.missing.length >= 1); s.place = r.place; assert.deepEqual(M.check(s), {});
  const w = M.why(s, r.missing[0]); assert.ok(w.reasons.length); assert.match(w.reasons.join(' '), /Estudiante|estudiantes/);
  assert.match(M.reasons(s, 'b5@2027-02-01#0', '2027-02-02', 3).join(' '), /es de la mañana/);
  const c = M.clean(JSON.parse(JSON.stringify(s))); assert.equal(c.apes[0].weekly, true); assert.equal(c.apes[0].shift, 'm'); assert.equal(Object.keys(c.place).length, Object.keys(s.place).length);
});
