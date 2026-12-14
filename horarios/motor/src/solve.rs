//! Resolvedor: construcción con desplazamientos al estilo FET y mejora por recocido simulado
//! con recalentamiento, movimientos de expulsión y reconstrucción de vecindarios grandes.
//! El horario en curso es siempre válido; lo que no entra queda «sin ubicar» y pesa en el costo.
use crate::model::*;
use crate::rng::Rng;
use crate::state::*;

/// Parámetros que cambian entre los trabajadores del portafolio.
#[derive(Clone, Copy)]
pub struct Params {
    pub t0: f64,
    pub cooling: f64,
    pub reheat_after: u64,
    pub lns_every: u64,
}

impl Params {
    pub fn variant(v: u32) -> Params {
        let t0 = [120.0, 400.0, 60.0, 900.0, 200.0, 30.0][(v % 6) as usize];
        let cooling = [0.999_97, 0.999_99, 0.999_95, 0.999_985][(v % 4) as usize];
        Params { t0, cooling, reheat_after: 60_000 + 20_000 * (v as u64 % 3), lns_every: 4_000 + 1_500 * (v as u64 % 4) }
    }
}

pub struct Solver {
    pub cx: Ctx,
    pub st: State,
    pub best: Solution,
    pub best_cost: i64,
    pub iters: u64,
    rng: Rng,
    par: Params,
    temp: f64,
    since_best: u64,
    built: bool,
    movable: Vec<usize>,
    evicted: Vec<u32>,
    journal: Vec<(usize, i32, i32)>,
    scratch: Vec<usize>,
    pending: Vec<usize>,
}

impl Solver {
    pub fn new(p: Problem, seed: u64, variant: u32) -> Result<Solver, String> {
        let cx = Ctx::new(p)?;
        let st = State::new(&cx);
        let na = cx.p.activities.len();
        let movable = (0..na).filter(|&a| cx.p.activities[a].fixed.is_none()).collect();
        let par = Params::variant(variant);
        Ok(Solver { best: st.solution(), best_cost: st.total, st, cx, iters: 0, rng: Rng::new(seed), par, temp: par.t0, since_best: 0, built: false, movable, evicted: vec![0; na], journal: Vec::new(), scratch: Vec::new(), pending: Vec::new() })
    }

    pub fn unplaced(&self) -> usize {
        self.best.start.iter().filter(|&&s| s == NONE).count()
    }

    /// Parte de un horario dado (por ejemplo, el mejor de otro trabajador o uno editado a mano).
    pub fn inject(&mut self, sol: &Solution) {
        self.st = State::load(&self.cx, sol);
        self.place_fixed();
        self.built = true;
        self.temp = self.par.t0 * 0.3;
        if self.st.total < self.best_cost {
            self.keep_best();
        }
    }

    fn keep_best(&mut self) {
        self.best_cost = self.st.total;
        self.best.start.copy_from_slice(&self.st.start);
        self.best.room.copy_from_slice(&self.st.room);
        self.since_best = 0;
    }

    // ---------- registro para deshacer ----------
    fn take(&mut self, a: usize) {
        if !self.journal.iter().any(|j| j.0 == a) {
            self.journal.push((a, self.st.start[a], self.st.room[a]));
        }
        self.st.unplace(&self.cx, a);
    }
    fn put(&mut self, a: usize, slot: usize, room: i32) {
        if !self.journal.iter().any(|j| j.0 == a) {
            self.journal.push((a, self.st.start[a], self.st.room[a]));
        }
        self.st.place(&self.cx, a, slot, room);
    }
    fn undo(&mut self) {
        for i in 0..self.journal.len() {
            let a = self.journal[i].0;
            self.st.unplace(&self.cx, a);
        }
        for i in 0..self.journal.len() {
            let (a, s, r) = self.journal[i];
            if s != NONE {
                self.st.place(&self.cx, a, s as usize, r);
            }
        }
        self.journal.clear();
    }

