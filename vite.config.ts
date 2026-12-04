import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Default build: served by the Service Launchpad at http://127.0.0.1:3000/texas/ (see README).
// scripts/deploy-socki.sh builds a second copy for https://socki.org/projects/texas/
// with BASE_PATH=/projects/texas/ OUT_DIR=dist-socki.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/texas/',
  plugins: [react()],
  build: {
    outDir: process.env.OUT_DIR ?? 'dist',
    assetsDir: 'assets',
    // The launchpad CSP forbids inline scripts; keep everything in files.
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    // Second page: /bills/ (public Texas bills list). It reads data/bills-90R.json, written by tx-bills Make live.
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), bills: resolve(__dirname, 'bills/index.html') } },
  },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
});
