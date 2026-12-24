import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false
  },
  esbuild: {
    pure: ['console.log', 'console.debug'],
    drop: ['debugger']
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    }
  }
});
