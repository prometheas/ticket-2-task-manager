import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  webServer: {
    command: 'node ../../scripts/demo-server.mjs',
    url: 'http://localhost:4173/browse/DEMO-42',
    reuseExistingServer: true,
  },
  use: { baseURL: 'http://localhost:4173' },
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
});
