import { describe, expect, it } from 'vitest';
import { compile, syncCards, validateProject, applySolution } from './modelo';
import { exampleProject } from './ejemplo';
import { decodeXml, exportAsc, importAsc } from './asc';

describe('modelo', () => {
  it('compila el ejemplo: una actividad por tarjeta y subgrupos que no chocan entre sí', () => {
    const p = exampleProject(), c = compile(p);
    expect(c.problem.activities.length).toBe(p.cards.length);
    expect(c.problem.atoms).toBe(p.classes.length * 2);
    const split = p.lessons.filter((l) => l.groups.length === 1 && l.classes[0] === p.classes[0].id);
    expect(split.length).toBeGreaterThan(1);
    const atoms = (lessonId: string) => c.problem.activities[c.cards.indexOf(p.cards.find((x) => x.lesson === lessonId)!.id)].atoms;
    const a = split.find((l) => l.groups[0] === p.classes[0].divisions[0].groups[0].id)!, b = split.find((l) => l.groups[0] === p.classes[0].divisions[0].groups[1].id)!;
    expect(atoms(a.id).filter((x) => atoms(b.id).includes(x))).toEqual([]);
    const whole = p.lessons.find((l) => !l.groups.length && l.classes[0] === p.classes[0].id)!;
    expect(atoms(whole.id).length).toBe(2);
  });
  it('ajusta las tarjetas a las lecciones conservando las ubicadas', () => {
    let p = exampleProject(); const l = p.lessons[0];
    p = { ...p, cards: p.cards.map((c, i) => (c.lesson === l.id && i === p.cards.findIndex((x) => x.lesson === l.id) ? { ...c, slot: 3 } : c)) };
    const q = syncCards({ ...p, lessons: p.lessons.map((x) => (x.id === l.id ? { ...x, count: 1 } : x)) });
    expect(q.cards.filter((c) => c.lesson === l.id).map((c) => c.slot)).toEqual([3]);
  });
  it('rechaza archivos ajenos y limpia referencias rotas', () => {
    expect(() => validateProject({ hola: 1 })).toThrow();
    const p = exampleProject(), raw = JSON.parse(JSON.stringify(p)); raw.lessons[0].teachers = ['no-existe']; raw.cards[0].slot = 9999; raw.subjects[0].color = 'javascript:alert(1)';
    const q = validateProject(raw);
    expect(q.lessons[0].teachers).toEqual([]); expect(q.cards.every((c) => c.slot == null || c.slot < 50)).toBe(true); expect(q.subjects[0].color).toBe('#c0c0c0');
  });
});

