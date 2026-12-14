//! Generador de centros de prueba realistas (chico, mediano, grande), con semilla.
use crate::model::*;
use crate::rng::Rng;

pub fn generate(classes: usize, seed: u64) -> Problem {
    let mut rng = Rng::new(seed);
    let (days, periods) = (5usize, 10usize);
    // materia: (horas semanales, tamaño de bloque preferido, dificultad, usa laboratorio, se divide en subgrupos)
    let plan: [(usize, usize, i64, bool, bool); 13] = [(5, 2, 2, false, false), (5, 2, 2, false, false), (4, 2, 1, false, true), (3, 1, 1, false, false), (3, 1, 1, false, false), (3, 1, 2, true, false),
        (3, 1, 0, false, false), (3, 1, 0, false, false), (2, 2, 0, false, false), (2, 2, 0, false, false), (2, 1, 0, false, false), (2, 2, 0, true, true), (2, 1, 0, false, false)];
    let labs = classes / 4 + 2;
    let mut p = Problem { days, periods, no_span: vec![1, 3, 5, 7], rooms: classes + labs, ..Default::default() };
    let mut load: Vec<Vec<usize>> = vec![Vec::new(); plan.len()]; // docentes por materia
    let mut hours: Vec<usize> = Vec::new();
    let mut group = 0;
    for c in 0..classes {
        // cada clase tiene dos mitades (una división); los átomos son las mitades
        let (h1, h2) = (p.atoms, p.atoms + 1);
        p.atoms += 2;
        p.atom_class.extend([c, c]);
        // turno: las clases no usan los dos últimos módulos, y algunas no tienen clase una tarde
        let mut off = Vec::new();
        if rng.below(4) == 0 {
            let d = rng.below(days);
            off.extend((7..periods).map(|q| d * periods + q));
        }
        p.classes.push(Class { off });
        for (s, &(h, block, diff, lab, split)) in plan.iter().enumerate() {
            let parts: Vec<Vec<usize>> = if split { vec![vec![h1], vec![h2]] } else { vec![vec![h1, h2]] };
            for atoms in parts {
                let t = match load[s].iter().copied().find(|&t| hours[t] + h <= 24 + (seed as usize + t) % 5) {
                    Some(t) => t,
                    None => {
                        let mut te = Teacher { max_consec: 6, ..Default::default() };
                        if rng.below(4) == 0 {
                            let d = rng.below(days);
                            te.off = (0..periods).map(|q| d * periods + q).collect();
                        }
                        if rng.below(3) == 0 {
                            te.avoid = (0..days).map(|d| d * periods).collect();
                        }
                        p.teachers.push(te);
                        hours.push(0);
                        load[s].push(p.teachers.len() - 1);
                        p.teachers.len() - 1
                    }
                };
                hours[t] += h;
                let rooms = if lab { (classes..classes + labs).collect() } else { vec![c] };
                let mut left = h;
                while left > 0 {
                    let d = if left >= block { block } else { 1 };
                    p.activities.push(Activity { teachers: vec![t], atoms: atoms.clone(), classes: vec![c], duration: d, rooms: rooms.clone(), fixed: None, group, difficulty: diff });
                    left -= d;
                }
                group += 1;
            }
        }
    }
    p
}
