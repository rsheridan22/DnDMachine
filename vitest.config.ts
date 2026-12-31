import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['packages/*/test/**/*.test.{ts,js}', 'apps/*/{src,test}/**/*.test.ts'] },
});
