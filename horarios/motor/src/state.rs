//! Estado de un horario parcial siempre válido (nunca hay dos clases chocando) y su costo,
//! que se mantiene al día de forma incremental: cada cambio recalcula solo lo que toca.
//!
//! Restricciones duras (se garantizan al ubicar): docente, estudiantes y salón libres,
//! no disponibilidades, forma del bloque y actividades fijadas.
//! Restricciones blandas (suman costo): cada una tiene su función en este archivo.
use crate::model::*;

pub const NONE: i32 = -1;

/// Datos derivados del problema, calculados una vez.
pub struct Ctx {
    pub p: Problem,
    pub slots: usize,
    /// Máscara por duración de los módulos donde puede empezar un bloque.
    pub starts: Vec<u32>,
    t_off: Vec<u32>,
    t_avoid: Vec<u32>,
    c_off: Vec<u32>,
    /// Primer módulo disponible de cada clase por día (para medir la entrada tardía).
    c_first: Vec<u32>,
    pub groups: usize,
    pub by_teacher: Vec<Vec<usize>>,
    pub by_class: Vec<Vec<usize>>,
    /// Átomos de cada clase que está partida en subgrupos.
    c_atoms: Vec<Vec<usize>>,
}

impl Ctx {
    pub fn new(p: Problem) -> Result<Ctx, String> {
        let (d, n) = (p.days, p.periods);
        if d == 0 || n == 0 || n > 30 || d > 14 {
            return Err("La estructura horaria no es válida (días o módulos fuera de rango).".into());
        }
        let slots = d * n;
        let mut t_off = vec![0u32; p.teachers.len() * d];
        let mut t_avoid = vec![0u32; p.teachers.len() * d];
        for (t, te) in p.teachers.iter().enumerate() {
            for &s in &te.off {
                if s < slots {
                    t_off[t * d + s / n] |= 1 << (s % n);
                }
            }
            for &s in &te.avoid {
                if s < slots {
                    t_avoid[t * d + s / n] |= 1 << (s % n);
                }
            }
        }
        let mut c_off = vec![0u32; p.classes.len() * d];
        for (c, cl) in p.classes.iter().enumerate() {
            for &s in &cl.off {
                if s < slots {
                    c_off[c * d + s / n] |= 1 << (s % n);
                }
            }
        }
        let c_first = c_off.iter().map(|m| (!m).trailing_zeros().min(n as u32)).collect();
        let maxdur = p.activities.iter().map(|a| a.duration).max().unwrap_or(1).max(1);
        let mut starts = vec![0u32; maxdur + 1];
        for dur in 1..=maxdur {
            for s in 0..n {
                if s + dur > n {
                    break;
                }
                if (s..s + dur - 1).all(|q| !p.no_span.contains(&q)) {
                    starts[dur] |= 1 << s;
                }
            }
        }
        let mut groups = 0;
        let mut by_teacher = vec![Vec::new(); p.teachers.len()];
        let mut by_class = vec![Vec::new(); p.classes.len()];
        for (i, a) in p.activities.iter().enumerate() {
            if a.duration == 0 || a.duration > n {
                return Err(format!("La actividad {} tiene una duración que no entra en el día.", i));
            }
            if a.teachers.iter().any(|&t| t >= p.teachers.len()) || a.atoms.iter().any(|&x| x >= p.atoms) || a.classes.iter().any(|&c| c >= p.classes.len()) || a.rooms.iter().any(|&r| r >= p.rooms) {
                return Err(format!("La actividad {} hace referencia a un recurso que no existe.", i));
            }
            groups = groups.max(a.group + 1);
            for &t in &a.teachers {
                by_teacher[t].push(i);
            }
            for &c in &a.classes {
                by_class[c].push(i);
            }
        }
        let mut c_atoms = vec![Vec::new(); p.classes.len()];
        if p.atom_class.len() == p.atoms {
            for (x, &c) in p.atom_class.iter().enumerate() {
                if c >= p.classes.len() {
                    return Err("Un subgrupo hace referencia a una clase que no existe.".into());
                }
                c_atoms[c].push(x);
            }
        }
        for v in c_atoms.iter_mut() {
            if v.len() < 2 {
                v.clear();
            }
        }
        Ok(Ctx { p, slots, starts, t_off, t_avoid, c_off, c_first, groups, by_teacher, by_class, c_atoms })
    }
    #[inline]
    pub fn block(&self, a: usize, period: usize) -> u32 {
        ((1u32 << self.p.activities[a].duration) - 1) << period
    }
}