    // ---------- construcción ----------
    fn place_fixed(&mut self) {
        for a in 0..self.cx.p.activities.len() {
            if let Some(slot) = self.cx.p.activities[a].fixed {
                if self.st.start[a] != slot as i32 {
                    self.st.unplace(&self.cx, a);
                    if slot < self.cx.slots {
                        // una fijación manda: desplaza lo que haya
                        let mut room = NONE;
                        let mut out = Vec::new();
                        if self.st.conflicts(&self.cx, a, slot, &mut out, &mut room) && out.iter().all(|&b| self.cx.p.activities[b].fixed.is_none()) {
                            for b in out {
                                self.st.unplace(&self.cx, b);
                            }
                            self.st.place(&self.cx, a, slot, room);
                        }
                    }
                }
            }
        }
    }
    /// El mejor lugar libre para una actividad sin ubicar (menor costo; empates al azar).
    fn best_free(&mut self, a: usize) -> Option<(usize, i32)> {
        let mut best: Option<(i64, usize, i32)> = None;
        let off = self.rng.below(self.cx.slots);
        for k in 0..self.cx.slots {
            let slot = (k + off) % self.cx.slots;
            if let Some(room) = self.st.feasible(&self.cx, a, slot, k) {
                self.st.place(&self.cx, a, slot, room);
                let c = self.st.total;
                self.st.unplace(&self.cx, a);
                if best.map_or(true, |b| c < b.0) {
                    best = Some((c, slot, room));
                }
            }
        }
        best.map(|b| (b.1, b.2))
    }
    /// Ubica `a` desplazando a quienes molesten; elige el lugar que desplaza menos (y a los menos desplazados).
    fn eject(&mut self, a: usize, random: bool) -> bool {
        let mut out = std::mem::take(&mut self.scratch);
        let mut best: Option<(u64, usize)> = None;
        let off = self.rng.below(self.cx.slots);
        let mut room = NONE;
        for k in 0..self.cx.slots {
            let slot = (k + off) % self.cx.slots;
            if Some(slot as i32) == Some(self.st.start[a]) || !self.st.conflicts(&self.cx, a, slot, &mut out, &mut room) {
                continue;
            }
            if out.iter().any(|&b| self.cx.p.activities[b].fixed.is_some()) {
                continue;
            }
            let mut score: u64 = out.iter().map(|&b| 4 + self.evicted[b] as u64 * 3 + self.cx.p.activities[b].duration as u64).sum();
            if random {
                score = score * 8 + self.rng.below(24) as u64;
            }
            if best.map_or(true, |b| score < b.0) {
                best = Some((score, slot));
            }
        }
        let ok = if let Some((_, slot)) = best {
            self.st.conflicts(&self.cx, a, slot, &mut out, &mut room);
            for i in 0..out.len() {
                let b = out[i];
                self.evicted[b] = self.evicted[b].saturating_add(1);
                self.take(b);
                self.pending.push(b);
            }
            if self.st.start[a] != NONE {
                self.take(a);
            }
            self.put(a, slot, room);
            true
        } else {
            false
        };
        self.scratch = out;
        ok
    }
    fn construct(&mut self) {
        self.place_fixed();
        let mut order: Vec<usize> = self.movable.iter().copied().filter(|&a| self.st.start[a] == NONE).collect();
        // la más difícil primero: menos lugares posibles, más larga, más recursos
        let mut key: Vec<(usize, usize)> = vec![(0, 0); self.cx.p.activities.len()];
        for &a in &order {
            let free = (0..self.cx.slots).filter(|&s| self.st.allowed(&self.cx, a, s)).count();
            let act = &self.cx.p.activities[a];
            let load: usize = act.teachers.iter().map(|&t| self.cx.by_teacher[t].len()).max().unwrap_or(0) + act.classes.iter().map(|&c| self.cx.by_class[c].len()).max().unwrap_or(0);
            key[a] = (free * 4 / (act.duration * act.duration).max(1), 1000 - load.min(1000) - act.atoms.len().min(100));
        }
        self.rng.shuffle(&mut order);
        order.sort_by_key(|&a| key[a]);
        for &a in &order {
            if self.st.start[a] == NONE {
                if let Some((slot, room)) = self.best_free(a) {
                    self.st.place(&self.cx, a, slot, room);
                }
            }
        }
        // lo que no entró: desplazar y recolocar, con tope
        let mut budget = 30 * order.len() + 200;
        self.pending.clear();
        self.pending.extend(order.iter().copied().filter(|&a| self.st.start[a] == NONE));
        while let Some(a) = self.pending.pop() {
            if self.st.start[a] != NONE {
                continue;
            }
            if let Some((slot, room)) = self.best_free(a) {
                self.st.place(&self.cx, a, slot, room);
                continue;
            }
            if budget == 0 {
                break;
            }
            budget -= 1;
            self.eject(a, true);
            self.journal.clear();
        }
        self.pending.clear();
        self.journal.clear();
        self.built = true;
        self.keep_best();
    }

