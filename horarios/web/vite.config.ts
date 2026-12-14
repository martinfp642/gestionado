import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Rutas relativas: el sitio funciona en gestionado.com.uy/secretaria/horarios/ y en cualquier otra carpeta.
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  build: { outDir: '../../secretaria/horarios', emptyOutDir: true, target: 'es2020' },
  test: { environment: 'jsdom' },
});
