import { describe, expect, it } from 'vitest';
import { emptyProject, syncCards, validateProject, type Project } from './modelo';
import { exampleProject } from './ejemplo';
import { exportCsv, exportIcal, importCsv, importFet } from './formatos';

const act = (id: number, teacher: string, subject: string, students: string, duration = 1, active = true) =>
  `<Activity><Teacher>${teacher}</Teacher><Subject>${subject}</Subject><Students>${students}</Students><Duration>${duration}</Duration><Total_Duration>${duration}</Total_Duration><Id>${id}</Id><Activity_Group_Id>0</Activity_Group_Id><Active>${active}</Active><Comments></Comments></Activity>`;
const FET = `<?xml version="1.0" encoding="UTF-8"?>
<fet version="6.9.0">
<Institution_Name>Liceo de prueba</Institution_Name>
<Days_List><Number_of_Days>2</Number_of_Days><Day><Name>Lunes</Name></Day><Day><Name>Martes</Name></Day></Days_List>
<Hours_List><Number_of_Hours>3</Number_of_Hours><Hour><Name>1</Name></Hour><Hour><Name>2</Name></Hour><Hour><Name>3</Name></Hour></Hours_List>
<Subjects_List><Subject><Name>Matemática</Name><Comments></Comments></Subject><Subject><Name>Inglés</Name></Subject></Subjects_List>
<Teachers_List><Teacher><Name>Acosta, Laura</Name><Target_Number_of_Hours>0</Target_Number_of_Hours></Teacher><Teacher><Name>Benítez, Diego</Name></Teacher></Teachers_List>
<Students_List>
<Year><Name>7A</Name><Number_of_Students>30</Number_of_Students>
  <Group><Name>7A G1</Name><Number_of_Students>15</Number_of_Students><Subgroup><Name>7A G1 a</Name><Number_of_Students>7</Number_of_Students></Subgroup></Group>
  <Group><Name>7A G2</Name><Number_of_Students>15</Number_of_Students></Group>
</Year>
<Year><Name>7B</Name><Number_of_Students>28</Number_of_Students></Year>
</Students_List>
<Activities_List>
${act(1, 'Acosta, Laura', 'Matemática', '7A', 2)}
${act(2, 'Acosta, Laura', 'Matemática', '7A', 2)}
${act(3, 'Acosta, Laura', 'Inglés', '7A G1')}
${act(4, 'Benítez, Diego', 'Inglés', '7A G2')}
${act(5, 'Benítez, Diego', 'Inglés', '7A G1 a')}
${act(6, 'Benítez, Diego', 'Matemática', '7B', 1, false)}
</Activities_List>
<Buildings_List></Buildings_List>
<Rooms_List><Room><Name>Laboratorio</Name><Building></Building><Capacity>30</Capacity></Room><Room><Name>Salón 1</Name></Room></Rooms_List>
<Time_Constraints_List>
<ConstraintBasicCompulsoryTime><Weight_Percentage>100</Weight_Percentage><Active>true</Active></ConstraintBasicCompulsoryTime>
<ConstraintBreakTimes><Weight_Percentage>100</Weight_Percentage><Number_of_Break_Times>1</Number_of_Break_Times><Break_Time><Day>Lunes</Day><Hour>3</Hour></Break_Time></ConstraintBreakTimes>
<ConstraintTeacherNotAvailableTimes><Weight_Percentage>100</Weight_Percentage><Teacher>Acosta, Laura</Teacher><Number_of_Not_Available_Times>2</Number_of_Not_Available_Times>
  <Not_Available_Time><Day>Martes</Day><Hour>3</Hour></Not_Available_Time><Not_Available_Time><Day>Lunes</Day><Hour>1</Hour></Not_Available_Time><Active>true</Active></ConstraintTeacherNotAvailableTimes>
<ConstraintStudentsSetNotAvailableTimes><Weight_Percentage>100</Weight_Percentage><Students>7B</Students><Number_of_Not_Available_Times>1</Number_of_Not_Available_Times>
  <Not_Available_Time><Day>Martes</Day><Hour>1</Hour></Not_Available_Time></ConstraintStudentsSetNotAvailableTimes>
<ConstraintActivityPreferredStartingTime><Weight_Percentage>100</Weight_Percentage><Activity_Id>2</Activity_Id><Preferred_Day>Martes</Preferred_Day><Preferred_Hour>2</Preferred_Hour><Permanently_Locked>true</Permanently_Locked><Active>true</Active></ConstraintActivityPreferredStartingTime>
<ConstraintTeacherMaxDaysPerWeek><Weight_Percentage>100</Weight_Percentage><Teacher_Name>Acosta, Laura</Teacher_Name><Max_Days_Per_Week>1</Max_Days_Per_Week></ConstraintTeacherMaxDaysPerWeek>
</Time_Constraints_List>
<Space_Constraints_List>
<ConstraintBasicCompulsorySpace><Weight_Percentage>100</Weight_Percentage></ConstraintBasicCompulsorySpace>
<ConstraintActivityPreferredRoom><Weight_Percentage>100</Weight_Percentage><Activity_Id>2</Activity_Id><Room>Salón 1</Room><Permanently_Locked>true</Permanently_Locked></ConstraintActivityPreferredRoom>
<ConstraintSubjectPreferredRooms><Weight_Percentage>100</Weight_Percentage><Subject>Inglés</Subject><Number_of_Preferred_Rooms>1</Number_of_Preferred_Rooms><Preferred_Room>Laboratorio</Preferred_Room></ConstraintSubjectPreferredRooms>
</Space_Constraints_List>
</fet>`;