#[derive(Clone)]
pub struct State {
    pub start: Vec<i32>,
    pub room: Vec<i32>,
    t_mask: Vec<u32>,
    a_mask: Vec<u32>,
    r_mask: Vec<u32>,
    c_mask: Vec<u32>,
    c_count: Vec<u8>,
    /// Quién ocupa cada lugar de cada recurso (para saber a quién desplazar).
    t_occ: Vec<i32>,
    a_occ: Vec<i32>,
    r_occ: Vec<i32>,
    g_day: Vec<u8>,
    t_cost: Vec<i64>,
    c_cost: Vec<i64>,
    g_cost: Vec<i64>,
    x_cost: Vec<i64>,
    pub total: i64,
}

#[derive(Default, Clone, Copy)]
pub struct TeacherStats {
    pub gaps: i64,
    pub days: i64,
    pub avoid: i64,
    pub consec: i64,
}

#[inline]
fn gaps_of(m: u32) -> i64 {
    if m == 0 {
        0
    } else {
        (32 - m.leading_zeros() - m.trailing_zeros() - m.count_ones()) as i64
    }
}
#[inline]
fn longest_run(mut m: u32) -> u32 {
    let mut n = 0;
    while m != 0 {
        m &= m << 1;
        n += 1;
    }
    n
}

impl State {
    pub fn new(cx: &Ctx) -> State {
        let (p, d) = (&cx.p, cx.p.days);
        let na = p.activities.len();
        let mut s = State {
            start: vec![NONE; na],
            room: vec![NONE; na],
            t_mask: vec![0; p.teachers.len() * d],
            a_mask: vec![0; p.atoms * d],
            r_mask: vec![0; p.rooms * d],
            c_mask: vec![0; p.classes.len() * d],
            c_count: vec![0; p.classes.len() * cx.slots],
            t_occ: vec![NONE; p.teachers.len() * cx.slots],
            a_occ: vec![NONE; p.atoms * cx.slots],
            r_occ: vec![NONE; p.rooms * cx.slots],
            g_day: vec![0; cx.groups * d],
            t_cost: vec![0; p.teachers.len()],
            c_cost: vec![0; p.classes.len()],
            g_cost: vec![0; cx.groups],
            x_cost: vec![0; na],
            total: 0,
        };
        for a in 0..na {
            s.x_cost[a] = s.activity_cost(cx, a);
            s.total += s.x_cost[a];
        }
        s
    }

    // ---------- restricciones blandas ----------
    /// Horas puente, días trabajados, lugares que prefiere evitar y exceso de módulos seguidos de un docente.
    pub fn teacher_stats(&self, cx: &Ctx, t: usize) -> TeacherStats {
        let d = cx.p.days;
        let max = cx.p.teachers[t].max_consec as u32;
        let mut st = TeacherStats::default();
        for day in 0..d {
            let m = self.t_mask[t * d + day];
            if m == 0 {
                continue;
            }
            st.days += 1;
            st.gaps += gaps_of(m);
            st.avoid += (m & cx.t_avoid[t * d + day]).count_ones() as i64;
            if max > 0 {
                st.consec += longest_run(m).saturating_sub(max) as i64;
            }
        }
        st
    }
    fn teacher_cost(&self, cx: &Ctx, t: usize) -> i64 {
        let (s, w) = (self.teacher_stats(cx, t), &cx.p.weights);
        s.gaps * w.teacher_gap + s.days * w.teacher_day + s.avoid * w.teacher_avoid + s.consec * w.teacher_consec
    }
    /// Horas libres en el medio y módulos vacíos al comienzo del día de una clase.
    pub fn class_stats(&self, cx: &Ctx, c: usize) -> (i64, i64) {
        let d = cx.p.days;
        let one = |mask: &[u32], i: usize| {
            let (mut gaps, mut late) = (0, 0);
            for day in 0..d {
                let m = mask[i * d + day];
                if m != 0 {
                    gaps += gaps_of(m);
                    late += m.trailing_zeros().saturating_sub(cx.c_first[c * d + day]) as i64;
                }
            }
            (gaps, late)
        };
        if cx.c_atoms[c].is_empty() {
            return one(&self.c_mask, c);
        }
        // clase partida en subgrupos: cuenta el subgrupo al que peor le queda el día
        cx.c_atoms[c].iter().fold((0, 0), |acc, &x| {
            let s = one(&self.a_mask, x);
            (acc.0.max(s.0), acc.1.max(s.1))
        })
    }
    fn class_cost(&self, cx: &Ctx, c: usize) -> i64 {
        let ((gaps, late), w) = (self.class_stats(cx, c), &cx.p.weights);
        gaps * w.class_gap + late * w.class_late_start
    }
    /// Veces que una misma lección se repite en un día (un bloque doble cuenta una vez).
    pub fn group_repeats(&self, cx: &Ctx, g: usize) -> i64 {
        let d = cx.p.days;
        (0..d).map(|day| (self.g_day[g * d + day] as i64 - 1).max(0)).sum()
    }
    /// Costo propio de una actividad: sin ubicar, o materia exigente ubicada tarde.
    fn activity_cost(&self, cx: &Ctx, a: usize) -> i64 {
        let (act, w) = (&cx.p.activities[a], &cx.p.weights);
        if self.start[a] == NONE {
            w.unplaced * act.duration as i64
        } else {
            act.difficulty * w.hard_late * (self.start[a] as usize % cx.p.periods) as i64
        }
    }

