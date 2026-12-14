# Horarios (Secretaría)

Generador de horarios escolares que corre entero en el navegador. Se publica en `/secretaria/horarios/`.

- `motor/`: el motor, en Rust. Se compila a WebAssembly y también corre nativo para pruebas y mediciones.
- `web/`: la aplicación (React + TypeScript + Vite). Su compilación queda en `../secretaria/horarios/` y **se sube al
  repositorio**, porque el sitio se publica tal cual desde la rama.

## Qué hace hoy

- Carga de días y módulos (con recreos que un bloque no puede cruzar), materias, docentes (disponibilidad, «mejor no»,
  máximo de módulos seguidos), grupos con subgrupos, salones y lecciones.
- Generación automática con varios motores en paralelo (un Web Worker por núcleo, cada uno con otra semilla y otros
  parámetros; cada tanto retoman desde el mejor). Se puede pausar, seguir, detener y «mejorar el actual».
- Vistas por grupo, por docente, por salón y mural por día. Mover clases a mano (clic o arrastrar) viendo dónde entran
  y si mejora o empeora; fijar clases; explicación de por qué una clase no entra.
- Calidad con pesos editables. Deshacer y rehacer.
- Impresión (o PDF desde el navegador) por grupo, por docente, por salón y mural.
- Importa y exporta «aSc Timetables XML» (en aSc: *Archivo → Exportar → aSc Timetables XML*) y el proyecto en `.json`.
  El formato `.roz` de aSc es cerrado y no se lee.
- Los proyectos se guardan en el navegador (IndexedDB). No hay servidor ni seguimiento.

## El motor

Recibe el problema en JSON y devuelve horarios en JSON. El horario parcial siempre es válido: nunca hay un docente, un
subgrupo o un salón en dos lugares.

1. **Construcción**: ubica primero lo más difícil; si algo no entra, desplaza a quien estorba y lo vuelve a ubicar
   (intercambio recursivo, al estilo de FET).
2. **Mejora**: recocido simulado con movimientos de mover, intercambiar, expulsar y rearmar un grupo, un docente o un
   día, con recalentamientos desde el mejor horario.

El costo se mantiene de forma incremental con máscaras de bits por recurso y por día; una prueba verifica que coincide
con el recálculo completo. Restricciones duras: choques, no disponibilidades, clases fijadas, salones posibles y
bloques que no cruzan recreos. Blandas (con peso): horas libres de los grupos y subgrupos, entrada tardía, horas
puente y días de trabajo de docentes, preferencias, módulos seguidos, materia repetida en el día, materias exigentes
tarde.

### Medición

`cargo run --release --bin bench 5,15` (un solo hilo, nativo; en el navegador corre algo más lento pero con varios
motores a la vez):

| centro | clases | docentes | actividades | completo en | costo a 5 s | costo a 15 s | pruebas/s |
|---|---|---|---|---|---|---|---|
| chico | 8 | 18 | 264 | 0,00 s | 4734 | 4378 | 1,77 M |
| mediano | 23 | 45 | 759 | 0,01 s | 15612 | 15544 | 1,76 M |
| grande | 40 | 79 | 1320 | 0,01 s | 36614 | 34242 | 1,47 M |

Son centros generados al azar (`motor/src/gen.rs`), no datos reales.

## Desarrollo

```bash
cd horarios/motor && cargo test --release
```

```bash
cd horarios/web && npm install && npm test && npm run build
```

`npm run motor` recompila el motor a WebAssembly (necesita `rustup target add wasm32-unknown-unknown` y
`wasm-bindgen-cli` 0.2.100). El resultado (`web/src/motor-pkg/`) también está en el repositorio, así que para tocar
solo la interfaz no hace falta Rust.

## Pendiente

Guardado en Google Drive y enlace público de solo lectura, importación de FET y planillas, exportación a iCal y
Hojas de cálculo, semanas alternadas, más restricciones (por ejemplo, máximo de horas por día), asistente opcional con
clave propia, modo sin conexión. La lectura de archivos de aSc se probó con archivos armados según su formato
publicado; falta validarla con una exportación real.