describe('importFet', () => {
  const { project: p, notes } = importFet(FET);
  const id = (list: { id: string; name: string }[], name: string) => list.find((x) => x.name === name)!.id;
  it('lee días, horas, materias, docentes, salones y años', () => {
    expect(p.school).toBe('Liceo de prueba');
    expect(p.days.map((d) => d.name)).toEqual(['Lunes', 'Martes']);
    expect(p.periods).toEqual([1, 2, 3].map((x) => ({ name: String(x), start: '', end: '' })));
    expect([p.subjects.length, p.teachers.length, p.rooms.length, p.classes.length]).toEqual([2, 2, 2, 2]);
    expect(() => validateProject(JSON.parse(JSON.stringify(p)))).not.toThrow();
  });
  it('un año dividido queda como una clase con una división', () => {
    const k = p.classes[0];
    expect(k.divisions.length).toBe(1);
    expect(k.divisions[0].groups.map((g) => g.name)).toEqual(['7A G1', '7A G2']);
    expect(p.classes[1].divisions).toEqual([]);
  });
  it('agrupa las actividades iguales en lecciones y manda los subgrupos a su grupo', () => {
    expect(p.lessons.length).toBe(4);
    const mat = p.lessons.find((l) => l.subject === id(p.subjects, 'Matemática'))!;
    expect([mat.count, mat.duration, mat.groups.length]).toEqual([2, 2, 0]);
    expect(mat.classes).toEqual([p.classes[0].id]);
    const g1 = p.classes[0].divisions[0].groups[0].id, ing = p.lessons.filter((l) => l.groups.includes(g1));
    expect(ing.length).toBe(2);
    expect(ing.map((l) => l.teachers[0]).sort()).toEqual([p.teachers[0].id, p.teachers[1].id].sort());
    expect(p.cards.length).toBe(5);
  });
  it('fija la actividad bloqueada y carga las indisponibilidades', () => {
    const fixed = p.cards.filter((c) => c.fixed);
    expect(fixed.length).toBe(1);
    expect(fixed[0].slot).toBe(1 * 3 + 1);
    expect(fixed[0].room).toBe(id(p.rooms, 'Salón 1'));
    expect(p.cards.filter((c) => c.slot != null).length).toBe(1);
    expect(p.teachers[0].off).toEqual([0, 5]);
    expect(p.teachers[1].off).toEqual([]);
    expect(p.classes[1].off).toEqual([3]);
  });
  it('asigna salones por actividad y por materia', () => {
    const mat = p.lessons.find((l) => l.subject === id(p.subjects, 'Matemática'))!;
    expect(mat.rooms).toEqual([id(p.rooms, 'Salón 1')]);
    for (const l of p.lessons.filter((x) => x.subject === id(p.subjects, 'Inglés'))) expect(l.rooms).toEqual([id(p.rooms, 'Laboratorio')]);
  });
  it('cuenta lo que hizo y lo que ignoró', () => {
    const all = notes.join('\n');
    expect(all).toContain('2 grupos, 2 docentes, 2 materias, 2 salones y 4 lecciones');
    expect(all).toContain('1 actividades inactivas');
    expect(all).toContain('Se ignoraron 1 restricciones');
    expect(all).toContain('TeacherMaxDaysPerWeek');
    expect(all).not.toContain('BreakTimes');
  });
  it('rechaza lo que no es de FET', () => {
    expect(() => importFet('<timetable/>')).toThrow(/FET/);
    expect(() => importFet('esto no es xml')).toThrow(/FET/);
  });
});