    // ---------- restricciones duras ----------
    /// ¿El bloque respeta la forma, las no disponibilidades y está libre de docentes y estudiantes?
    pub fn free_people(&self, cx: &Ctx, a: usize, slot: usize) -> bool {
        let (n, d) = (cx.p.periods, cx.p.days);
        let (day, per) = (slot / n, slot % n);
        let act = &cx.p.activities[a];
        if cx.starts[act.duration] & (1 << per) == 0 {
            return false;
        }
        let bm = cx.block(a, per);
        act.teachers.iter().all(|&t| (self.t_mask[t * d + day] | cx.t_off[t * d + day]) & bm == 0)
            && act.atoms.iter().all(|&x| self.a_mask[x * d + day] & bm == 0)
            && act.classes.iter().all(|&c| cx.c_off[c * d + day] & bm == 0)
    }
    /// Un salón libre para el bloque: Some(-1) si no necesita, None si no hay.
    pub fn free_room(&self, cx: &Ctx, a: usize, slot: usize, from: usize) -> Option<i32> {
        let rooms = &cx.p.activities[a].rooms;
        if rooms.is_empty() {
            return Some(NONE);
        }
        let (n, d) = (cx.p.periods, cx.p.days);
        let bm = cx.block(a, slot % n);
        (0..rooms.len()).map(|i| rooms[(i + from) % rooms.len()]).find(|&r| self.r_mask[r * d + slot / n] & bm == 0).map(|r| r as i32)
    }
    pub fn feasible(&self, cx: &Ctx, a: usize, slot: usize, from: usize) -> Option<i32> {
        if self.free_people(cx, a, slot) {
            self.free_room(cx, a, slot, from)
        } else {
            None
        }
    }
    /// ¿El lugar es posible si se desocupa? (forma y no disponibilidades, sin mirar quién está).
    pub fn allowed(&self, cx: &Ctx, a: usize, slot: usize) -> bool {
        let (n, d) = (cx.p.periods, cx.p.days);
        let (day, per) = (slot / n, slot % n);
        let act = &cx.p.activities[a];
        if cx.starts[act.duration] & (1 << per) == 0 {
            return false;
        }
        let bm = cx.block(a, per);
        act.teachers.iter().all(|&t| cx.t_off[t * d + day] & bm == 0) && act.classes.iter().all(|&c| cx.c_off[c * d + day] & bm == 0)
    }
    /// Actividades que habría que sacar para ubicar `a` en `slot`, y el salón que se usaría.
    /// Devuelve false si el lugar no está permitido.
    pub fn conflicts(&self, cx: &Ctx, a: usize, slot: usize, out: &mut Vec<usize>, room: &mut i32) -> bool {
        out.clear();
        if !self.allowed(cx, a, slot) {
            return false;
        }
        let act = &cx.p.activities[a];
        let push = |out: &mut Vec<usize>, o: i32| {
            if o != NONE && o as usize != a && !out.contains(&(o as usize)) {
                out.push(o as usize);
            }
        };
        for q in slot..slot + act.duration {
            for &t in &act.teachers {
                push(out, self.t_occ[t * cx.slots + q]);
            }
            for &x in &act.atoms {
                push(out, self.a_occ[x * cx.slots + q]);
            }
        }
        *room = NONE;
        if !act.rooms.is_empty() {
            // el salón con menos ocupantes nuevos
            let mut best = usize::MAX;
            for &r in &act.rooms {
                let mut extra = 0;
                for q in slot..slot + act.duration {
                    let o = self.r_occ[r * cx.slots + q];
                    if o != NONE && o as usize != a && !out.contains(&(o as usize)) {
                        extra += 1;
                    }
                }
                if extra < best {
                    best = extra;
                    *room = r as i32;
                }
            }
            let r = *room as usize;
            for q in slot..slot + act.duration {
                push(out, self.r_occ[r * cx.slots + q]);
            }
        }
        true
    }