    // ---------- mejora ----------
    fn accept(&mut self, before: i64) -> bool {
        let delta = self.st.total - before;
        if delta <= 0 || self.rng.unit() < (-(delta as f64) / self.temp).exp() {
            self.journal.clear();
            true
        } else {
            self.undo();
            false
        }
    }
    fn settle_pending(&mut self) {
        while let Some(b) = self.pending.pop() {
            if self.st.start[b] == NONE {
                if let Some((slot, room)) = self.best_free(b) {
                    self.put(b, slot, room);
                }
            }
        }
    }
    fn move_one(&mut self) {
        let a = self.movable[self.rng.below(self.movable.len())];
        let slot = self.rng.below(self.cx.slots);
        if self.st.start[a] == slot as i32 {
            return;
        }
        let before = self.st.total;
        self.take(a);
        match self.st.feasible(&self.cx, a, slot, self.iters as usize) {
            Some(room) => {
                self.put(a, slot, room);
                self.accept(before);
            }
            None => self.undo(),
        }
    }
    fn swap_two(&mut self) {
        let a = self.movable[self.rng.below(self.movable.len())];
        // la otra: de la misma clase o del mismo docente, para que el cambio tenga sentido
        let act = &self.cx.p.activities[a];
        let pool = if !act.classes.is_empty() && self.rng.below(3) > 0 { &self.cx.by_class[act.classes[self.rng.below(act.classes.len())]] } else if !act.teachers.is_empty() { &self.cx.by_teacher[act.teachers[self.rng.below(act.teachers.len())]] } else { return };
        let b = pool[self.rng.below(pool.len())];
        let (sa, sb) = (self.st.start[a], self.st.start[b]);
        if a == b || sa == NONE || sb == NONE || self.cx.p.activities[b].fixed.is_some() {
            return;
        }
        let n = self.cx.p.periods as i32;
        // se intercambian los comienzos; con duraciones distintas, se acomodan dentro del mismo tramo
        let (da, db) = (self.cx.p.activities[a].duration as i32, self.cx.p.activities[b].duration as i32);
        let (na, nb) = if sa / n == sb / n && da != db { if sa < sb { (sb + db - da, sa) } else { (sb, sa + da - db) } } else { (sb, sa) };
        if na < 0 || nb < 0 {
            return;
        }
        let before = self.st.total;
        self.take(a);
        self.take(b);
        let k = self.iters as usize;
        if let Some(ra) = self.st.feasible(&self.cx, a, na as usize, k) {
            self.put(a, na as usize, ra);
            if let Some(rb) = self.st.feasible(&self.cx, b, nb as usize, k) {
                self.put(b, nb as usize, rb);
                self.accept(before);
                return;
            }
        }
        self.undo();
    }
    fn kick(&mut self, a: usize) {
        let before = self.st.total;
        self.pending.clear();
        if self.eject(a, true) {
            self.settle_pending();
            self.accept(before);
        } else {
            self.undo();
        }
        self.pending.clear();
    }
    /// Libera todo un docente, una clase o un día y lo vuelve a armar.
    fn rebuild(&mut self) {
        let before = self.st.total;
        let mut set = std::mem::take(&mut self.scratch);
        set.clear();
        match self.rng.below(3) {
            0 if !self.cx.by_class.is_empty() => set.extend_from_slice(&self.cx.by_class[self.rng.below(self.cx.by_class.len())]),
            1 if !self.cx.by_teacher.is_empty() => set.extend_from_slice(&self.cx.by_teacher[self.rng.below(self.cx.by_teacher.len())]),
            _ => {
                let (day, n) = (self.rng.below(self.cx.p.days) as i32, self.cx.p.periods as i32);
                let c = if self.cx.by_class.is_empty() { 0 } else { self.rng.below(self.cx.by_class.len()) };
                set.extend(self.movable.iter().copied().filter(|&a| self.st.start[a] != NONE && self.st.start[a] / n == day && (self.cx.p.activities[a].classes.contains(&c) || a % 3 == 0)));
            }
        }
        set.retain(|&a| self.cx.p.activities[a].fixed.is_none());
        self.rng.shuffle(&mut set);
        set.sort_by_key(|&a| std::cmp::Reverse(self.cx.p.activities[a].duration));
        for i in 0..set.len() {
            self.take(set[i]);
        }
        for i in 0..set.len() {
            if let Some((slot, room)) = self.best_free(set[i]) {
                self.put(set[i], slot, room);
            }
        }
        self.scratch = set;
        self.accept(before);
    }

    /// Avanza una cantidad de iteraciones. Devuelve true si mejoró el mejor horario.
    pub fn step(&mut self, iters: u64) -> bool {
        if !self.built {
            self.construct();
            return true;
        }
        if self.movable.is_empty() {
            return false;
        }
        let start_best = self.best_cost;
        for _ in 0..iters {
            self.iters += 1;
            self.since_best += 1;
            let r = self.rng.below(100);
            let missing = self.st.total >= self.cx.p.weights.unplaced;
            if missing && r < 25 {
                // insistir con lo que falta ubicar
                let k = self.rng.below(self.movable.len());
                if let Some(&a) = self.movable.iter().cycle().skip(k).take(self.movable.len()).find(|&&a| self.st.start[a] == NONE) {
                    let before = self.st.total;
                    if let Some((slot, room)) = self.best_free(a) {
                        self.put(a, slot, room);
                        self.accept(before);
                    } else {
                        self.kick(a);
                    }
                }
            } else if r < 55 {
                self.move_one();
            } else if r < 92 {
                self.swap_two();
            } else {
                let a = self.movable[self.rng.below(self.movable.len())];
                self.kick(a);
            }
            if self.iters % self.par.lns_every == 0 {
                self.rebuild();
            }
            if self.st.total < self.best_cost {
                self.keep_best();
            }
            self.temp = (self.temp * self.par.cooling).max(0.5);
            if self.since_best > self.par.reheat_after {
                // recalentar desde el mejor horario conocido
                self.st = State::load(&self.cx, &self.best);
                self.temp = self.par.t0 * (0.3 + self.rng.unit() * 0.7);
                self.since_best = 0;
                for e in self.evicted.iter_mut() {
                    *e /= 2;
                }
            }
        }
        self.best_cost < start_best
    }
}
