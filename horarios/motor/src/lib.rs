//! Motor de horarios de Gestionado. Recibe el problema en JSON y devuelve horarios en JSON.
pub mod gen;
pub mod model;
pub mod rng;
pub mod solve;
pub mod state;

use model::*;
#[cfg(target_arch = "wasm32")]
use solve::Solver;
use state::{Ctx, State};

fn parse<T: serde::de::DeserializeOwned>(s: &str, what: &str) -> Result<T, String> {
    serde_json::from_str(s).map_err(|e| format!("No se pudo leer {}: {}", what, e))
}

/// Calidad de un horario dado.
pub fn evaluate(problem: &str, solution: &str) -> Result<String, String> {
    let cx = Ctx::new(parse(problem, "el problema")?)?;
    let st = State::load(&cx, &parse::<Solution>(solution, "el horario")?);
    Ok(serde_json::to_string(&(st.report(&cx), st.solution())).unwrap())
}
/// Qué pasa si se mueve una actividad a cada lugar.
pub fn probe(problem: &str, solution: &str, activity: usize) -> Result<String, String> {
    let cx = Ctx::new(parse(problem, "el problema")?)?;
    if activity >= cx.p.activities.len() {
        return Err("Esa actividad no existe.".into());
    }
    let mut st = State::load(&cx, &parse::<Solution>(solution, "el horario")?);
    Ok(serde_json::to_string(&st.probe(&cx, activity)).unwrap())
}
/// Por qué no entra una actividad.
pub fn blockers(problem: &str, solution: &str, activity: usize) -> Result<String, String> {
    let cx = Ctx::new(parse(problem, "el problema")?)?;
    if activity >= cx.p.activities.len() {
        return Err("Esa actividad no existe.".into());
    }
    let st = State::load(&cx, &parse::<Solution>(solution, "el horario")?);
    Ok(serde_json::to_string(&st.blockers(&cx, activity)).unwrap())
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    use wasm_bindgen::prelude::*;

    fn js<T>(r: Result<T, String>) -> Result<T, JsValue> {
        r.map_err(|e| JsValue::from_str(&e))
    }

    #[wasm_bindgen]
    pub struct Motor(Solver);

    #[wasm_bindgen]
    impl Motor {
        #[wasm_bindgen(constructor)]
        pub fn new(problem: &str, seed: f64, variant: u32) -> Result<Motor, JsValue> {
            js(parse::<Problem>(problem, "el problema").and_then(|p| Solver::new(p, seed as u64, variant))).map(Motor)
        }
        /// Avanza; devuelve true si mejoró.
        pub fn step(&mut self, iters: u32) -> bool {
            self.0.step(iters as u64)
        }
        pub fn cost(&self) -> f64 {
            self.0.best_cost as f64
        }
        pub fn unplaced(&self) -> u32 {
            self.0.unplaced() as u32
        }
        pub fn iterations(&self) -> f64 {
            self.0.iters as f64
        }
        pub fn solution(&self) -> String {
            serde_json::to_string(&self.0.best).unwrap()
        }
        pub fn inject(&mut self, solution: &str) -> Result<(), JsValue> {
            js(parse::<Solution>(solution, "el horario")).map(|s| self.0.inject(&s))
        }
    }

    #[wasm_bindgen]
    pub fn evaluar(problem: &str, solution: &str) -> Result<String, JsValue> {
        js(evaluate(problem, solution))
    }
    #[wasm_bindgen]
    pub fn probar(problem: &str, solution: &str, activity: u32) -> Result<String, JsValue> {
        js(probe(problem, solution, activity as usize))
    }
    #[wasm_bindgen]
    pub fn bloqueos(problem: &str, solution: &str, activity: u32) -> Result<String, JsValue> {
        js(blockers(problem, solution, activity as usize))
    }
}
