/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative paths, so the app works from any folder (GitHub Pages serves it under /<repo>/).
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  // A stand-in IndexedDB so storage tests run under Node.
  test: { setupFiles: ['fake-indexeddb/auto'] },
});
