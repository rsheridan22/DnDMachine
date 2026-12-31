import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';
// Some cloud machines have the browser here already.
const chromium = '/opt/pw-browsers/chromium';
export default defineConfig({
  testDir: 'apps/web/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  use: {
    baseURL: 'http://localhost:4173',
    ...(existsSync(chromium) ? { launchOptions: { executablePath: chromium } } : {}),
  },
  webServer: {
    command: 'npm run build && npm run preview -w apps/web -- --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: false,
  },
});
