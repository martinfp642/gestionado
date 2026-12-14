import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Rutas relativas: el sitio funciona en gestionado.com.uy/secretaria/horarios/ y en cualquier otra carpeta.
// Lista de archivos compilados, para que el modo sin conexión sepa qué guardar.
const archivos = { name: 'archivos', generateBundle(this: { emitFile(f: { type: 'asset'; fileName: string; source: string }): void }, _o: unknown, bundle: Record<string, unknown>) { this.emitFile({ type: 'asset', fileName: 'archivos.json', source: JSON.stringify(Object.keys(bundle).filter((f) => f.startsWith('assets/'))) }); } };

export default defineConfig({
  base: './',
  plugins: [react(), archivos],
  worker: { format: 'es' },
  build: { outDir: '../../secretaria/horarios', emptyOutDir: true, target: 'es2020' },
  test: { environment: 'jsdom' },
});
