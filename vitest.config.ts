import { defineConfig } from 'vitest/config';
export default defineConfig({
  // The fight simulator's tests need several seconds on a busy machine.
  test: {
    testTimeout: 30_000,
    include: ['packages/*/test/**/*.test.{ts,js}', 'apps/*/{src,test}/**/*.test.ts'],
  },
});
