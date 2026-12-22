import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { serviceWorkerPlugin } from './pwa/vite-plugin-sw.js';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), serviceWorkerPlugin()], // W2-B: dist/sw.js (PWA)
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Wait until a file is written completely: a half-written file gave a blank page.
    watch: { awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 30 } },
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 4173,
  },
});