describe('aSc Timetables XML', () => {
  it('exporta e importa sin perder datos ni ubicaciones', () => {
    let p = exampleProject(); const c = compile(p);
    // un horario cualquiera: cada tarjeta en un lugar distinto de la semana
    p = applySolution(p, c.cards, { start: c.cards.map((_, i) => i % 50), room: c.cards.map(() => 0) });
    const xml = exportAsc(p), back = importAsc(decodeXml(new TextEncoder().encode(xml).buffer as ArrayBuffer)).project;
    expect(back.classes.map((k) => k.name)).toEqual(p.classes.map((k) => k.name));
    expect(back.teachers.length).toBe(p.teachers.length); expect(back.subjects.length).toBe(p.subjects.length); expect(back.rooms.length).toBe(p.rooms.length);
    expect(back.lessons.length).toBe(p.lessons.length); expect(back.periods.length).toBe(10); expect(back.days.map((d) => d.name)).toEqual(p.days.map((d) => d.name));
    expect(back.noSpan).toEqual([1, 3, 5, 7]);
    expect(back.classes[0].divisions[0].groups.map((g) => g.name)).toEqual(['Grupo 1', 'Grupo 2']);
    const sig = (q: typeof p) => q.cards.map((x) => { const l = q.lessons.find((y) => y.id === x.lesson)!; return [q.subjects.find((s) => s.id === l.subject)!.short, l.duration, l.groups.length, x.slot].join(); }).sort();
    expect(sig(back)).toEqual(sig(p));
    expect(back.lessons.filter((l) => l.groups.length).length).toBe(p.lessons.filter((l) => l.groups.length).length);
  });
  it('lee un archivo escrito a mano con la forma de aSc', () => {
    const xml = `<?xml version="1.0" encoding="windows-1250"?><timetable ascttversion="2020.6.2" importtype="database" options="x" displayname="Liceo X">
      <periods><period name="1" short="1" period="1" starttime="7:45" endtime="8:25"/><period name="2" short="2" period="2" starttime="8:25" endtime="9:05"/><period name="3" short="3" period="3" starttime="9:20" endtime="10:00"/></periods>
      <daysdefs><daysdef id="A" name="Cualquiera" short="X" days="10000,01000,00100,00010,00001"/><daysdef id="B" name="Lunes" short="Lu" days="10000"/><daysdef id="C" name="Martes" short="Ma" days="01000"/></daysdefs>
      <subjects><subject id="S1" name="Matemática" short="M"/></subjects><teachers><teacher id="T1" firstname="Ana" lastname="Pérez" name="Pérez, Ana" short="AP"/></teachers>
      <classrooms><classroom id="R1" name="Salón 1" short="S1"/></classrooms><classes><class id="C1" name="7°1" short="7°1"/></classes>
      <groups><group id="G0" name="Entire class" classid="C1" entireclass="1" divisiontag="0"/><group id="G1" name="A" classid="C1" entireclass="0" divisiontag="1"/><group id="G2" name="B" classid="C1" entireclass="0" divisiontag="1"/></groups>
      <lessons><lesson id="L1" classids="C1" subjectid="S1" periodspercard="2" periodsperweek="4.0" teacherids="T1" classroomids="R1" groupids="G0"/><lesson id="L2" classids="C1" subjectid="S1" periodspercard="1" periodsperweek="1.0" teacherids="T1" classroomids="" groupids="G1"/></lessons>
      <cards><card lessonid="L1" classroomids="R1" period="1" weeks="1" terms="1" days="01000"/><card lessonid="L1" classroomids="R1" period="1" weeks="1" terms="1" days="10000"/></cards></timetable>`;
    const { project: p } = importAsc(xml);
    expect(p.school).toBe('Liceo X'); expect(p.days.length).toBe(5); expect(p.days[0].name).toBe('Lunes'); expect(p.periods.length).toBe(3); expect(p.noSpan).toEqual([1]);
    expect(p.lessons.map((l) => [l.count, l.duration, l.groups.length])).toEqual([[2, 2, 0], [1, 1, 1]]);
    expect(p.cards.filter((c) => c.slot != null).map((c) => c.slot).sort()).toEqual([0, 3]); expect(p.cards.length).toBe(3);
    expect(() => importAsc('<html></html>')).toThrow();
  });
  it('une las filas por módulo que escribe aSc para las clases dobles', () => {
    const xml = `<?xml version="1.0" encoding="windows-1252"?><timetable ascttversion="2027.7.1" importtype="database" displayname="aSc Timetables 2012 XML">
      <periods><period name="1" short="1" period="1" starttime="7:45" endtime="8:25"/><period name="2" short="2" period="2" starttime="8:25" endtime="9:05"/><period name="3" short="3" period="3" starttime="9:10" endtime="9:50"/><period name="4" short="4" period="4" starttime="9:50" endtime="10:30"/></periods>
      <daysdefs><daysdef id="B" name="Lunes" short="Lu" days="10000"/></daysdefs>
      <subjects><subject id="S1" name="Matemática" short="M"/></subjects><teachers><teacher id="T1" name="Pérez, Ana" short="AP"/></teachers><classes><class id="C1" name="7°1" short="7°1"/></classes>
      <lessons><lesson id="L1" classids="C1" subjectid="S1" periodspercard="2" periodsperweek="4.0" teacherids="T1"/><lesson id="L2" classids="C1" subjectid="S1" periodspercard="1" periodsperweek="2.0" teacherids="T1"/></lessons>
      <cards><card lessonid="L1" period="3" days="10000"/><card lessonid="L1" period="4" days="10000"/><card lessonid="L1" period="1" days="01000"/><card lessonid="L1" period="2" days="01000"/>
        <card lessonid="L2" period="4" days="00001"/><card lessonid="L2" period="1" days="00010"/></cards></timetable>`;
    const { project: p } = importAsc(xml);
    expect(p.school).toBe(''); expect(p.cards.length).toBe(4);
    expect(p.cards.map((c) => c.slot).sort((a, b) => a! - b!)).toEqual([2, 4, 12, 19]);
    const back = importAsc(exportAsc(p)).project;
    expect(back.cards.map((c) => c.slot).sort((a, b) => a! - b!)).toEqual([2, 4, 12, 19]);
  });
});