    // ---------- cambios ----------
    pub fn place(&mut self, cx: &Ctx, a: usize, slot: usize, room: i32) {
        debug_assert!(self.start[a] == NONE);
        self.start[a] = slot as i32;
        self.room[a] = room;
        self.mark(cx, a, slot, room, true);
        self.touch(cx, a);
    }
    pub fn unplace(&mut self, cx: &Ctx, a: usize) {
        let slot = self.start[a];
        if slot == NONE {
            return;
        }
        let room = self.room[a];
        self.mark(cx, a, slot as usize, room, false);
        self.start[a] = NONE;
        self.room[a] = NONE;
        self.touch(cx, a);
    }
    fn mark(&mut self, cx: &Ctx, a: usize, slot: usize, room: i32, on: bool) {
        let (n, d) = (cx.p.periods, cx.p.days);
        let (day, per) = (slot / n, slot % n);
        let act = &cx.p.activities[a];
        let bm = cx.block(a, per);
        let who = if on { a as i32 } else { NONE };
        for &t in &act.teachers {
            self.t_mask[t * d + day] ^= bm;
            for q in slot..slot + act.duration {
                self.t_occ[t * cx.slots + q] = who;
            }
        }
        for &x in &act.atoms {
            self.a_mask[x * d + day] ^= bm;
            for q in slot..slot + act.duration {
                self.a_occ[x * cx.slots + q] = who;
            }
        }
        if room != NONE {
            let r = room as usize;
            self.r_mask[r * d + day] ^= bm;
            for q in slot..slot + act.duration {
                self.r_occ[r * cx.slots + q] = who;
            }
        }
        for &c in &act.classes {
            for q in slot..slot + act.duration {
                let k = &mut self.c_count[c * cx.slots + q];
                if on {
                    *k += 1;
                    if *k == 1 {
                        self.c_mask[c * d + day] |= 1 << (q % n);
                    }
                } else {
                    *k -= 1;
                    if *k == 0 {
                        self.c_mask[c * d + day] &= !(1 << (q % n));
                    }
                }
            }
        }
        let g = &mut self.g_day[act.group * d + day];
        if on {
            *g += 1
        } else {
            *g -= 1
        }
    }
    /// Recalcula solo los costos que dependen de la actividad que cambió.
    fn touch(&mut self, cx: &Ctx, a: usize) {
        let act = &cx.p.activities[a];
        for &t in &act.teachers {
            let v = self.teacher_cost(cx, t);
            self.total += v - self.t_cost[t];
            self.t_cost[t] = v;
        }
        for &c in &act.classes {
            let v = self.class_cost(cx, c);
            self.total += v - self.c_cost[c];
            self.c_cost[c] = v;
        }
        let v = self.group_repeats(cx, act.group) * cx.p.weights.repeat_day;
        self.total += v - self.g_cost[act.group];
        self.g_cost[act.group] = v;
        let v = self.activity_cost(cx, a);
        self.total += v - self.x_cost[a];
        self.x_cost[a] = v;
    }

    pub fn solution(&self) -> Solution {
        Solution { start: self.start.clone(), room: self.room.clone() }
    }
    /// Carga un horario ubicando cada actividad si es válida; las que chocan quedan sin ubicar.
    pub fn load(cx: &Ctx, sol: &Solution) -> State {
        let mut s = State::new(cx);
        for a in 0..cx.p.activities.len() {
            let slot = sol.start.get(a).copied().unwrap_or(NONE);
            if slot < 0 || slot as usize >= cx.slots || !s.free_people(cx, a, slot as usize) {
                continue;
            }
            let slot = slot as usize;
            let want = sol.room.get(a).copied().unwrap_or(NONE);
            let rooms = &cx.p.activities[a].rooms;
            let (n, d) = (cx.p.periods, cx.p.days);
            let room = if rooms.is_empty() {
                Some(NONE)
            } else if want >= 0 && rooms.contains(&(want as usize)) && s.r_mask[want as usize * d + slot / n] & cx.block(a, slot % n) == 0 {
                Some(want)
            } else {
                s.free_room(cx, a, slot, 0)
            };
            if let Some(r) = room {
                s.place(cx, a, slot, r);
            }
        }
        s
    }
    /// Costo recalculado desde cero (para comprobar la evaluación incremental).
    pub fn full_cost(&self, cx: &Ctx) -> i64 {
        State::load(cx, &self.solution()).recount(cx)
    }
    fn recount(&self, cx: &Ctx) -> i64 {
        let w = &cx.p.weights;
        (0..cx.p.teachers.len()).map(|t| self.teacher_cost(cx, t)).sum::<i64>()
            + (0..cx.p.classes.len()).map(|c| self.class_cost(cx, c)).sum::<i64>()
            + (0..cx.groups).map(|g| self.group_repeats(cx, g) * w.repeat_day).sum::<i64>()
            + (0..cx.p.activities.len()).map(|a| self.activity_cost(cx, a)).sum::<i64>()
    }

