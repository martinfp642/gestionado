use motor::gen::generate;
use motor::model::*;
use motor::solve::Solver;
use motor::state::{Ctx, State, NONE};

/// Comprueba desde cero que un horario no tiene choques ni rompe restricciones duras.
fn check_hard(p: &Problem, s: &Solution) {
    let slots = p.days * p.periods;
    let mut t = vec![false; p.teachers.len() * slots];
    let mut x = vec![false; p.atoms * slots];
    let mut r = vec![false; p.rooms * slots];
    for (a, act) in p.activities.iter().enumerate() {
        let st = s.start[a];
        if st == NONE { continue; }
        let st = st as usize;
        assert_eq!(st / p.periods, (st + act.duration - 1) / p.periods, "el bloque cruza de día");
        for q in st..st + act.duration {
            if q + 1 < st + act.duration { assert!(!p.no_span.contains(&(q % p.periods)), "el bloque cruza un recreo largo"); }
            for &te in &act.teachers { assert!(!p.teachers[te].off.contains(&q), "docente no disponible"); assert!(!std::mem::replace(&mut t[te * slots + q], true), "docente en dos lugares"); }
            for &at in &act.atoms { assert!(!std::mem::replace(&mut x[at * slots + q], true), "estudiantes en dos lugares"); }
            for &c in &act.classes { assert!(!p.classes[c].off.contains(&q), "clase no disponible"); }
            if !act.rooms.is_empty() { let ro = s.room[a]; assert!(ro >= 0 && act.rooms.contains(&(ro as usize)), "salón no permitido"); assert!(!std::mem::replace(&mut r[ro as usize * slots + q], true), "salón ocupado dos veces"); }
        }
        if let Some(f) = act.fixed { assert_eq!(st, f, "no respetó la fijación"); }
    }
}

#[test]
fn el_costo_incremental_coincide_con_el_recalculo_completo() {
    for seed in 1..6 {
        let mut s = Solver::new(generate(6, seed), seed, seed as u32).unwrap();
        s.step(1);
        for _ in 0..40 {
            s.step(250);
            assert_eq!(s.st.total, s.st.full_cost(&s.cx), "semilla {}", seed);
            check_hard(&s.cx.p, &s.st.solution());
        }
    }
}

#[test]
fn arma_un_centro_mediano_completo_y_sin_choques() {
    let p = generate(23, 7);
    let mut s = Solver::new(p.clone(), 7, 0).unwrap();
    s.step(1);
    for _ in 0..40 { if s.unplaced() == 0 { break; } s.step(5_000); }
    check_hard(&p, &s.best);
    assert_eq!(s.unplaced(), 0, "quedaron actividades sin ubicar");
    let first = s.best_cost;
    s.step(60_000);
    check_hard(&p, &s.best);
    assert!(s.best_cost < first, "la mejora no bajó el costo");
    assert_eq!(State::load(&s.cx, &s.best).total, s.best_cost);
}

#[test]
fn es_reproducible_con_la_misma_semilla() {
    let run = |seed| { let mut s = Solver::new(generate(8, 3), seed, 1).unwrap(); s.step(1); s.step(20_000); (s.best_cost, s.best.clone()) };
    assert_eq!(run(11), run(11));
    assert_ne!(run(11).1, run(12).1);
}

#[test]
fn respeta_las_fijaciones_y_las_no_disponibilidades() {
    let mut p = generate(6, 5);
    // se fijan dos clases donde quedaron en otra corrida: lugares válidos, pero distintos a los que elegiría sola
    let mut other = Solver::new(p.clone(), 99, 3).unwrap();
    other.step(1);
    other.step(20_000);
    let (f0, f40) = (other.best.start[0], other.best.start[40]);
    assert!(f0 >= 0 && f40 >= 0);
    p.activities[0].fixed = Some(f0 as usize);
    p.activities[40].fixed = Some(f40 as usize);
    let mut s = Solver::new(p.clone(), 1, 0).unwrap();
    s.step(1);
    s.step(30_000);
    check_hard(&p, &s.best);
    assert_eq!((s.best.start[0], s.best.start[40]), (f0, f40));
    assert_eq!(s.unplaced(), 0);
}

#[test]
fn informa_lo_que_no_entra_cuando_no_hay_solucion() {
    // un docente con 12 módulos de clase y solo 10 disponibles
    let mut p = Problem { days: 1, periods: 10, atoms: 2, rooms: 0, ..Default::default() };
    p.teachers.push(Teacher::default());
    p.classes.push(Class::default());
    p.classes.push(Class::default());
    for i in 0..12 { p.activities.push(Activity { teachers: vec![0], atoms: vec![i % 2], classes: vec![i % 2], duration: 1, group: i, ..Default::default() }); }
    let mut s = Solver::new(p.clone(), 1, 0).unwrap();
    s.step(1);
    s.step(5_000);
    check_hard(&p, &s.best);
    assert_eq!(s.unplaced(), 2);
    let st = State::load(&s.cx, &s.best);
    let rep = st.report(&s.cx);
    assert_eq!(rep.unplaced.len(), 2);
    let b = st.blockers(&s.cx, rep.unplaced[0]);
    assert_eq!(b.teachers, vec![(0, 10)]); // el docente está ocupado en los 10 lugares
}

#[test]
fn probar_un_movimiento_no_cambia_el_horario() {
    let p = generate(5, 9);
    let mut s = Solver::new(p, 2, 0).unwrap();
    s.step(1);
    s.step(5_000);
    let cx = Ctx::new(s.cx.p.clone()).unwrap();
    let mut st = State::load(&cx, &s.best);
    let before = (st.solution(), st.total);
    let pr = st.probe(&cx, 3);
    assert_eq!((st.solution(), st.total), before);
    let here = pr.iter().find(|x| x.slot as i32 == before.0.start[3]).unwrap();
    assert!(here.ok && here.delta == 0);
    assert!(pr.iter().any(|x| !x.ok));
}
