import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages publica em /psinote/. No Firebase Hosting, use VITE_BASE_PATH=/.
const base = process.env.VITE_BASE_PATH || '/psinote/';

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    port: 3000,
    open: !process.env.CI
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Garante nomes únicos com hash
        entryFileNames: `assets/[name].[hash].js`,
        chunkFileNames: `assets/[name].[hash].js`,
        assetFileNames: `assets/[name].[hash].[ext]`
      }
    }
  }
});
