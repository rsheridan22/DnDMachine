import { defineConfig } from 'vite';
// Each tool is its own page, so the tools can be built side by side without touching each other.
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1500,
    rolldownOptions: { input: { home: 'index.html', characters: 'characters/index.html' } },
  },
});
