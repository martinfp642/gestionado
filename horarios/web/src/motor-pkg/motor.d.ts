/* tslint:disable */
/* eslint-disable */
export function evaluar(problem: string, solution: string): string;
export function probar(problem: string, solution: string, activity: number): string;
export function bloqueos(problem: string, solution: string, activity: number): string;
export class Motor {
  free(): void;
  iterations(): number;
  constructor(problem: string, seed: number, variant: number);
  cost(): number;
  /**
   * Avanza; devuelve true si mejoró.
   */
  step(iters: number): boolean;
  inject(solution: string): void;
  solution(): string;
  unplaced(): number;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
  readonly memory: WebAssembly.Memory;
  readonly __wbg_motor_free: (a: number, b: number) => void;
  readonly bloqueos: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
  readonly evaluar: (a: number, b: number, c: number, d: number) => [number, number, number, number];
  readonly motor_cost: (a: number) => number;
  readonly motor_inject: (a: number, b: number, c: number) => [number, number];
  readonly motor_iterations: (a: number) => number;
  readonly motor_new: (a: number, b: number, c: number, d: number) => [number, number, number];
  readonly motor_solution: (a: number) => [number, number];
  readonly motor_step: (a: number, b: number) => number;
  readonly motor_unplaced: (a: number) => number;
  readonly probar: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
  readonly __wbindgen_export_0: WebAssembly.Table;
  readonly __wbindgen_malloc: (a: number, b: number) => number;
  readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
  readonly __externref_table_dealloc: (a: number) => void;
  readonly __wbindgen_free: (a: number, b: number, c: number) => void;
  readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;
/**
* Instantiates the given `module`, which can either be bytes or
* a precompiled `WebAssembly.Module`.
*
* @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
*
* @returns {InitOutput}
*/
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
* If `module_or_path` is {RequestInfo} or {URL}, makes a request and
* for everything else, calls `WebAssembly.instantiate` directly.
*
* @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
*
* @returns {Promise<InitOutput>}
*/
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
