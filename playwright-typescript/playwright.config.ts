import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  // The built-in Qwen3 reasoning model can take 30-90s per chat() call
  // (confirmed live -- its <think> block alone can run to a minute), and
  // several workflows make more than one such call in a single test.
  timeout: 240_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.ANYTHINGLLM_BASE_URL ?? 'http://localhost:3001',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
