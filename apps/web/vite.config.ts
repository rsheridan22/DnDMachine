import { existsSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vite';
// Each tool is its own page: any folder here with an index.html is one.
const tools = readdirSync(import.meta.dirname).filter(
  (d) => d !== 'dist' && existsSync(`${import.meta.dirname}/${d}/index.html`),
);
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      input: { home: 'index.html', ...Object.fromEntries(tools.map((d) => [d, `${d}/index.html`])) },
    },
  },
});
