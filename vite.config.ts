import { defineConfig } from 'vite';

export default defineConfig({
  base: '/voodoo-games-tracker/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});