import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Endereço do GitHub Pages. O build:hosting troca por / no Firebase Hosting.
  base: '/psinote/',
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