    pub fn report(&self, cx: &Ctx) -> Report {
        let w = &cx.p.weights;
        let mut r = Report { cost: self.total, ..Default::default() };
        for (a, act) in cx.p.activities.iter().enumerate() {
            if self.start[a] == NONE {
                r.unplaced.push(a);
                r.parts.unplaced += w.unplaced * act.duration as i64;
            } else {
                r.parts.hard_late += self.activity_cost(cx, a);
            }
        }
        for t in 0..cx.p.teachers.len() {
            let s = self.teacher_stats(cx, t);
            r.teacher_gaps.push(s.gaps);
            r.teacher_days.push(s.days);
            r.parts.teacher_gap += s.gaps * w.teacher_gap;
            r.parts.teacher_day += s.days * w.teacher_day;
            r.parts.teacher_avoid += s.avoid * w.teacher_avoid;
            r.parts.teacher_consec += s.consec * w.teacher_consec;
        }
        for c in 0..cx.p.classes.len() {
            let (gaps, late) = self.class_stats(cx, c);
            r.class_gaps.push(gaps);
            r.parts.class_gap += gaps * w.class_gap;
            r.parts.class_late_start += late * w.class_late_start;
        }
        for g in 0..cx.groups {
            r.parts.repeat_day += self.group_repeats(cx, g) * w.repeat_day;
        }
        r
    }
    /// Para arrastrar una clase: qué pasa en cada lugar si se mueve ahí.
    pub fn probe(&mut self, cx: &Ctx, a: usize) -> Vec<Probe> {
        let (old, old_room, base) = (self.start[a], self.room[a], self.total);
        self.unplace(cx, a);
        let mut out = Vec::with_capacity(cx.slots);
        for slot in 0..cx.slots {
            match self.feasible(cx, a, slot, 0) {
                Some(r) => {
                    self.place(cx, a, slot, r);
                    out.push(Probe { slot, ok: true, delta: self.total - base });
                    self.unplace(cx, a);
                }
                None => out.push(Probe { slot, ok: false, delta: 0 }),
            }
        }
        if old != NONE {
            self.place(cx, a, old as usize, old_room);
        }
        out
    }
    /// Por qué una actividad no entra en ningún lado.
    pub fn blockers(&self, cx: &Ctx, a: usize) -> Blockers {
        let (n, d) = (cx.p.periods, cx.p.days);
        let act = &cx.p.activities[a];
        let mut b = Blockers { slots: cx.slots, ..Default::default() };
        let mut tc = vec![0usize; act.teachers.len()];
        let mut cc = vec![0usize; act.classes.len()];
        for slot in 0..cx.slots {
            let (day, per) = (slot / n, slot % n);
            if cx.starts[act.duration] & (1 << per) == 0 {
                b.shape += 1;
                continue;
            }
            let bm = cx.block(a, per);
            for (i, &t) in act.teachers.iter().enumerate() {
                if (self.t_mask[t * d + day] | cx.t_off[t * d + day]) & bm != 0 {
                    tc[i] += 1;
                }
            }
            for (i, &c) in act.classes.iter().enumerate() {
                if (self.c_mask[c * d + day] | cx.c_off[c * d + day]) & bm != 0 {
                    cc[i] += 1;
                }
            }
            if self.free_room(cx, a, slot, 0).is_none() {
                b.rooms += 1;
            }
        }
        b.teachers = act.teachers.iter().copied().zip(tc).collect();
        b.classes = act.classes.iter().copied().zip(cc).collect();
        b
    }
}
