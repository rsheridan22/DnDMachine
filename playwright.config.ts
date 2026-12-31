import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';
// Some cloud machines have the browser here already.
const chromium = '/opt/pw-browsers/chromium';
const port = Number(process.env.PORT ?? 4173);
export default defineConfig({
  testDir: 'apps/web/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  use: {
    baseURL: `http://localhost:${port}`,
    ...(existsSync(chromium) ? { launchOptions: { executablePath: chromium } } : {}),
  },
  webServer: {
    command: `npm run build && npm run preview -w apps/web -- --port ${port} --strictPort`,
    port,
    reuseExistingServer: false,
  },
});
