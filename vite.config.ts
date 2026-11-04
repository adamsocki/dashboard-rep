import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Served by the Service Launchpad at http://127.0.0.1:3000/texas/ (see README).
export default defineConfig({
  base: '/texas/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    // The launchpad CSP forbids inline scripts; keep everything in files.
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
  },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
});
