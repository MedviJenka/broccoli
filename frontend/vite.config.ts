import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
  },
  base: './',
  server: {
    proxy: {
      '/api/v1/memory': {
        target: 'http://127.0.0.1:9090',
        changeOrigin: true,
      },
    },
  },
});
