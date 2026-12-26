import { defineConfig, devices } from '@playwright/test';

const port = 5101;

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: '../../test-results',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 3,
  fullyParallel: true,
  use: { baseURL: `http://localhost:${port}`, screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npx tsx --env-file-if-exists=.env tests/e2e/server.ts',
    cwd: '../..',
    env: { E2E_PORT: String(port), E2E_INTERVAL: '700', LOG_LEVEL: 'error' },
    url: `http://localhost:${port}/api/health`,
    timeout: 60_000,
  },
});
