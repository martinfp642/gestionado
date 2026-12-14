// Un trabajador del portafolio: corre el motor por tandas cortas para poder recibir mensajes entre una y otra.
import init, { Motor } from './motor-pkg/motor';
import wasmUrl from './motor-pkg/motor_bg.wasm?url';
import type { FromWorker, ToWorker } from './motor';

let motor: Motor | null = null, paused = false, chunk = 4000, timer: ReturnType<typeof setTimeout> | null = null;
const send = (m: FromWorker) => (self as unknown as Worker).postMessage(m);
function tick() {
  timer = null; if (!motor || paused) return;
  const t = performance.now(), better = motor.step(chunk), ms = performance.now() - t;
  // tandas de unos 80 ms: suficiente para avanzar y seguir atendiendo mensajes
  chunk = Math.max(500, Math.min(400000, Math.round(chunk * (ms < 40 ? 1.6 : ms > 120 ? 0.6 : 1))));
  send({ type: 'progress', cost: motor.cost(), unplaced: motor.unplaced(), iterations: motor.iterations(), solution: better ? motor.solution() : undefined });
  timer = setTimeout(tick, 0);
}
self.onmessage = async (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  try {
    if (m.type === 'start') {
      await init({ module_or_path: wasmUrl });
      motor = new Motor(m.problem, m.seed, m.variant);
      // si se parte de un horario existente, se construye primero y después se retoma desde él
      if (m.solution) { motor.step(1); motor.inject(m.solution); } else motor.step(1);
      send({ type: 'progress', cost: motor.cost(), unplaced: motor.unplaced(), iterations: 0, solution: motor.solution() });
      paused = false; tick();
    } else if (m.type === 'inject') { motor?.inject(m.solution); }
    else if (m.type === 'pause') { paused = true; }
    else if (m.type === 'resume') { paused = false; if (!timer) tick(); }
    else if (m.type === 'stop') { paused = true; motor?.free(); motor = null; }
  } catch (err) { send({ type: 'error', message: String(err) }); }
};
