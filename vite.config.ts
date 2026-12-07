import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { viteBaseFromEnv } from './scripts/site-base.mjs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const base = viteBaseFromEnv();

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
  },
});