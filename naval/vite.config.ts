import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0,
    rollupOptions: { output: { entryFileNames: 'assets/jeu.js', assetFileNames: 'assets/[name][extname]' } } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120000 },
} as any);
