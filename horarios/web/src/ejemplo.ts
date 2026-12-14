// Proyecto de ejemplo: un liceo chico para probar sin cargar datos.
import { emptyProject, PALETTE, syncCards, uid, type Lesson, type Project } from './modelo';

export function exampleProject(): Project {
  const p = emptyProject('Liceo de ejemplo');
  p.school = 'Liceo de ejemplo, Montevideo';
  // materia, sigla, horas por semana, tamaño de bloque, exigencia
  const plan: [string, string, number, number, number][] = [['Matemática', 'M', 5, 2, 2], ['Idioma Español', 'IE', 5, 2, 1], ['Inglés', 'I', 4, 2, 1], ['Biología', 'B', 3, 1, 1], ['Historia', 'H', 3, 1, 0], ['Geografía', 'G', 3, 1, 0],
    ['Cs. Físico Química', 'CFQ', 3, 1, 2], ['Educación Física', 'EF', 3, 1, 0], ['Comunicación Visual', 'CV', 2, 2, 0], ['Educación Musical', 'EM', 2, 2, 0], ['Ciencias de la Computación', 'CdlC', 2, 2, 0], ['Espacio de Valores', 'EdV', 1, 1, 0]];
  p.subjects = plan.map(([name, short, , , difficulty], i) => ({ id: uid('s'), name, short, color: PALETTE[i % PALETTE.length], difficulty }));
  const names = ['Acosta, Laura', 'Benítez, Diego', 'Cabrera, Inés', 'Duarte, Pablo', 'Echeverría, Ana', 'Fagúndez, Bruno', 'Giménez, Carla', 'Hernández, Luis', 'Ibarra, Sofía', 'Juárez, Mateo', 'Korzeniak, Elena', 'Lemos, Andrés',
    'Méndez, Paula', 'Núñez, Tomás', 'Olivera, Lucía', 'Pintos, Javier', 'Quintana, Rosa', 'Rocha, Emilio', 'Silveira, Noelia', 'Techera, Hugo', 'Umpiérrez, Clara', 'Varela, Simón', 'Zunino, Marta', 'Arrieta, Joaquín'];
  p.classes = ['7°1', '7°2', '8°1', '8°2', '9°1', '9°2'].map((name) => ({ id: uid('k'), name, short: name, off: [], divisions: [{ id: uid('d'), groups: [{ id: uid('g'), name: 'Grupo 1' }, { id: uid('g'), name: 'Grupo 2' }] }] }));
  p.rooms = [...p.classes.map((k) => ({ id: uid('r'), name: 'Salón ' + k.name, short: k.name })), { id: uid('r'), name: 'Laboratorio', short: 'Lab' }, { id: uid('r'), name: 'Informática', short: 'Inf' }, { id: uid('r'), name: 'Gimnasio', short: 'Gim' }];
  const special: Record<string, number> = { CFQ: p.classes.length, CdlC: p.classes.length + 1, EF: p.classes.length + 2 };
  const hours: number[] = [], pool: number[][] = plan.map(() => []);
  const teacher = (s: number, h: number) => {
    let t = pool[s].find((x) => hours[x] + h <= 22);
    if (t == null) { t = p.teachers.length; const name = names[t % names.length]; p.teachers.push({ id: uid('t'), name, short: name.split(',')[0], off: [], avoid: [], maxConsec: 6 }); hours.push(0); pool[s].push(t); }
    hours[t] += h; return p.teachers[t].id;
  };
  p.classes.forEach((k, c) => plan.forEach(([, short, h, block], s) => {
    const rooms = [p.rooms[special[short] ?? c].id];
    const make = (groups: string[]) => {
      const base: Omit<Lesson, 'id' | 'count' | 'duration'> = { subject: p.subjects[s].id, teachers: [teacher(s, h)], classes: [k.id], groups, rooms };
      const doubles = block === 2 ? Math.floor(h / 2) - (h % 2 === 0 && h > 2 ? 1 : 0) : 0, singles = h - doubles * 2;
      if (doubles) p.lessons.push({ ...base, id: uid('l'), count: doubles, duration: 2 });
      if (singles) p.lessons.push({ ...base, id: uid('l'), count: singles, duration: 1 });
    };
    // Inglés se da en dos grupos a la vez, con dos docentes
    if (short === 'I') k.divisions[0].groups.forEach((g) => make([g.id])); else make([]);
  }));
  // un docente no viene los viernes y otro prefiere no entrar a primera
  const n = p.periods.length;
  p.teachers[1].off = p.periods.map((_, q) => 4 * n + q);
  p.teachers[4].avoid = p.days.map((_, d) => d * n);
  return syncCards(p);
}
