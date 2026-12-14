// Puente con el motor (Rust compilado a WebAssembly).
// En la página se usa para evaluar y probar movimientos; para generar, corre en varios trabajadores.
import init, { bloqueos, evaluar, probar } from './motor-pkg/motor';
import wasmUrl from './motor-pkg/motor_bg.wasm?url';
import type { Problem, Solution } from './modelo';

export interface Parts { unplaced: number; class_gap: number; class_late_start: number; teacher_gap: number; teacher_day: number; teacher_avoid: number; teacher_consec: number; repeat_day: number; hard_late: number }
export interface Report { cost: number; unplaced: number[]; parts: Parts; teacher_gaps: number[]; teacher_days: number[]; class_gaps: number[] }
export interface Probe { slot: number; ok: boolean; delta: number }
export interface Blockers { slots: number; teachers: [number, number][]; classes: [number, number][]; rooms: number; shape: number }

let ready: Promise<unknown> | null = null;
export const motorReady = () => (ready ||= init({ module_or_path: wasmUrl }));
export async function evaluate(problem: Problem, solution: Solution): Promise<{ report: Report; solution: Solution }> {
  await motorReady(); const [report, sol] = JSON.parse(evaluar(JSON.stringify(problem), JSON.stringify(solution))); return { report, solution: sol };
}
export async function probe(problem: Problem, solution: Solution, activity: number): Promise<Probe[]> { await motorReady(); return JSON.parse(probar(JSON.stringify(problem), JSON.stringify(solution), activity)); }
export async function blockers(problem: Problem, solution: Solution, activity: number): Promise<Blockers> { await motorReady(); return JSON.parse(bloqueos(JSON.stringify(problem), JSON.stringify(solution), activity)); }

// ---------- portafolio de trabajadores ----------
export interface Progress { cost: number; unplaced: number; iterations: number; seconds: number; workers: number; running: boolean }
export type ToWorker = { type: 'start'; problem: string; seed: number; variant: number; solution?: string } | { type: 'inject'; solution: string } | { type: 'pause' } | { type: 'resume' } | { type: 'stop' };
export type FromWorker = { type: 'progress'; cost: number; unplaced: number; iterations: number; solution?: string } | { type: 'error'; message: string };

/** Varios motores con semillas y parámetros distintos; se queda con el mejor y lo reparte cada tanto. */
export class Portfolio {
  private workers: Worker[] = []; private best = Infinity; private bestSol = ''; private iters: number[] = []; private t0 = 0; private elapsed = 0; private share: ReturnType<typeof setInterval> | null = null; private paused = false;
  constructor(private onProgress: (p: Progress, solution: Solution | null) => void, private onError: (m: string) => void) {}
  get running() { return this.workers.length > 0 && !this.paused; }
  start(problem: Problem, from: Solution | null, seed = Date.now() % 1e9) {
    this.stop();
    const n = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)), text = JSON.stringify(problem);
    this.best = Infinity; this.bestSol = ''; this.iters = new Array(n).fill(0); this.t0 = performance.now(); this.elapsed = 0; this.paused = false;
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./trabajador.ts', import.meta.url), { type: 'module' });
      w.onmessage = (ev: MessageEvent<FromWorker>) => {
        const m = ev.data; if (m.type === 'error') { this.onError(m.message); return; }
        this.iters[i] = m.iterations; let sol: Solution | null = null;
        if (m.solution && m.cost < this.best) { this.best = m.cost; this.bestSol = m.solution; sol = JSON.parse(m.solution); this.owner = i; }
        this.emit(m.cost <= this.best ? m.unplaced : undefined, sol);
      };
      w.onerror = (e) => this.onError(e.message || 'Un trabajador del motor falló.');
      w.postMessage({ type: 'start', problem: text, seed: seed + i * 7919, variant: i, solution: from ? JSON.stringify(from) : undefined } satisfies ToWorker);
      this.workers.push(w);
    }
    // cada 6 s los demás trabajadores retoman desde el mejor horario encontrado
    this.share = setInterval(() => { if (this.bestSol && !this.paused) this.workers.forEach((w, i) => { if (i !== this.owner && i % 2 === 1) w.postMessage({ type: 'inject', solution: this.bestSol } satisfies ToWorker); }); }, 6000);
  }
  private owner = -1; private lastUnplaced = 0;
  private emit(unplaced: number | undefined, sol: Solution | null) {
    if (unplaced != null) this.lastUnplaced = unplaced;
    this.onProgress({ cost: this.best, unplaced: this.lastUnplaced, iterations: this.iters.reduce((a, b) => a + b, 0), seconds: (this.elapsed + (this.paused ? 0 : performance.now() - this.t0)) / 1000, workers: this.workers.length, running: this.running }, sol);
  }
  pause() { if (!this.running) return; this.paused = true; this.elapsed += performance.now() - this.t0; this.workers.forEach((w) => w.postMessage({ type: 'pause' } satisfies ToWorker)); this.emit(undefined, null); }
  resume() { if (!this.paused) return; this.paused = false; this.t0 = performance.now(); this.workers.forEach((w) => w.postMessage({ type: 'resume' } satisfies ToWorker)); this.emit(undefined, null); }
  stop() { if (this.share) clearInterval(this.share); this.share = null; this.workers.forEach((w) => w.terminate()); const had = this.workers.length > 0; this.workers = []; if (had) { if (!this.paused) this.elapsed += performance.now() - this.t0; this.paused = true; this.emit(undefined, null); } }
}
