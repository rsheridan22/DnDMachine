import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['packages/*/test/**/*.test.{ts,js}', 'apps/web/test/**/*.test.ts'] },
});
