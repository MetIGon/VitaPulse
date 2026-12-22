import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite config runs in Node, but @types/node is not part of the app dependencies.
// Read the build-time base path through a typed cast instead of the global `process`.
const nodeEnv =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

/**
 * Normalizes the deploy base path: '' / '/' -> '/', 'VitaPulse' -> '/VitaPulse/'.
 * Used for GitHub Pages project sites; the default '/' keeps root deployments unchanged.
 */
function normalizeBase(raw: string | undefined): string {
  const value = (raw || '/').trim();
  if (!value || value === '/') return '/';
  return `/${value.replace(/^\/+|\/+$/g, '')}/`;
}

export default defineConfig({
  base: normalizeBase(nodeEnv.VITE_BASE),
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 4173,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2020',
  },
});
