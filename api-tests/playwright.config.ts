import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  // No browser, no UI shared state (every test creates its own user/
  // workspace) -- safe to run fully parallel, unlike the UI workflow suite.
  fullyParallel: true,
  timeout: 240_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.ANYTHINGLLM_BASE_URL ?? 'http://localhost:3001',
  },
});
