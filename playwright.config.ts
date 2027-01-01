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
    // The version for claude.ai is served from a folder in the other one, for what only works there.
    command: `npm run build && npm run build:artifact -w apps/web && node -e "fs.cpSync('apps/web/dist-artifact','apps/web/dist/claude',{recursive:true})" && npm run preview -w apps/web -- --port ${port} --strictPort`,
    port,
    reuseExistingServer: false,
  },
});
