import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  webServer: {
    command: 'node ../../scripts/demo-server.mjs',
    url: 'http://localhost:4173/browse/DEMO-42',
    // Stop `pnpm demo` before `pnpm e2e`: a taken port is an error, not a server to test against.
    reuseExistingServer: false,
  },
  use: { baseURL: 'http://localhost:4173' },
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
});
