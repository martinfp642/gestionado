//! Benchmark reproducible: tiempo hasta el primer horario completo y costo a 10, 30 y 60 s.
use motor::gen::generate;
use motor::solve::Solver;
use std::time::Instant;

fn main() {
    let secs: Vec<u64> = std::env::args().nth(1).map(|s| s.split(',').filter_map(|x| x.parse().ok()).collect()).unwrap_or_else(|| vec![10, 30, 60]);
    println!("| centro | clases | docentes | actividades | completo en | {} | iter/s |", secs.iter().map(|s| format!("costo a {} s", s)).collect::<Vec<_>>().join(" | "));
    println!("|---|---|---|---|---|{}---|", secs.iter().map(|_| "---|").collect::<String>());
    for (name, classes) in [("chico", 8), ("mediano", 23), ("grande", 40)] {
        let p = generate(classes, 2026);
        let (nt, na) = (p.teachers.len(), p.activities.len());
        let mut s = Solver::new(p, 2026, 0).unwrap();
        let t = Instant::now();
        s.step(1);
        let mut complete = None;
        let mut marks = Vec::new();
        for &limit in &secs {
            while t.elapsed().as_secs_f64() < limit as f64 {
                s.step(2_000);
                if complete.is_none() && s.unplaced() == 0 { complete = Some(t.elapsed().as_secs_f64()); }
            }
            marks.push(format!("{}{}", s.best_cost, if s.unplaced() > 0 { format!(" ({} sin ubicar)", s.unplaced()) } else { String::new() }));
        }
        println!("| {} | {} | {} | {} | {} | {} | {:.0} |", name, classes, nt, na, complete.map_or("no".into(), |c| format!("{:.2} s", c)), marks.join(" | "), s.iters as f64 / t.elapsed().as_secs_f64());
    }
}
