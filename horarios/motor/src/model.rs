//! Problema tal como lo recibe el motor: ya compilado a índices por la aplicación.
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize, Clone, Debug, Default)]
pub struct Problem {
    pub days: usize,
    pub periods: usize,
    /// Módulos p tales que un bloque no puede abarcar p y p+1 (hay un recreo largo en el medio).
    #[serde(default)]
    pub no_span: Vec<usize>,
    pub teachers: Vec<Teacher>,
    /// Cantidad de «átomos» de estudiantes: la unidad mínima que no puede estar en dos lugares.
    pub atoms: usize,
    /// A qué clase pertenece cada átomo. Si falta, las horas libres se miden sobre la clase entera.
    #[serde(default)]
    pub atom_class: Vec<usize>,
    pub classes: Vec<Class>,
    pub rooms: usize,
    pub activities: Vec<Activity>,
    #[serde(default)]
    pub weights: Weights,
}

#[derive(Deserialize, Serialize, Clone, Debug, Default)]
pub struct Teacher {
    /// Lugares (día * módulos + módulo) en los que no puede dar clase.
    #[serde(default)]
    pub off: Vec<usize>,
    /// Lugares que prefiere evitar.
    #[serde(default)]
    pub avoid: Vec<usize>,
    /// Máximo de módulos seguidos (0 = sin límite).
    #[serde(default)]
    pub max_consec: usize,
}

#[derive(Deserialize, Serialize, Clone, Debug, Default)]
pub struct Class {
    #[serde(default)]
    pub off: Vec<usize>,
}

#[derive(Deserialize, Serialize, Clone, Debug, Default)]
pub struct Activity {
    pub teachers: Vec<usize>,
    pub atoms: Vec<usize>,
    pub classes: Vec<usize>,
    pub duration: usize,
    /// Salones posibles; vacío = no necesita salón.
    #[serde(default)]
    pub rooms: Vec<usize>,
    /// Lugar de inicio fijado a mano.
    #[serde(default)]
    pub fixed: Option<usize>,
    /// Actividades de la misma lección comparten grupo: se reparten en la semana.
    pub group: usize,
    /// 0 = normal; más alto = conviene temprano.
    #[serde(default)]
    pub difficulty: i64,
}

#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(default)]
pub struct Weights {
    pub unplaced: i64,
    pub class_gap: i64,
    pub class_late_start: i64,
    pub teacher_gap: i64,
    pub teacher_day: i64,
    pub teacher_avoid: i64,
    pub teacher_consec: i64,
    pub repeat_day: i64,
    pub hard_late: i64,
}

impl Default for Weights {
    fn default() -> Self {
        Weights { unplaced: 100_000, class_gap: 1_000, class_late_start: 60, teacher_gap: 30, teacher_day: 20, teacher_avoid: 40, teacher_consec: 50, repeat_day: 200, hard_late: 2 }
    }
}

/// Un horario: lugar de inicio y salón de cada actividad (-1 = sin ubicar / sin salón).
#[derive(Deserialize, Serialize, Clone, Debug, Default, PartialEq)]
pub struct Solution {
    pub start: Vec<i32>,
    pub room: Vec<i32>,
}

/// Desglose de calidad de un horario.
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Report {
    pub cost: i64,
    pub unplaced: Vec<usize>,
    pub parts: Parts,
    pub teacher_gaps: Vec<i64>,
    pub teacher_days: Vec<i64>,
    pub class_gaps: Vec<i64>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Parts {
    pub unplaced: i64,
    pub class_gap: i64,
    pub class_late_start: i64,
    pub teacher_gap: i64,
    pub teacher_day: i64,
    pub teacher_avoid: i64,
    pub teacher_consec: i64,
    pub repeat_day: i64,
    pub hard_late: i64,
}

/// Resultado de probar una actividad en un lugar (para arrastrar en la grilla).
#[derive(Serialize, Clone, Debug)]
pub struct Probe {
    pub slot: usize,
    pub ok: bool,
    pub delta: i64,
}

/// Por qué una actividad no entra: cuántos lugares bloquea cada recurso.
#[derive(Serialize, Clone, Debug, Default)]
pub struct Blockers {
    pub slots: usize,
    pub teachers: Vec<(usize, usize)>,
    pub classes: Vec<(usize, usize)>,
    pub rooms: usize,
    pub shape: usize,
}