describe('importCsv', () => {
  it('lee una planilla con punto y coma, comillas y títulos con o sin tilde', () => {
    const base = exampleProject(), mat = base.subjects.find((s) => s.name === 'Matemática')!;
    const text = '﻿MATERIA;Docente;Grupo;Veces;Modulos;Salón\r\n'
      + 'matematica;"Acosta, Laura";7°1;3;2;\r\n'
      + '"Taller; de ""Robótica""";Pérez, Ana + Acosta, Laura;7°1 / 10°1;;;Laboratorio/Taller\r\n'
      + ';;;;;\r\n;Nadie;7°1;;;\r\n';
    const { project: p, notes } = importCsv(text, base);
    expect(p).not.toBe(base);
    expect(base.lessons.length + 2).toBe(p.lessons.length);
    expect(p.subjects.length).toBe(base.subjects.length + 1);
    const [a, b] = p.lessons.slice(-2);
    expect(a).toMatchObject({ subject: mat.id, teachers: [base.teachers.find((t) => t.name === 'Acosta, Laura')!.id], classes: [base.classes[0].id], count: 3, duration: 2, rooms: [], groups: [] });
    const taller = p.subjects[p.subjects.length - 1];
    expect(taller).toMatchObject({ name: 'Taller; de "Robótica"', short: 'TR', color: expect.stringMatching(/^#[0-9a-f]{6}$/) });
    expect(b).toMatchObject({ subject: taller.id, count: 1, duration: 1 });
    expect(b.teachers.length).toBe(2);
    expect(p.teachers[p.teachers.length - 1]).toMatchObject({ name: 'Pérez, Ana', short: 'Pérez' });
    expect(b.classes).toEqual([base.classes[0].id, p.classes[p.classes.length - 1].id]);
    expect(p.classes[p.classes.length - 1].name).toBe('10°1');
    expect(b.rooms.map((r) => p.rooms.find((x) => x.id === r)!.name)).toEqual(['Laboratorio', 'Taller']);
    expect(p.rooms.length).toBe(base.rooms.length + 1);
    expect(p.cards.length).toBe(base.cards.length + 4);
    expect(notes.join(' ')).toContain('2 lecciones agregadas');
    expect(notes.join(' ')).toContain('1 filas sin materia');
    expect(() => validateProject(JSON.parse(JSON.stringify(p)))).not.toThrow();
  });
  it('detecta comas y tabuladores, y acepta «Duración»', () => {
    const a = importCsv('Materia,Grupo,Duración\nHistoria,1A,2\n', emptyProject('x')).project;
    expect(a.lessons[0]).toMatchObject({ duration: 2, count: 1, teachers: [] });
    expect(a.subjects[0]).toMatchObject({ name: 'Historia', short: 'His' });
    const b = importCsv('Grupo\tMateria\tDocente\n1A\tHistoria\tRocha\n1B\tHistoria\tRocha\n', emptyProject('x')).project;
    expect([b.lessons.length, b.subjects.length, b.teachers.length, b.classes.length]).toEqual([2, 1, 1, 2]);
  });
  it('exige las columnas Materia y Grupo', () => {
    expect(() => importCsv('Docente;Grupo\nA;B\n', emptyProject('x'))).toThrow(/Materia/);
    expect(() => importCsv('Materia;Docente\nA;B\n', emptyProject('x'))).toThrow(/Grupo/);
    expect(() => importCsv('', emptyProject('x'))).toThrow();
  });
});

/** Un proyecto mínimo: 1°A con Matemática (bloque de 2, martes desde el 2.º módulo) e Inglés en dos grupos a la vez. */
function mini(): Project {
  const p = emptyProject('Mini'), n = p.periods.length;
  p.subjects = [{ id: 's1', name: 'Matemática', short: '=M', color: '#00c000', difficulty: 0 }, { id: 's2', name: 'Inglés, avanzado', short: 'I', color: '#00b0f0', difficulty: 0 }];
  p.teachers = [{ id: 't1', name: 'Acosta, Laura', short: 'Acosta', off: [], avoid: [], maxConsec: 0 }, { id: 't2', name: 'Benítez', short: 'Ben', off: [], avoid: [], maxConsec: 0 }];
  p.classes = [{ id: 'k1', name: '1°A', short: '1A', off: [], divisions: [{ id: 'd1', groups: [{ id: 'g1', name: 'G1' }, { id: 'g2', name: 'G2' }] }] }];
  p.rooms = [{ id: 'r1', name: 'Salón 1; planta baja', short: 'S1' }];
  p.lessons = [{ id: 'l1', subject: 's1', teachers: ['t1'], classes: ['k1'], groups: [], count: 2, duration: 2, rooms: ['r1'] },
    { id: 'l2', subject: 's2', teachers: ['t1'], classes: ['k1'], groups: ['g1'], count: 1, duration: 1, rooms: [] }, { id: 'l3', subject: 's2', teachers: ['t2'], classes: ['k1'], groups: ['g2'], count: 1, duration: 1, rooms: [] }];
  p.cards = [{ id: 'c1', lesson: 'l1', slot: 1 * n + 1, room: 'r1', fixed: false }, { id: 'c2', lesson: 'l1', slot: null, room: null, fixed: false },
    { id: 'c3', lesson: 'l2', slot: 0, room: null, fixed: false }, { id: 'c4', lesson: 'l3', slot: 0, room: null, fixed: false }];
  return syncCards(p);
}

describe('exportCsv', () => {
  it('arma una grilla por clase, con BOM, punto y coma y CRLF', () => {
    const p = mini(), csv = exportCsv(p, 'clase');
    expect(csv.startsWith('﻿')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('1°A');
    expect(lines[1].split(';').slice(0, 3)).toEqual(['', '1 (7:45-8:25)', '2 (8:25-9:05)']);
    expect(lines.length).toBe(2 + p.days.length + 1);
    expect(lines[2].split(';').slice(0, 3)).toEqual(['Lunes', 'I · Acosta / I · Ben', '']);
    // el bloque de dos módulos ocupa dos celdas, y la sigla que empieza con «=» queda neutralizada
    expect(lines[3].split(';').slice(0, 5)).toEqual(['Martes', '', "'=M · Acosta", "'=M · Acosta", '']);
    expect(csv).not.toMatch(/(^|;|\n)[=+\-@]/);
  });
  it('arma una grilla por docente con las siglas de los grupos', () => {
    const p = mini(); p.teachers[1].name = '+Benítez; "B"';
    const lines = exportCsv(p, 'docente').slice(1).split('\r\n'), n = 2 + p.days.length + 1;
    expect(lines[0]).toBe('Acosta, Laura');
    expect(lines[2].split(';')[1]).toBe('I · 1A');
    expect(lines[n - 1]).toBe('');
    expect(lines[n]).toBe('"\'+Benítez; ""B"""');
    expect(lines[n + 2].split(';')[1]).toBe('I · 1A');
  });
  it('exporta el ejemplo sin tarjetas ubicadas', () => {
    const p = exampleProject(), csv = exportCsv(p, 'clase');
    expect(csv.split('\r\n').filter((l) => l.startsWith('Lunes')).length).toBe(p.classes.length);
  });
});

describe('exportIcal', () => {
  const unfold = (s: string) => s.replace(/\r\n /g, '').split('\r\n');
  it('genera una cita semanal por tarjeta ubicada', () => {
    const ics = exportIcal(mini(), 'clase', 'k1', '2027-03-01', '2027-12-10'), lines = unfold(ics);
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('VERSION:2.0');
    expect(lines[lines.length - 2]).toBe('END:VCALENDAR');
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(lines.filter((l) => l === 'BEGIN:VEVENT').length).toBe(3);
    expect(lines.filter((l) => l === 'END:VEVENT').length).toBe(3);
    // martes 2 de marzo, del 2.º al 3.er módulo
    expect(lines).toContain('DTSTART:20270302T082500');
    expect(lines).toContain('DTEND:20270302T095000');
    expect(lines).toContain('DTSTART:20270301T074500');
    expect(lines.filter((l) => l === 'RRULE:FREQ=WEEKLY;UNTIL=20271210T235959').length).toBe(3);
    expect(lines).toContain('SUMMARY:Matemática · Acosta\\, Laura');
    expect(lines).toContain('LOCATION:Salón 1\\; planta baja');
    expect(lines).toContain('UID:c1-clase-k1@horarios.gestionado');
    expect(lines.filter((l) => l.startsWith('DTSTAMP:')).every((l) => /^DTSTAMP:\d{8}T\d{6}Z$/.test(l))).toBe(true);
  });
  it('para un docente pone la clase y saltea los módulos sin hora', () => {
    const p = mini(), lines = unfold(exportIcal(p, 'docente', 't1', '2027-03-01', '2027-12-10'));
    expect(lines.filter((l) => l === 'BEGIN:VEVENT').length).toBe(2);
    expect(lines).toContain('SUMMARY:Inglés\\, avanzado · 1A\\, G1');
    p.periods[0].start = ''; p.periods[2].end = 'mediodía';
    expect(exportIcal(p, 'docente', 't1', '2027-03-01', '2027-12-10')).not.toContain('BEGIN:VEVENT');
    expect(exportIcal(p, 'docente', 'no-existe', '2027-03-01', '2027-12-10')).toContain('END:VCALENDAR');
  });
  it('pliega las líneas a 75 octetos y pasa de mes', () => {
    const p = mini(), n = p.periods.length; p.subjects[0].name = 'Matemática aplicada a la administración y a la economía — ñandú '.repeat(3).trim();
    p.cards[1] = { ...p.cards[1], slot: 4 * n };
    const ics = exportIcal(p, 'clase', 'k1', '2027-03-29', '2027-12-10'), bytes = (s: string) => new TextEncoder().encode(s).length;
    for (const l of ics.split('\r\n')) expect(bytes(l)).toBeLessThanOrEqual(75);
    expect(unfold(ics)).toContain(`SUMMARY:${p.subjects[0].name} · Acosta\\, Laura`);
    expect(ics).toContain('DTSTART:20270402T074500');
  });
  it('rechaza fechas mal escritas', () => {
    expect(() => exportIcal(mini(), 'clase', 'k1', '1/3/2027', '2027-12-10')).toThrow(/AAAA-MM-DD/);
  });
});
